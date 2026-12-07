import * as Crypto from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/subscriber/avatar';
import { ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { formatPlanPrice } from '@/features/subscriber/format';
import { useCancelMembership, useMembership, useRenewMembership } from '@/features/subscription/subscription.service';
import { colors } from '@/theme/colors';

function formatDate(value: string | null) { return value ? new Date(value).toLocaleString() : 'Not started'; }

export default function SubscriptionDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const query = useMembership(id);
  const cancel = useCancelMembership();
  const renewal = useRenewMembership();
  const [renewalKey, setRenewalKey] = useState(() => Crypto.randomUUID());
  const [renewalForm, setRenewalForm] = useState(false);
  const [operator, setOperator] = useState<'mtn' | 'orange'>('mtn');
  const [phone, setPhone] = useState('');
  const [renewalMessage, setRenewalMessage] = useState('');
  if (query.isLoading) return <Screen><LoadingState label="Loading membership" /></Screen>;
  if (query.isError || !query.data) return <Screen><ErrorState message={query.error?.message ?? 'Membership not found.'} onRetry={() => void query.refetch()} /></Screen>;
  const membership = query.data;
  function cancelMembership() {
    Alert.alert('Cancel membership?', membership.status === 'active' ? 'Access continues through the paid period and ends on the expiry date.' : 'This pending membership will be cancelled.', [
      { text: 'Keep membership', style: 'cancel' },
      { text: 'Cancel membership', style: 'destructive', onPress: () => cancel.mutate(membership.id, { onError: (error) => Alert.alert('Could not cancel', error.message) }) },
    ]);
  }
  async function renew() {
    if (!phone.trim()) return setRenewalMessage('Enter the mobile money number.');
    setRenewalMessage('');
    try {
      await renewal.mutateAsync({ subscriptionId: membership.id, operator, phoneNumber: phone, idempotencyKey: renewalKey });
      setRenewalMessage('Renewal payment is pending provider verification. Your membership dates will change only after the backend verifies payment.');
      setRenewalKey(Crypto.randomUUID());
    } catch (cause) { setRenewalMessage(cause instanceof Error ? cause.message : 'Renewal payment could not be initiated.'); }
  }
  return <Screen>
    <Button label="Back" variant="text" onPress={() => router.back()} style={styles.back} />
    <Card style={styles.card}>
      <View style={styles.creator}><Avatar name={membership.creator.displayName} uri={membership.creator.profilePicture} size={58} /><View style={styles.copy}><Text style={styles.creatorName}>{membership.creator.displayName}</Text><Text style={styles.planName}>{membership.plan.name}</Text></View></View>
      <View style={styles.divider} />
      <Row label="Status" value={membership.status} />
      <Row label="Price" value={formatPlanPrice(membership.plan.price ?? membership.plan.priceXaf, membership.plan.currency)} />
      <Row label="Billing" value={membership.plan.billingInterval ?? `${membership.plan.durationDays} days`} />
      <Row label="Started" value={formatDate(membership.startDate)} />
      <Row label={membership.cancelAtPeriodEnd ? 'Access ends' : 'Expires'} value={formatDate(membership.endDate)} />
      {membership.createdAt ? <Row label="Created" value={formatDate(membership.createdAt)} /> : null}
      {membership.cancelAtPeriodEnd ? <Text style={styles.notice}>Cancellation is scheduled. Access remains available until the expiry date.</Text> : null}
    </Card>
    {(membership.status === 'active' || membership.status === 'pending') && !membership.cancelAtPeriodEnd ? <Button label="Cancel membership" variant="secondary" loading={cancel.isPending} onPress={cancelMembership} /> : null}
    {(membership.status === 'active' || membership.status === 'expired') ? <>
      {!renewalForm ? <Button label="Renew membership" variant="secondary" onPress={() => setRenewalForm(true)} /> : <Card style={styles.renewCard}>
        <Text style={styles.creatorName}>Renew membership</Text>
        <TextField label="Mobile money number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="6XX XXX XXX" />
        <View style={styles.methods}>{(['mtn', 'orange'] as const).map((item) => <Pressable key={item} onPress={() => setOperator(item)} style={[styles.method, operator === item && styles.selected]}><Text style={[styles.methodText, operator === item && styles.selectedText]}>{item === 'mtn' ? 'MTN Money' : 'Orange Money'}</Text></Pressable>)}</View>
        {renewalMessage ? <Text accessibilityRole="alert" style={styles.notice}>{renewalMessage}</Text> : null}
        <Button label="Start renewal payment" loading={renewal.isPending} onPress={() => void renew()} />
        <Button label="Close" variant="text" onPress={() => setRenewalForm(false)} />
      </Card>}
    </> : null}
    {membership.creator.id ? <Button label="View creator" variant="text" onPress={() => router.push({ pathname: '/(subscriber)/creator/[id]', params: { id: membership.creator.id! } })} /> : null}
  </Screen>;
}

function Row({ label, value }: { label: string; value: string }) {
  return <View style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', paddingHorizontal: 0 }, card: { gap: 16 }, creator: { flexDirection: 'row', alignItems: 'center', gap: 12 }, copy: { gap: 4 },
  creatorName: { color: colors.text, fontWeight: '700', fontSize: 17 }, planName: { color: colors.textMuted, fontSize: 14 }, divider: { height: 1, backgroundColor: colors.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }, label: { color: colors.textMuted, fontSize: 13 }, value: { color: colors.text, fontSize: 13, fontWeight: '600', textAlign: 'right', flexShrink: 1 },
  notice: { padding: 12, borderRadius: 12, color: colors.primary, backgroundColor: colors.secondary, fontSize: 13, lineHeight: 19 },
  renewCard: { gap: 13 }, methods: { flexDirection: 'row', gap: 10 }, method: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.border }, selected: { borderColor: colors.primary, backgroundColor: colors.secondary }, methodText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' }, selectedText: { color: colors.primary },
});
