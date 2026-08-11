import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { formatAuthError, handleAuthCallbackUrl, urlHasAuthCredentials } from '@/lib/auth-callback';
import { colors, spacing, typography } from '@/constants/theme';

const WAIT_FOR_URL_MS = 12000;

export default function AuthCallbackScreen() {
  const url = Linking.useLinkingURL();
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('Opening magic link…');
  const handledRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    async function handleCallback(incomingUrl: string) {
      if (!urlHasAuthCredentials(incomingUrl)) return;
      if (handledRef.current === incomingUrl) return;
      handledRef.current = incomingUrl;

      try {
        setStatus('Signing you in…');
        const session = await handleAuthCallbackUrl(incomingUrl);
        if (!session) return;
        if (!active) return;
        router.replace('/');
      } catch (err) {
        if (!active) return;
        setError(formatAuthError(err));
      }
    }

    const candidate = url ?? Linking.getLinkingURL();
    if (candidate && urlHasAuthCredentials(candidate)) {
      void handleCallback(candidate);
    } else {
      void Linking.getInitialURL().then((initialUrl) => {
        if (initialUrl && active && urlHasAuthCredentials(initialUrl)) {
          void handleCallback(initialUrl);
        }
      });

      timeoutId = setTimeout(() => {
        if (!active || handledRef.current) return;
        setError(
          'The magic link opened TradeKeep, but sign-in details never arrived. Open the link on the same iPhone you used to request it, or use Sign in with Apple.',
        );
      }, WAIT_FOR_URL_MS);
    }

    const sub = Linking.addEventListener('url', ({ url: nextUrl }) => {
      void handleCallback(nextUrl);
    });

    return () => {
      active = false;
      if (timeoutId) clearTimeout(timeoutId);
      sub.remove();
    };
  }, [url]);

  if (error) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Sign-in link failed</Text>
        <Text style={styles.message}>{error}</Text>
        <Text style={styles.link} onPress={() => router.replace('/(auth)/sign-in')}>
          Back to sign in
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ActivityIndicator color={colors.textPrimary} />
      <Text style={styles.message}>{status}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
  title: {
    ...typography.heading,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  message: {
    ...typography.body,
    color: colors.textSecondary,
    marginTop: spacing.md,
    textAlign: 'center',
  },
  link: {
    ...typography.body,
    color: colors.textPrimary,
    marginTop: spacing.lg,
    textDecorationLine: 'underline',
  },
});
