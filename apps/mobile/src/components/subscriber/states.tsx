import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme/colors';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';

export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={styles.state}>
      <ActivityIndicator color={colors.primary} size="large" />
      <Text style={styles.body}>{label}</Text>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View accessibilityRole="alert" style={styles.state}>
      <Text style={styles.errorTitle}>We couldn’t load this</Text>
      <Text style={styles.body}>{message}</Text>
      {onRetry ? (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.state}>
      <View style={styles.emptyMark}>
        <Text style={styles.spark}>✦</Text>
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.body}>{message}</Text>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} style={styles.retry}>
          <Text style={styles.retryText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function DemoBadge() {
  if (!subscriberDemoMode) return null;
  return (
    <View accessibilityLabel="Demo data, not from the API" style={styles.demo}>
      <Text style={styles.demoText}>DEMO DATA</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
    minHeight: 220,
  },
  body: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  errorTitle: { color: colors.danger, fontSize: 18, fontWeight: '700' },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  retryText: { color: colors.primary, fontWeight: '700' },
  emptyMark: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 25,
    backgroundColor: colors.secondary,
  },
  spark: { color: colors.primary, fontSize: 25 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  demo: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: '#FFF1D6',
  },
  demoText: { color: colors.warning, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
});
