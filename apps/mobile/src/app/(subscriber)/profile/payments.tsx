import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { formatPlanPrice } from '@/features/subscriber/format';
import { usePaymentHistory, useVerifyPayment } from '@/features/subscription/subscription.service';
import { colors } from '@/theme/colors';

export default function PaymentHistoryScreen() {
  const router = useRouter();
  const payments = usePaymentHistory();
  const verify = useVerifyPayment();
  const [feedback, setFeedback] = useState('');

  async function verifyPending(paymentId: string) {
    setFeedback('');
    try {
      const sub = await verify.mutateAsync(paymentId);
      setFeedback(`Payment checked — membership status: ${sub.status}`);
    } catch (cause) {
      setFeedback(cause instanceof ApiError ? cause.message : 'Could not verify payment.');
    }
  }

  return (
    <Screen>
      <Button label="Back" variant="text" onPress={() => router.back()} style={styles.back} />
      <View style={styles.heading}>
        <Text style={styles.title}>Payment history</Text>
        <Text style={styles.subtitle}>Mobile money transactions and verification status.</Text>
      </View>
      {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}
      {payments.isLoading ? (
        <LoadingState label="Loading payment history" />
      ) : payments.isError ? (
        <ErrorState message={payments.error.message} onRetry={() => void payments.refetch()} />
      ) : payments.data?.length ? (
        payments.data.map((item) => (
          <Card key={item.id} style={styles.card}>
            <View style={styles.row}>
              <View style={styles.copy}>
                <Text style={styles.plan}>{item.planName}</Text>
                {item.creatorName ? <Text style={styles.muted}>{item.creatorName}</Text> : null}
              </View>
              <Text
                style={[
                  styles.status,
                  item.status === 'success'
                    ? styles.success
                    : item.status === 'failed'
                      ? styles.failed
                      : styles.pending,
                ]}
              >
                {item.status}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.amount}>{formatPlanPrice(item.amount, item.currency)}</Text>
              <Text style={styles.muted}>
                {item.operator.toUpperCase()} · {item.phoneNumber}
              </Text>
            </View>
            <Text style={styles.muted}>
              {new Date(item.createdAt).toLocaleString()}
              {item.isRenewal ? ' · Renewal' : ''}
            </Text>
            {item.providerReference ? (
              <Text style={styles.ref}>Ref: {item.providerReference}</Text>
            ) : null}
            {item.status === 'pending' ? (
              <Button
                label="Verify status"
                variant="secondary"
                loading={verify.isPending}
                onPress={() => void verifyPending(item.id)}
              />
            ) : null}
          </Card>
        ))
      ) : (
        <EmptyState
          title="No payments yet"
          message="Your subscription payments will appear here once initiated."
          actionLabel="Discover creators"
          onAction={() => router.replace('/(tabs)/explore')}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  heading: { gap: 6 },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 14 },
  feedback: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  card: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  copy: { flex: 1, gap: 2 },
  plan: { color: colors.text, fontSize: 15, fontWeight: '700' },
  amount: { color: colors.text, fontSize: 15, fontWeight: '800' },
  muted: { color: colors.textMuted, fontSize: 12 },
  ref: { color: colors.textMuted, fontSize: 11 },
  divider: { height: 1, backgroundColor: colors.border },
  status: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  success: { color: colors.success },
  failed: { color: colors.danger },
  pending: { color: colors.warning },
});
