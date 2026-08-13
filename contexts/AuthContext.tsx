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
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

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
  /** Bumped on sign-in so a late cold-start getSession cannot wipe the new session. */
  const authEpochRef = useRef(0);
  const signedInUserIdRef = useRef<string | null>(null);
  /** Ignore spurious SIGNED_OUT for a short window after Apple Sign In. */
  const protectSessionUntilRef = useRef(0);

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
    if (!session?.user?.id) return;
    const nextProfile = await ensureProfile(session.user.id);
    setProfile(nextProfile);

    try {
      const entitled = await hasProEntitlement();
      if (entitled && nextProfile.subscription_tier !== 'pro') {
        await updateSubscriptionTier(session.user.id, 'pro', null);
        setProfile({ ...nextProfile, subscription_tier: 'pro' });
      }
    } catch (error) {
      console.warn('Failed to sync subscription entitlement', error);
    }
  }, [session?.user?.id]);

  useEffect(() => {
    let mounted = true;
    const bootstrapEpoch = authEpochRef.current;

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;

      if (event === 'INITIAL_SESSION') {
        // Ignore if Apple Sign In already advanced the epoch.
        if (authEpochRef.current === bootstrapEpoch) {
          signedInUserIdRef.current = nextSession?.user?.id ?? null;
          setSession(nextSession);
          if (!nextSession) setProfile(null);
        }
        setLoading(false);
        return;
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        if (nextSession?.user?.id) {
          signedInUserIdRef.current = nextSession.user.id;
          setSession(nextSession);
        }
        return;
      }

      if (event === 'SIGNED_OUT') {
        // Do not clear a brand-new Apple session if a spurious SIGNED_OUT races in.
        if (Date.now() < protectSessionUntilRef.current && signedInUserIdRef.current) {
          return;
        }
        signedInUserIdRef.current = null;
        setSession(null);
        setProfile(null);
      }
    });

    // Fallback if INITIAL_SESSION never arrives. Must not overwrite a newer sign-in.
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      if (authEpochRef.current !== bootstrapEpoch) {
        setLoading(false);
        return;
      }
      signedInUserIdRef.current = data.session?.user?.id ?? null;
      setSession(data.session);
      setLoading(false);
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
  }, []);

  useEffect(() => {
    if (!session?.user?.id) {
      setProfile(null);
      return;
    }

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
        setProfile(fallbackProfile(userId));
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
    if (!data.session) {
      throw new Error(
        'Apple Sign In succeeded but no session was created. Check Supabase Apple provider Client IDs include com.tradekeep.app.',
      );
    }

    // Advance epoch BEFORE any async listener/bootstrap can race with null.
    authEpochRef.current += 1;
    signedInUserIdRef.current = data.session.user.id;
    protectSessionUntilRef.current = Date.now() + 15_000;
    setSession(data.session);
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

    const { data: verified } = await supabase.auth.getSession();
    if (verified.session?.user?.id) {
      signedInUserIdRef.current = verified.session.user.id;
      setSession(verified.session);
      return verified.session;
    }

    return data.session;
  }, []);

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
    await logoutPurchases();
    authEpochRef.current += 1;
    signedInUserIdRef.current = null;
    protectSessionUntilRef.current = 0;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setSession(null);
    setProfile(null);
  }, []);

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
      refreshProfile,
    }),
    [session, profile, loading, signInWithApple, signInWithEmail, signOut, refreshProfile],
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
