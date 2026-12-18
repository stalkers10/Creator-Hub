import { Link } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/subscriber/avatar';
import { formatDuration, formatPlanPrice } from '@/features/subscriber/format';
import type { Membership } from '@/features/subscriber/types';
import { useCancelMembership } from '@/features/subscription/subscription.service';
import { colors } from '@/theme/colors';

export function SubscriptionCard({ membership }: { membership: Membership }) {
  const active = membership.status === 'active';
  const renewDate = membership.renewalDate ?? membership.endDate;
  const cancel = useCancelMembership();
  function confirmCancel() {
    Alert.alert(
      'Cancel membership?',
      active
        ? 'Access will continue through the current paid period.'
        : 'This pending membership will be cancelled.',
      [
        { text: 'Keep membership', style: 'cancel' },
        {
          text: 'Cancel membership',
          style: 'destructive',
          onPress: () =>
            cancel.mutate(membership.id, {
              onError: (error) => Alert.alert('Could not cancel membership', error.message),
            }),
        },
      ],
    );
  }
  return (
    <View style={styles.card}>
      <Link
        href={{ pathname: '/(subscriber)/subscriptions/[id]', params: { id: membership.id } }}
        asChild
      >
        <Pressable accessibilityRole="link" style={styles.creator}>
          <Avatar
            name={membership.creator.displayName}
            uri={membership.creator.profilePicture}
            size={52}
          />
          <View style={styles.info}>
            <Text style={styles.name}>{membership.creator.displayName}</Text>
            <Text style={styles.plan}>{membership.plan.name}</Text>
          </View>
          <View style={[styles.status, active ? styles.active : styles.inactive]}>
            <Text style={[styles.statusText, active ? styles.activeText : styles.inactiveText]}>
              {membership.status}
            </Text>
          </View>
        </Pressable>
      </Link>
      <View style={styles.divider} />
      <View style={styles.bottom}>
        <Text style={styles.price}>
          {formatPlanPrice(
            membership.plan.price ?? membership.plan.priceXaf,
            membership.plan.currency,
          )}{' '}
          <Text style={styles.period}>{formatDuration(membership.plan.durationDays)}</Text>
        </Text>
        <Text style={styles.renew}>
          {membership.cancelAtPeriodEnd && renewDate
            ? `Ends ${new Date(renewDate).toLocaleDateString()}`
            : active && renewDate
              ? `Renews ${new Date(renewDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
              : 'Membership inactive'}
        </Text>
      </View>
      {(active || membership.status === 'pending') && !membership.cancelAtPeriodEnd ? (
        <Pressable disabled={cancel.isPending} onPress={confirmCancel} style={styles.cancel}>
          <Text style={styles.cancelText}>
            {cancel.isPending ? 'Cancelling…' : 'Cancel membership'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 14,
  },
  creator: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  info: { flex: 1, gap: 4 },
  name: { color: colors.text, fontWeight: '700', fontSize: 15 },
  plan: { color: colors.textMuted, fontSize: 13 },
  status: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  active: { backgroundColor: '#E7F4EF' },
  inactive: { backgroundColor: '#F1F0F4' },
  statusText: { textTransform: 'capitalize', fontSize: 11, fontWeight: '700' },
  activeText: { color: colors.success },
  inactiveText: { color: colors.textMuted },
  divider: { height: 1, backgroundColor: colors.border },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  price: { color: colors.text, fontWeight: '700', fontSize: 14 },
  period: { color: colors.textMuted, fontWeight: '400', fontSize: 12 },
  renew: { color: colors.textMuted, fontSize: 12 },
  cancel: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' },
  cancelText: { color: colors.danger, fontSize: 13, fontWeight: '700' },
});
