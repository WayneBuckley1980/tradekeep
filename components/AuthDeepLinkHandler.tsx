import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { createSessionFromUrl, urlLooksLikeAuthCallback } from '@/lib/auth-callback';

/**
 * Catches magic-link / auth deep links even when Expo Router does not land on
 * /auth/callback (e.g. cold start with tokens in the URL fragment).
 */
export function AuthDeepLinkHandler() {
  const handledRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    async function handle(url: string | null) {
      if (!url || !urlLooksLikeAuthCallback(url)) return;
      if (handledRef.current === url) return;
      handledRef.current = url;

      try {
        await createSessionFromUrl(url);
        if (!active) return;
        router.replace('/');
      } catch (error) {
        console.warn('Auth deep link failed', error);
        if (!active) return;
        // Let the dedicated callback screen show the error if we are already there.
        if (!url.includes('/auth/callback')) {
          router.replace('/auth/callback');
        }
      }
    }

    void handle(Linking.getLinkingURL());
    void Linking.getInitialURL().then((url) => {
      if (active) void handle(url);
    });

    const sub = Linking.addEventListener('url', ({ url }) => {
      void handle(url);
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  return null;
}
