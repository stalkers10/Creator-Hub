import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PAYMENT_OPERATORS } from '@content-platform/shared';

import { ApiError } from '@/api/client';
import { Avatar } from '@/components/subscriber/avatar';
import { DemoBadge, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import { useCreatorProfile } from '@/features/creators/creators.service';
import { formatDuration, formatPlanPrice } from '@/features/subscriber/format';
import {
  useMembershipMutation,
  useVerifyPayment,
} from '@/features/subscription/subscription.service';
import { colors } from '@/theme/colors';

const operatorLabels: Record<(typeof PAYMENT_OPERATORS)[number], string> = {
  mtn: 'MTN Mobile Money',
  orange: 'Orange Money',
};

export default function CheckoutScreen() {
  const params = useLocalSearchParams<{ creatorId: string; planId: string }>();
  const router = useRouter();
  const creatorQuery = useCreatorProfile(params.creatorId ?? '');
  const [operator, setOperator] = useState<(typeof PAYMENT_OPERATORS)[number]>('mtn');
  const [phone, setPhone] = useState('');
  const checkout = useMembershipMutation();
  const verify = useVerifyPayment();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [verifiedStatus, setVerifiedStatus] = useState<string>('');
  if (confirmed && checkout.data)
    return (
      <Screen>
        <Heading>You’re in</Heading>
        <Card>
          <Text style={styles.name}>{checkout.data.subscription.plan?.name ?? 'Membership'}</Text>
          <Body>Your payment was confirmed.</Body>
        </Card>
        <Button
          label="Explore creator posts"
          onPress={() =>
            router.replace({
              pathname: '/(subscriber)/creator/[id]',
              params: { id: params.creatorId },
            })
          }
        />
        <Button
          variant="secondary"
          label="Manage membership"
          onPress={() =>
            router.replace({
              pathname: '/(subscriber)/subscriptions/[id]',
              params: { id: checkout.data.subscription.id },
            })
          }
        />
      </Screen>
    );
  if (creatorQuery.isLoading)
    return (
      <Screen>
        <LoadingState label="Preparing your membership" />
      </Screen>
    );
  if (creatorQuery.isError || !creatorQuery.data)
    return (
      <Screen>
        <Button
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
        />
        <ErrorState
          message={creatorQuery.error?.message ?? 'Membership details unavailable.'}
          onRetry={() => void creatorQuery.refetch()}
        />
      </Screen>
    );
  const { creator, plans } = creatorQuery.data;
  const plan = plans.find((item) => item.id === params.planId);
  if (!plan)
    return (
      <Screen>
        <ErrorState
          message="That membership plan is no longer available."
          onRetry={() => router.back()}
        />
      </Screen>
    );
  const selectedPlan = plan;

  async function confirm() {
    if (selectedPlan.currency === 'USD') return setError('Mobile money requires an XAF plan.');
    if (!/^\+?\d{9,15}$/.test(phone.replace(/[ ()-]/g, '')))
      return setError('Enter the mobile money phone number.');
    setError('');
    setVerifiedStatus('');
    try {
      const result = await checkout.mutateAsync({
        planId: selectedPlan.id,
        operator,
        phoneNumber: phone.replace(/[ ()-]/g, ''),
      });
      setPaymentId(result.paymentId);
      setPending(!result.providerUnavailable);
      if (result.providerUnavailable)
        setError(
          'Mobile money is unavailable. Your membership is pending, but no payment was requested. Try again later.',
        );
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : 'Payment could not be initiated. No membership was activated.',
      );
    }
  }

  async function checkStatus() {
    if (!paymentId) return;
    setError('');
    try {
      const sub = await verify.mutateAsync(paymentId);
      setConfirmed(sub.status === 'success');
      if (sub.status === 'success')
        setVerifiedStatus('Payment confirmed! Your membership is now active.');
      else if (sub.status === 'failed') {
        setPending(false);
        setPaymentId(null);
        setVerifiedStatus('Payment failed or was declined. Please try again.');
      } else setVerifiedStatus('Payment is still pending approval on your phone.');
    } catch (cause) {
      setVerifiedStatus(
        cause instanceof Error ? cause.message : 'Could not verify payment status.',
      );
    }
  }

  return (
    <Screen>
      <Button label="Back" variant="text" onPress={() => router.back()} style={styles.back} />
      <View style={styles.header}>
        <Heading>Join {plan.name}</Heading>
        <Body>Check the details before continuing.</Body>
      </View>
      <DemoBadge />
      <Card style={styles.summary}>
        <View style={styles.creator}>
          <Avatar name={creator.displayName} uri={creator.profilePicture} size={52} />
          <View>
            <Text style={styles.name}>{creator.displayName}</Text>
            <Text style={styles.muted}>Creator membership</Text>
          </View>
        </View>
        <View style={styles.divider} />
        <View style={styles.line}>
          <Text style={styles.label}>{plan.name}</Text>
          <Text style={styles.price}>
            {formatPlanPrice(plan.price ?? plan.priceXaf, plan.currency)}
          </Text>
        </View>
        <Text style={styles.muted}>
          {formatDuration(plan.durationDays)} · {plan.durationDays} days
        </Text>
      </Card>
      <Heading style={styles.subheading}>Mobile money</Heading>
      <View style={styles.methods} pointerEvents={pending ? 'none' : 'auto'}>
        {PAYMENT_OPERATORS.map((item) => (
          <Pressable
            key={item}
            accessibilityRole="radio"
            accessibilityState={{ selected: operator === item }}
            onPress={() => setOperator(item)}
            style={[styles.method, operator === item && styles.selected]}
          >
            <Text style={[styles.methodText, operator === item && styles.selectedText]}>
              {operatorLabels[item]}
            </Text>
          </Pressable>
        ))}
      </View>
      <TextField
        label="Mobile money number"
        placeholder="6XX XXX XXX"
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        editable={!pending}
        value={phone}
        onChangeText={setPhone}
      />
      {verifiedStatus ? (
        <View accessibilityRole="status" style={styles.notice}>
          <Text style={styles.note}>{verifiedStatus}</Text>
        </View>
      ) : pending ? (
        <View accessibilityRole="status" style={styles.notice}>
          <Text style={styles.note}>
            Your membership is pending payment verification. Approve the prompt on your phone, then
            verify status or check your memberships.
          </Text>
        </View>
      ) : error ? (
        <View accessibilityRole="alert" style={styles.notice}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : (
        <View style={styles.notice}>
          <Text style={styles.note}>
            Continuing creates a pending membership. It will not unlock content until the payment
            provider confirms payment.
          </Text>
        </View>
      )}
      {pending ? (
        <>
          {paymentId ? (
            <Button
              label="Verify payment status"
              loading={verify.isPending}
              onPress={() => void checkStatus()}
            />
          ) : null}
          <Button
            label="View my memberships"
            variant={paymentId ? 'secondary' : 'primary'}
            onPress={() => router.replace('/(tabs)/subscriptions')}
          />
        </>
      ) : (
        <Button
          label={`Continue · ${formatPlanPrice(plan.price ?? plan.priceXaf, plan.currency)}`}
          accessibilityHint="Start a mobile money payment"
          loading={checkout.isPending}
          onPress={confirm}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  header: { gap: 8 },
  summary: { gap: 13, backgroundColor: colors.secondary },
  creator: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { color: colors.text, fontWeight: '700', fontSize: 15 },
  muted: { color: colors.textMuted, fontSize: 13, marginTop: 3 },
  divider: { height: 1, backgroundColor: colors.border },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { color: colors.text, fontWeight: '600' },
  price: { color: colors.text, fontWeight: '800', fontSize: 16 },
  subheading: { fontSize: 18 },
  methods: { flexDirection: 'row', gap: 10 },
  method: {
    flex: 1,
    minHeight: 58,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.primary, backgroundColor: colors.secondary },
  methodText: { color: colors.textMuted, fontWeight: '600', fontSize: 12, textAlign: 'center' },
  selectedText: { color: colors.primary },
  notice: { padding: 14, borderRadius: 13, backgroundColor: '#FFF5E3' },
  note: { color: colors.warning, fontSize: 13, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 13, lineHeight: 19 },
});
