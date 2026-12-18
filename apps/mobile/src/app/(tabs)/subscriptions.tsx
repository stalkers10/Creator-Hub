import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { SubscriptionCard } from '@/components/subscriber/subscription-card';
import { DemoBadge, EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { useMemberships } from '@/features/subscription/subscription.service';
import { colors } from '@/theme/colors';

export default function SubscriptionsScreen() {
  const router = useRouter();
  const memberships = useMemberships();
  const activeCount =
    memberships.data?.subscriptions.filter((item) => item.status === 'active').length ?? 0;
  return (
    <Screen>
      <View style={styles.heading}>
        <Text style={styles.title}>Subscriptions</Text>
        <Text style={styles.subtitle}>Your memberships, all in one place.</Text>
      </View>
      <DemoBadge />
      {memberships.isLoading ? (
        <LoadingState label="Loading memberships" />
      ) : memberships.isError ? (
        <ErrorState
          message={memberships.error.message}
          onRetry={() => void memberships.refetch()}
        />
      ) : memberships.data?.subscriptions.length ? (
        <>
          <Text style={styles.summary}>
            {activeCount} active {activeCount === 1 ? 'membership' : 'memberships'}
          </Text>
          {memberships.data.subscriptions.map((membership) => (
            <SubscriptionCard key={membership.id} membership={membership} />
          ))}
          <Button
            label="Payment history"
            variant="secondary"
            onPress={() => router.push('/(subscriber)/profile/payments')}
          />
          <Button
            label="Discover creators"
            variant="secondary"
            onPress={() => router.push('/(tabs)/explore')}
          />
        </>
      ) : (
        <EmptyState
          title="No memberships yet"
          message="Join a creator’s community to unlock their members-only work."
          actionLabel="Discover creators"
          onAction={() => router.push('/(tabs)/explore')}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 7 },
  title: { color: colors.text, fontSize: 27, lineHeight: 33, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  summary: { color: colors.text, fontWeight: '700', fontSize: 14 },
});
