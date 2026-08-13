import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { colors } from '@/constants/theme';

export default function Index() {
  const { session, loading, profile } = useAuth();

  // Wait for session restore and first profile load so Apple reviewers
  // never flash sign-in after a successful authentication.
  // If session exists, never redirect to sign-in while profile is still loading.
  if (loading || (session && !profile)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.textPrimary} />
      </View>
    );
  }

  if (session) {
    if (profile && !profile.onboarding_completed) {
      return <Redirect href={'/onboarding' as never} />;
    }
    return <Redirect href="/(tabs)/home" />;
  }

  return <Redirect href="/(auth)/sign-in" />;
}
