import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { handleAuthCallbackUrl, urlHasAuthCredentials } from '@/lib/auth-callback';

/**
 * Catches magic-link / auth deep links even when Expo Router does not land on
 * /auth/callback (e.g. cold start with tokens in the URL fragment).
 */
export function AuthDeepLinkHandler() {
  useEffect(() => {
    let active = true;

    async function handle(url: string | null) {
      if (!url || !urlHasAuthCredentials(url)) return;

      try {
        const session = await handleAuthCallbackUrl(url);
        if (!active || !session) return;
        router.replace('/');
      } catch (error) {
        console.warn('Auth deep link failed', error);
        if (!active) return;
        if (!url.includes('/auth/callback')) {
          router.replace('/auth/callback');
        }
      }
    }

    void handle(Linking.getLinkingURL());
    void Linking.getInitialURL().then((initialUrl) => {
      if (active) void handle(initialUrl);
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
