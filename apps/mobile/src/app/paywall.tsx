import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Body, Heading } from '@/components/ui/typography';
import { useAuthenticationState } from '@/features/auth/auth.service';
import { setVisitorMode } from '@/features/auth/visitor-mode';
import { formatDuration, formatPlanPrice } from '@/features/subscriber/format';
import { usePublicPlans, useTodayQuota } from '@/features/usage/usage.service';
import { colors } from '@/theme/colors';

function formatResetTime(resetsAt: string | null | undefined): string {
  if (!resetsAt) return 'midnight';
  const date = new Date(resetsAt);
  if (Number.isNaN(date.getTime())) return 'midnight';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function PaywallScreen() {
  const params = useLocalSearchParams<{ resetsAt?: string }>();
  const router = useRouter();
  const auth = useAuthenticationState();
  const quota = useTodayQuota();
  const plans = usePublicPlans();

  const resetsAt = params.resetsAt ?? quota.data?.resetsAt ?? null;
  const isVisitor = auth.status !== 'authenticated';

  function openAuth(path: '/(auth)/account-type' | '/(auth)/login') {
    setVisitorMode(false);
    router.replace(path);
  }

  return (
    <Screen>
      {auth.user?.role === 'creator' ? (
        <Body>Switch to subscriber mode in Profile to purchase a plan.</Body>
      ) : null}
      <Button label="Close" variant="text" onPress={() => router.back()} style={styles.back} />
      <View style={styles.hero}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>DAILY LIMIT REACHED</Text>
        </View>
        <Heading>Free daily viewing time is used up</Heading>
        <Body>
          Your free viewing allowance resets at {formatResetTime(resetsAt)}. Subscribe to any
          creator plan for unlimited feed access.
        </Body>
      </View>

      {isVisitor ? (
        <Card style={styles.visitorCard}>
          <Text style={styles.cardTitle}>Continue with an account</Text>
          <Body>Create an account or sign in to subscribe and unlock unlimited viewing.</Body>
          <Button label="Create an account" onPress={() => openAuth('/(auth)/account-type')} />
          <Button label="Sign in" variant="secondary" onPress={() => openAuth('/(auth)/login')} />
        </Card>
      ) : null}

      <Text style={styles.sectionTitle}>Available subscription plans</Text>
      {plans.isLoading ? (
        <LoadingState label="Loading subscription plans" />
      ) : plans.isError ? (
        <ErrorState message={plans.error.message} onRetry={() => void plans.refetch()} />
      ) : plans.data?.length ? (
        plans.data.map((plan) => (
          <Card key={plan.id} style={styles.planCard}>
            <View style={styles.planHeader}>
              <View style={styles.planCopy}>
                <Text style={styles.planName}>{plan.name}</Text>
                {plan.creatorDisplayName ? (
                  <Text style={styles.planCreator}>by {plan.creatorDisplayName}</Text>
                ) : null}
              </View>
              <Text style={styles.planPrice}>
                {formatPlanPrice(plan.price ?? plan.priceXaf, plan.currency)}
              </Text>
            </View>
            <Text style={styles.planMeta}>
              {formatDuration(plan.durationDays)} · {plan.durationDays} days
            </Text>
            {plan.description ? <Text style={styles.planDesc}>{plan.description}</Text> : null}
            {plan.benefits?.length ? (
              <View style={styles.benefits}>
                {plan.benefits.map((benefit) => (
                  <Text key={benefit} style={styles.benefit}>
                    • {benefit}
                  </Text>
                ))}
              </View>
            ) : null}
            {auth.user?.role === 'subscriber' && plan.creatorId ? (
              <Button
                label="Subscribe with Mobile Money"
                onPress={() =>
                  router.push({
                    pathname: '/(subscriber)/checkout',
                    params: { creatorId: plan.creatorId!, planId: plan.id },
                  })
                }
              />
            ) : null}
          </Card>
        ))
      ) : (
        <EmptyState
          title="No plans published yet"
          message="Discover creators to see membership options as they become available."
          actionLabel="Discover creators"
          onAction={() => router.replace('/(tabs)/explore')}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  hero: { gap: 10 },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFF5E3',
  },
  badgeText: { color: colors.warning, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  visitorCard: { gap: 12 },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: 4 },
  planCard: { gap: 10 },
  planHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  planCopy: { flex: 1, gap: 3 },
  planName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  planCreator: { color: colors.primary, fontSize: 12, fontWeight: '600' },
  planPrice: { color: colors.text, fontSize: 16, fontWeight: '800' },
  planMeta: { color: colors.textMuted, fontSize: 12 },
  planDesc: { color: colors.text, fontSize: 13, lineHeight: 19 },
  benefits: { gap: 4 },
  benefit: { color: colors.textMuted, fontSize: 12 },
});
