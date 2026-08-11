/**
 * Magic-link / deep-link auth helpers for Expo + Supabase.
 * Uses expo-auth-session QueryParams (handles both #hash and ?query tokens).
 */
import * as QueryParams from 'expo-auth-session/build/QueryParams';
import { makeRedirectUri } from 'expo-auth-session';

import { supabase } from '@/lib/supabase';

/** Stable app redirect used in magic-link emails and Supabase allow-list. */
export function getAuthRedirectUrl(): string {
  return makeRedirectUri({
    scheme: 'tradekeep',
    path: 'auth/callback',
  });
}

export async function createSessionFromUrl(url: string) {
  const { params, errorCode } = QueryParams.getQueryParams(url);

  if (errorCode) {
    throw new Error(String(errorCode));
  }

  const error = params.error ? String(params.error) : null;
  const errorDescription = params.error_description
    ? String(params.error_description).replace(/\+/g, ' ')
    : null;
  if (error) {
    throw new Error(errorDescription ?? error);
  }

  const code = params.code ? String(params.code) : null;
  if (code) {
    const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) throw exchangeError;
    if (!data.session) throw new Error('Could not create a session from this magic link.');
    return data.session;
  }

  const access_token = params.access_token ? String(params.access_token) : null;
  const refresh_token = params.refresh_token ? String(params.refresh_token) : null;

  if (access_token && refresh_token) {
    const { data, error: sessionError } = await supabase.auth.setSession({
      access_token,
      refresh_token,
    });
    if (sessionError) throw sessionError;
    if (!data.session) throw new Error('Could not create a session from this magic link.');
    return data.session;
  }

  // Token hash flow (some email templates)
  const token_hash = params.token_hash ? String(params.token_hash) : null;
  const type = params.type ? String(params.type) : null;
  if (token_hash && type) {
    const { data, error: verifyError } = await supabase.auth.verifyOtp({
      token_hash,
      type: type as 'email' | 'signup' | 'invite' | 'magiclink' | 'recovery' | 'email_change',
    });
    if (verifyError) throw verifyError;
    if (!data.session) throw new Error('Could not verify this magic link.');
    return data.session;
  }

  throw new Error(
    'This magic link did not include sign-in details. Request a new link from the sign-in screen.',
  );
}

export function urlLooksLikeAuthCallback(url: string | null | undefined): boolean {
  if (!url) return false;
  return (
    url.includes('access_token=') ||
    url.includes('refresh_token=') ||
    url.includes('code=') ||
    url.includes('token_hash=') ||
    url.includes('error=') ||
    url.includes('/auth/callback')
  );
}
