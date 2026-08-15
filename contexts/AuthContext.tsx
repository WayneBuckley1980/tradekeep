import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import type { Session, User } from '@supabase/supabase-js';

import { ensureProfile, updateSubscriptionTier } from '@/lib/customers';
import {
  hasProEntitlement,
  loginPurchases,
  logoutPurchases,
  subscribeToCustomerInfo,
} from '@/lib/purchases';
import { resyncAllFollowUpNotifications } from '@/lib/notifications';
import { fetchCustomers, updateNotificationIds } from '@/lib/customers';
import { getAuthRedirectUrl } from '@/lib/auth-callback';
import { requestAccountDeletion } from '@/lib/accountDeletion';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { Profile } from '@/types/database';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  isPro: boolean;
  signInWithApple: () => Promise<Session>;
  signInWithEmail: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** How long after Apple Sign In we refuse to clear the session (ms). */
const SESSION_PROTECT_MS = 30_000;

function fallbackProfile(userId: string): Profile {
  return {
    id: userId,
    subscription_tier: 'free',
    subscription_expires_at: null,
    business_name: null,
    business_phone: null,
    business_email: null,
    business_address_line1: null,
    business_address_line2: null,
    business_city: null,
    business_postcode: null,
    logo_path: null,
    business_type: null,
    work_location: 'visit_customers',
    onboarding_completed: true,
    created_at: new Date().toISOString(),
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  /** Bumped on sign-in/sign-out so stale bootstrap results cannot clobber state. */
  const authEpochRef = useRef(0);
  const sessionRef = useRef<Session | null>(null);
  /** Ignore spurious SIGNED_OUT / null session for a window after Apple Sign In. */
  const protectSessionUntilRef = useRef(0);
  const signingOutRef = useRef(false);

  const commitSession = useCallback((next: Session | null) => {
    sessionRef.current = next;
    setSession(next);
    if (!next) setProfile(null);
  }, []);

  const isProtected = useCallback(() => {
    return Date.now() < protectSessionUntilRef.current && !!sessionRef.current?.user?.id;
  }, []);

  const syncReminders = useCallback(async (userId: string) => {
    try {
      const customers = await fetchCustomers(userId);
      await resyncAllFollowUpNotifications(customers, async (customerId, notification_ids) => {
        await updateNotificationIds(userId, customerId, notification_ids);
      });
    } catch (error) {
      console.warn('Failed to resync reminders', error);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const userId = sessionRef.current?.user?.id;
    if (!userId) return;
    try {
      const nextProfile = await ensureProfile(userId);
      setProfile(nextProfile);

      try {
        const entitled = await hasProEntitlement();
        if (entitled && nextProfile.subscription_tier !== 'pro') {
          await updateSubscriptionTier(userId, 'pro', null);
          setProfile({ ...nextProfile, subscription_tier: 'pro' });
        }
      } catch (error) {
        console.warn('Failed to sync subscription entitlement', error);
      }
    } catch (error) {
      console.warn('Failed to refresh profile', error);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const bootstrapEpoch = authEpochRef.current;

    // Single source of truth — do NOT also race a late getSession() that can
    // overwrite a successful Apple Sign In with null (App Review rejection cause).
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;

      if (event === 'INITIAL_SESSION') {
        if (authEpochRef.current === bootstrapEpoch && !sessionRef.current) {
          commitSession(nextSession);
        }
        setLoading(false);
        return;
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        if (nextSession?.user?.id) {
          commitSession(nextSession);
        }
        return;
      }

      if (event === 'SIGNED_OUT') {
        if (signingOutRef.current) {
          commitSession(null);
          return;
        }
        // Never bounce a brand-new Apple session back to sign-in.
        if (isProtected()) {
          console.warn('Ignoring SIGNED_OUT during Apple Sign In protect window');
          return;
        }
        commitSession(null);
      }
    });

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void supabase.auth.startAutoRefresh();
      } else {
        void supabase.auth.stopAutoRefresh();
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
      appState.remove();
    };
  }, [commitSession, isProtected]);

  useEffect(() => {
    if (!session?.user?.id) return;

    let active = true;
    const userId = session.user.id;

    (async () => {
      try {
        const nextProfile = await ensureProfile(userId);
        if (!active) return;
        setProfile(nextProfile);
      } catch (error) {
        console.warn('Failed to load profile', error);
        if (!active) return;
        // Fail open so reviewers still reach Home after Sign in with Apple.
        setProfile((current) => current ?? fallbackProfile(userId));
      }

      try {
        await loginPurchases(userId);
      } catch (error) {
        console.warn('RevenueCat login failed', error);
      }

      try {
        await syncReminders(userId);
      } catch (error) {
        console.warn('Reminder sync failed', error);
      }
    })();

    const unsubscribe = subscribeToCustomerInfo(() => {
      void refreshProfile();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [session?.user?.id, refreshProfile, syncReminders]);

  const signInWithApple = useCallback(async (): Promise<Session> => {
    if (Platform.OS !== 'ios') {
      throw new Error('Sign in with Apple is only available on iOS');
    }

    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });

    if (!credential.identityToken) {
      throw new Error('Apple Sign In failed — no identity token');
    }

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
    });

    if (error) throw error;
    if (!data.session?.user?.id) {
      throw new Error(
        'Apple Sign In succeeded but no session was created. Check Supabase Apple provider Client IDs include com.tradekeep.app.',
      );
    }

    const nextSession = data.session;

    // Lock in session BEFORE any async listener can race with null.
    authEpochRef.current += 1;
    protectSessionUntilRef.current = Date.now() + SESSION_PROTECT_MS;
    signingOutRef.current = false;
    commitSession(nextSession);
    // Optimistic profile so the auth gate never waits on network after Apple Sign In.
    setProfile(fallbackProfile(nextSession.user.id));
    setLoading(false);

    // Defer metadata update so it cannot deadlock the auth client during SIGNED_IN.
    if (credential.fullName?.givenName || credential.fullName?.familyName) {
      const nameParts = [
        credential.fullName.givenName,
        credential.fullName.middleName,
        credential.fullName.familyName,
      ].filter(Boolean);
      setTimeout(() => {
        void supabase.auth
          .updateUser({
            data: {
              full_name: nameParts.join(' '),
              given_name: credential.fullName?.givenName,
              family_name: credential.fullName?.familyName,
            },
          })
          .catch((err) => console.warn('Failed to save Apple full name', err));
      }, 0);
    }

    // Re-persist + verify. If storage read fails, keep the in-memory session anyway.
    try {
      await supabase.auth.setSession({
        access_token: nextSession.access_token,
        refresh_token: nextSession.refresh_token,
      });
    } catch (err) {
      console.warn('setSession after Apple Sign In failed; keeping memory session', err);
    }

    return nextSession;
  }, [commitSession]);

  const signInWithEmail = useCallback(async (email: string) => {
    const redirectTo = getAuthRedirectUrl();
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: redirectTo,
        shouldCreateUser: true,
      },
    });

    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    signingOutRef.current = true;
    protectSessionUntilRef.current = 0;
    authEpochRef.current += 1;
    await logoutPurchases();
    const { error } = await supabase.auth.signOut();
    commitSession(null);
    if (error) throw error;
  }, [commitSession]);

  const deleteAccount = useCallback(async () => {
    signingOutRef.current = true;
    protectSessionUntilRef.current = 0;
    authEpochRef.current += 1;

    await requestAccountDeletion();

    try {
      await logoutPurchases();
    } catch (error) {
      console.warn('RevenueCat logout after account deletion failed', error);
    }

    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // Server-side user is already gone; clear local state regardless.
    }

    commitSession(null);
  }, [commitSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      loading,
      isPro: profile?.subscription_tier === 'pro',
      signInWithApple,
      signInWithEmail,
      signOut,
      deleteAccount,
      refreshProfile,
    }),
    [session, profile, loading, signInWithApple, signInWithEmail, signOut, deleteAccount, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}

export { isSupabaseConfigured };
