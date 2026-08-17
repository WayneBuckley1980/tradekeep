import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';

import { Card } from '@/components/Card';
import { colors, spacing, typography } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  openLegalUrl,
  PRIVACY_POLICY_URL,
  TERMS_OF_USE_URL,
} from '@/lib/legal';
import {
  getOfferings,
  isPurchasesConfigured,
  purchasePackage,
  restorePurchases,
} from '@/lib/purchases';

type PaywallSheetProps = {
  onClose?: () => void;
  reason?: string;
};

export function PaywallSheet({ onClose, reason }: PaywallSheetProps) {
  const { refreshProfile } = useAuth();
  const [monthly, setMonthly] = useState<PurchasesPackage | null>(null);
  const [annual, setAnnual] = useState<PurchasesPackage | null>(null);
  const [selected, setSelected] = useState<'monthly' | 'annual'>('annual');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    (async () => {
      if (!isPurchasesConfigured) {
        setLoading(false);
        return;
      }
      const offering = await getOfferings();
      setMonthly(offering?.monthly ?? null);
      setAnnual(offering?.annual ?? null);
      setLoading(false);
    })();
  }, []);

  const monthlyPrice = monthly?.product.priceString ?? '£6.99';
  const annualPrice = annual?.product.priceString ?? '£49.00';
  const selectedPkg = selected === 'monthly' ? monthly : annual;
  const selectedTitle = selected === 'monthly' ? 'TradeKeep Pro Monthly' : 'TradeKeep Pro Annual';
  const selectedLength = selected === 'monthly' ? '1 month' : '1 year';
  const selectedPrice = selected === 'monthly' ? monthlyPrice : annualPrice;

  const handlePurchase = async () => {
    const pkg = selectedPkg;
    if (!pkg) {
      Alert.alert(
        'Subscriptions unavailable',
        'Connect RevenueCat and App Store products to enable purchases. See README for setup.',
      );
      return;
    }

    setWorking(true);
    try {
      const success = await purchasePackage(pkg);
      if (success) {
        await refreshProfile();
        Alert.alert('Welcome to Pro', 'You now have unlimited clients.');
        onClose?.();
      }
    } catch (error) {
      Alert.alert('Purchase failed', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setWorking(false);
    }
  };

  const handleRestore = async () => {
    setWorking(true);
    try {
      const success = await restorePurchases();
      if (success) {
        await refreshProfile();
        Alert.alert('Restored', 'Your Pro subscription is active.');
        onClose?.();
      } else {
        Alert.alert('No subscription found', 'We could not find an active Pro subscription.');
      }
    } catch (error) {
      Alert.alert('Restore failed', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setWorking(false);
    }
  };

  const openLink = async (url: string) => {
    try {
      await openLegalUrl(url);
    } catch (error) {
      Alert.alert('Could not open link', error instanceof Error ? error.message : 'Unknown error');
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.textPrimary} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Upgrade to Pro</Text>
      <Text style={styles.subtitle}>
        {reason ?? 'Unlimited clients, same simple follow-up reminders.'}
      </Text>

      <Card style={styles.planCard}>
        <Pressable
          style={[styles.plan, selected === 'monthly' && styles.planSelected]}
          onPress={() => setSelected('monthly')}
        >
          <Text style={styles.planTitle}>TradeKeep Pro Monthly</Text>
          <Text style={styles.planMeta}>Length: 1 month</Text>
          <Text style={styles.planPrice}>{monthlyPrice} / month</Text>
        </Pressable>
        <Pressable
          style={[styles.plan, selected === 'annual' && styles.planSelected]}
          onPress={() => setSelected('annual')}
        >
          <Text style={styles.planTitle}>TradeKeep Pro Annual</Text>
          <Text style={styles.planMeta}>Length: 1 year</Text>
          <Text style={styles.planPrice}>{annualPrice} / year</Text>
          <Text style={styles.planHint}>Best value</Text>
        </Pressable>
      </Card>

      <Text style={styles.selectedSummary}>
        {selectedTitle} · {selectedLength} · {selectedPrice}
      </Text>

      <Pressable style={styles.cta} onPress={handlePurchase} disabled={working}>
        <Text style={styles.ctaText}>{working ? 'Working…' : 'Subscribe'}</Text>
      </Pressable>

      <Pressable onPress={handleRestore} disabled={working}>
        <Text style={styles.restore}>Restore purchases</Text>
      </Pressable>

      <Text style={styles.legal}>
        Payment is charged to your Apple ID at confirmation of purchase. The subscription
        automatically renews unless cancelled at least 24 hours before the end of the current
        period. Manage or cancel anytime in Settings → Apple ID → Subscriptions.
      </Text>

      <View style={styles.links}>
        <Pressable onPress={() => void openLink(PRIVACY_POLICY_URL)}>
          <Text style={styles.link}>Privacy Policy</Text>
        </Pressable>
        <Text style={styles.linkSep}>·</Text>
        <Pressable onPress={() => void openLink(TERMS_OF_USE_URL)}>
          <Text style={styles.link}>Terms of Use (EULA)</Text>
        </Pressable>
      </View>

      {!isPurchasesConfigured ? (
        <Text style={styles.devNote}>
          Dev mode: set EXPO_PUBLIC_REVENUECAT_API_KEY to test real purchases.
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  title: {
    ...typography.title,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  planCard: {
    gap: spacing.sm,
  },
  plan: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 12,
  },
  planSelected: {
    borderColor: colors.borderFocus,
  },
  planTitle: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  planMeta: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  planPrice: {
    ...typography.body,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  planHint: {
    ...typography.caption,
    color: colors.textPrimary,
    marginTop: spacing.xs,
    fontWeight: '600',
  },
  selectedSummary: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  cta: {
    backgroundColor: colors.ctaBackground,
    borderRadius: 12,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  ctaText: {
    ...typography.label,
    color: colors.ctaText,
    fontWeight: '700',
  },
  restore: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  legal: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.lg,
    lineHeight: 18,
  },
  links: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  link: {
    ...typography.caption,
    color: colors.textPrimary,
    textDecorationLine: 'underline',
    fontWeight: '600',
  },
  linkSep: {
    ...typography.caption,
    color: colors.textMuted,
  },
  devNote: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
});
