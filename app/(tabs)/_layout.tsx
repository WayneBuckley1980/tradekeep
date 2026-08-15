import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { BrandTitle } from '@/components/BrandTitle';
import { GlobalFab } from '@/components/GlobalFab';
import { colors } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';

export default function TabLayout() {
  const { session, loading } = useAuth();

  // Prefer spinner over bouncing to sign-in while auth is settling.
  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.textPrimary} />
      </View>
    );
  }

  // If we somehow land here without a session, go through the root gate
  // (spinner / restore) instead of flashing the sign-in screen.
  if (!session) {
    return <Redirect href="/" />;
  }

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.textPrimary,
          tabBarStyle: {
            backgroundColor: colors.background,
            borderTopColor: colors.borderSubtle,
          },
          tabBarActiveTintColor: colors.textPrimary,
          tabBarInactiveTintColor: colors.textMuted,
        }}
      >
        <Tabs.Screen
          name="home"
          options={{
            title: 'Home',
            headerTitle: () => <BrandTitle />,
          }}
        />
        <Tabs.Screen name="clients" options={{ href: null }} />
        <Tabs.Screen name="jobs" options={{ title: 'Jobs' }} />
        <Tabs.Screen name="money" options={{ title: 'Money' }} />
        <Tabs.Screen name="more" options={{ title: 'More' }} />
      </Tabs>
      <GlobalFab />
    </View>
  );
}
