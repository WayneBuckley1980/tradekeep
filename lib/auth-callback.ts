/**
 * Magic-link / deep-link auth helpers for Expo + Supabase.
 * Uses expo-auth-session QueryParams (handles both #hash and ?query tokens).
 */
import * as QueryParams from 'expo-auth-session/build/QueryParams';

import { supabase } from '@/lib/supabase';

/** Must match Supabase → Authentication → Redirect URLs exactly. */
export const AUTH_REDIRECT_URL = 'tradekeep://auth/callback';

export function getAuthRedirectUrl(): string {
  return AUTH_REDIRECT_URL;
}

/** True only when the URL actually carries auth credentials, not just the callback path. */
export function urlHasAuthCredentials(url: string | null | undefined): boolean {
  if (!url) return false;
  return (
    url.includes('access_token=') ||
    url.includes('refresh_token=') ||
    url.includes('code=') ||
    url.includes('token_hash=') ||
    url.includes('error=') ||
    (url.includes('token=') && url.includes('type='))
  );
}

/** @deprecated Use urlHasAuthCredentials — path-only matches caused premature failures. */
export function urlLooksLikeAuthCallback(url: string | null | undefined): boolean {
  return urlHasAuthCredentials(url);
}

let authUrlInFlight: string | null = null;

/** Process a deep link once, even if multiple listeners receive the same URL. */
export async function handleAuthCallbackUrl(url: string) {
  if (!urlHasAuthCredentials(url)) return null;
  if (authUrlInFlight === url) return null;

  authUrlInFlight = url;
  try {
    return await createSessionFromUrl(url);
  } finally {
    if (authUrlInFlight === url) authUrlInFlight = null;
  }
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
    if (exchangeError) {
      const msg = exchangeError.message.toLowerCase();
      if (msg.includes('flow state') || msg.includes('code verifier') || msg.includes('invalid')) {
        throw new Error(
          'This magic link must be opened on the same iPhone that requested it. Request a fresh link and try again.',
        );
      }
      throw exchangeError;
    }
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

  const token_hash = params.token_hash ? String(params.token_hash) : null;
  const token = params.token ? String(params.token) : null;
  const type = params.type ? String(params.type) : null;
  const otpType = type as 'email' | 'signup' | 'invite' | 'magiclink' | 'recovery' | 'email_change';

  if ((token_hash || token) && type) {
    const { data, error: verifyError } = await supabase.auth.verifyOtp({
      ...(token_hash ? { token_hash } : { token_hash: token! }),
      type: otpType,
    });
    if (verifyError) throw verifyError;
    if (!data.session) throw new Error('Could not verify this magic link.');
    return data.session;
  }

  throw new Error(
    'This magic link did not include sign-in details. Request a new link from the sign-in screen.',
  );
}

export function formatAuthError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Unknown error';
  const lower = message.toLowerCase();

  if (
    lower.includes('rate limit') ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('over_request_rate_limit')
  ) {
    return (
      'Email sign-in is temporarily limited. Supabase’s built-in email service allows about 2 emails ' +
      'per hour for the whole project (not per address). Use Sign in with Apple, wait about an hour, ' +
      'or add custom SMTP in Supabase → Project Settings → Authentication → SMTP.'
    );
  }

  return message;
}
