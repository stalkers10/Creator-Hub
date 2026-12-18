import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { useManagedPlans, usePlanMutation } from '@/features/subscription/subscription.service';
import { colors } from '@/theme/colors';

export default function EditPlanScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ planId?: string }>();
  const planId = typeof params.planId === 'string' ? params.planId : undefined;
  const plans = useManagedPlans();
  const save = usePlanMutation();
  const current = useMemo(
    () => plans.data?.find((plan) => plan.id === planId),
    [planId, plans.data],
  );
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState<'XAF' | 'USD'>('XAF');
  const [billingInterval, setBillingInterval] = useState<'monthly' | 'yearly'>('monthly');
  const [benefits, setBenefits] = useState('');
  const [error, setError] = useState('');
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (!planId || !current || initialized) return;
    setName(current.name);
    setDescription(current.description ?? '');
    setPrice(String(current.price ?? current.priceXaf));
    setCurrency(current.currency ?? 'XAF');
    setBillingInterval(current.billingInterval ?? 'monthly');
    setBenefits((current.benefits ?? []).join('\n'));
    setInitialized(true);
  }, [current, initialized, planId]);

  async function submit() {
    setError('');
    const numericPrice = Number(price);
    if (name.trim().length < 2) return setError('Plan name must be at least 2 characters.');
    if (!Number.isSafeInteger(numericPrice) || numericPrice <= 0)
      return setError(
        'Enter a valid positive whole-number price. USD prices are entered in cents.',
      );
    const featureList = benefits
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);
    if (featureList.some((item) => item.length > 120) || featureList.length > 12)
      return setError('Add up to 12 benefits, each 120 characters or fewer.');
    try {
      await save.mutateAsync({
        planId,
        draft: {
          name: name.trim(),
          description: description.trim() || null,
          price: numericPrice,
          currency,
          billingInterval,
          benefits: featureList,
        },
      });
      router.replace('/(subscriber)/profile/plans');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the plan.');
    }
  }

  if (planId && plans.isLoading)
    return (
      <Screen>
        <LoadingState label="Loading plan" />
      </Screen>
    );
  if (planId && (plans.isError || !current))
    return (
      <Screen>
        <ErrorState
          message={plans.error?.message ?? 'Plan not found.'}
          onRetry={() => void plans.refetch()}
        />
      </Screen>
    );

  return (
    <Screen>
      <View style={styles.heading}>
        <Text style={styles.title}>{planId ? 'Edit plan' : 'Create a plan'}</Text>
        <Text style={styles.subtitle}>Prices use whole XAF units or USD cents (499 = $4.99).</Text>
      </View>
      <TextField
        label="Plan name"
        value={name}
        onChangeText={setName}
        maxLength={80}
        placeholder="Monthly membership"
      />
      <TextField
        label="Description"
        value={description}
        onChangeText={setDescription}
        maxLength={1000}
        multiline
        placeholder="What members can expect"
        style={styles.multiline}
      />
      <TextField
        label={currency === 'USD' ? 'Price (USD cents)' : 'Price (XAF)'}
        value={price}
        onChangeText={setPrice}
        keyboardType="number-pad"
        placeholder={currency === 'USD' ? '499' : '2500'}
      />
      <Text style={styles.label}>Currency</Text>
      <View style={styles.options}>
        {(['XAF', 'USD'] as const).map((item) => (
          <Pressable
            key={item}
            onPress={() => setCurrency(item)}
            style={[styles.option, currency === item && styles.selected]}
          >
            <Text style={[styles.optionText, currency === item && styles.selectedText]}>
              {item}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Billing interval</Text>
      <View style={styles.options}>
        {(['monthly', 'yearly'] as const).map((item) => (
          <Pressable
            key={item}
            onPress={() => setBillingInterval(item)}
            style={[styles.option, billingInterval === item && styles.selected]}
          >
            <Text style={[styles.optionText, billingInterval === item && styles.selectedText]}>
              {item === 'monthly' ? 'Monthly' : 'Yearly'}
            </Text>
          </Pressable>
        ))}
      </View>
      <TextField
        label="Benefits (one per line)"
        value={benefits}
        onChangeText={setBenefits}
        multiline
        maxLength={1500}
        placeholder={'Members-only posts\nBehind-the-scenes updates'}
        style={styles.multiline}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button
        label={planId ? 'Save changes' : 'Create plan'}
        loading={save.isPending}
        onPress={() => void submit()}
      />
      <Button label="Cancel" variant="text" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 7 },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  multiline: { minHeight: 92, textAlignVertical: 'top', paddingTop: 12 },
  label: { color: colors.text, fontSize: 14, fontWeight: '600' },
  options: { flexDirection: 'row', gap: 10 },
  option: {
    minHeight: 46,
    minWidth: 90,
    paddingHorizontal: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selected: { backgroundColor: colors.secondary, borderColor: colors.primary },
  optionText: { color: colors.textMuted, fontWeight: '600' },
  selectedText: { color: colors.primary },
  error: { color: colors.danger, fontSize: 13 },
});
