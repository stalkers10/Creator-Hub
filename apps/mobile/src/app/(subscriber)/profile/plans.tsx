import { Link, useRouter } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { formatPlanPrice } from '@/features/subscriber/format';
import {
  useManagedPlans,
  usePlanDeleteMutation,
  usePlanMutation,
  type ManagedPlan,
} from '@/features/subscription/subscription.service';
import { colors } from '@/theme/colors';

export default function CreatorPlansScreen() {
  const router = useRouter();
  const plans = useManagedPlans();
  const remove = usePlanDeleteMutation();
  const setActive = usePlanMutation();

  function confirmDelete(plan: ManagedPlan) {
    Alert.alert(
      'Delete plan?',
      `Delete “${plan.name}”? Plans with membership history must be deactivated instead.`,
      [
        { text: 'Keep plan', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            remove.mutate(plan.id, {
              onError: (error) => Alert.alert('Could not delete plan', error.message),
            }),
        },
      ],
    );
  }

  async function toggleActive(plan: ManagedPlan) {
    setActive.mutate(
      {
        draft: {
          name: plan.name,
          description: plan.description,
          price: plan.price ?? plan.priceXaf,
          currency: plan.currency ?? 'XAF',
          billingInterval: plan.billingInterval ?? 'monthly',
          benefits: plan.benefits ?? [],
          isActive: !plan.isActive,
        },
        planId: plan.id,
      },
      { onError: (error) => Alert.alert('Could not update plan', error.message) },
    );
  }

  return (
    <Screen>
      <Button
        label="Back"
        variant="text"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))}
      />
      <View style={styles.heading}>
        <Text style={styles.title}>Membership plans</Text>
        <Text style={styles.subtitle}>Create and manage the benefits subscribers can join.</Text>
      </View>
      <Button
        label="Create a plan"
        onPress={() => router.push('/(subscriber)/profile/plan-edit')}
      />
      {plans.isLoading ? (
        <LoadingState label="Loading your plans" />
      ) : plans.isError ? (
        <ErrorState message={plans.error.message} onRetry={() => void plans.refetch()} />
      ) : plans.data?.length ? (
        plans.data.map((plan) => (
          <Card key={plan.id} style={styles.card}>
            <View style={styles.row}>
              <View style={styles.copy}>
                <Text style={styles.planName}>{plan.name}</Text>
                <Text style={styles.muted}>
                  {formatPlanPrice(plan.price ?? plan.priceXaf, plan.currency)} ·{' '}
                  {plan.billingInterval ?? 'monthly'}
                </Text>
              </View>
              <Text style={[styles.status, plan.isActive ? styles.enabled : styles.disabled]}>
                {plan.isActive ? 'Active' : 'Inactive'}
              </Text>
            </View>
            {plan.description ? <Text style={styles.muted}>{plan.description}</Text> : null}
            <Text style={styles.muted}>
              {plan.subscriberCount} active subscribers · {plan.subscriptionCount} subscription
              records
            </Text>
            <View style={styles.actions}>
              <Button
                label="Edit"
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: '/(subscriber)/profile/plan-edit',
                    params: { planId: plan.id },
                  })
                }
              />
              <Button
                label={plan.isActive ? 'Deactivate' : 'Activate'}
                variant="secondary"
                loading={setActive.isPending}
                onPress={() => void toggleActive(plan)}
              />
            </View>
            {!plan.subscriptionCount ? (
              <Pressable onPress={() => confirmDelete(plan)} style={styles.delete}>
                <Text style={styles.deleteText}>Delete plan</Text>
              </Pressable>
            ) : null}
          </Card>
        ))
      ) : (
        <EmptyState
          title="No plans yet"
          message="Create a membership plan to show subscribers what you offer."
        />
      )}
      <Link href="/(tabs)/profile" asChild>
        <Pressable>
          <Text style={styles.back}>Back to profile</Text>
        </Pressable>
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 7 },
  title: { color: colors.text, fontSize: 27, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  card: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  copy: { flex: 1, gap: 5 },
  planName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  muted: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  status: { fontSize: 12, fontWeight: '700' },
  enabled: { color: colors.success },
  disabled: { color: colors.textMuted },
  actions: { flexDirection: 'row', gap: 9 },
  delete: { alignSelf: 'flex-start', minHeight: 38, justifyContent: 'center' },
  deleteText: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  back: { color: colors.primary, fontWeight: '700', paddingVertical: 12 },
});
