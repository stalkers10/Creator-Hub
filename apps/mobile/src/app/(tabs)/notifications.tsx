import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Segments } from '@/components/ui/segments';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { NotificationItem } from '@/components/subscriber/notification-item';
import { DemoBadge, EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Screen } from '@/components/ui/screen';
import {
  markNotificationRead,
  markAllRead,
  notificationKeys,
  useNotifications,
} from '@/features/notifications/notifications.service';
import type { NotificationsResponse } from '@/features/subscriber/types';
import { colors } from '@/theme/colors';

export default function NotificationsScreen() {
  const [filter, setFilter] = useState<'All' | 'Community' | 'Billing'>('All');
  const queryClient = useQueryClient();
  const notifications = useNotifications();
  const markRead = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: (_data, id) =>
      queryClient.setQueryData<NotificationsResponse>(
        notificationKeys.all,
        (previous) =>
          previous && {
            notifications: previous.notifications.map((notification) =>
              notification.id === id ? { ...notification, isRead: true } : notification,
            ),
          },
      ),
  });

  const markAll = useMutation({
    mutationFn: markAllRead,
    onSuccess: () =>
      queryClient.setQueryData<NotificationsResponse>(
        notificationKeys.all,
        (previous) =>
          previous && {
            notifications: previous.notifications.map((n) => ({ ...n, isRead: true })),
          },
      ),
  });
  const rows = notifications.data?.notifications.filter((n) => {
    const billing = ['payment_result', 'subscription_reminder', 'subscription_expired'].includes(
      n.type,
    );
    return filter === 'All' || (filter === 'Billing' ? billing : !billing);
  });
  return (
    <Screen>
      <View style={styles.heading}>
        <Text style={styles.title}>Stay in the loop</Text>
      </View>
      <DemoBadge />
      {notifications.data?.notifications.some((n) => !n.isRead) && (
        <Button
          label="Mark all read"
          variant="text"
          loading={markAll.isPending}
          onPress={() => markAll.mutate()}
        />
      )}
      {markAll.isError && (
        <Text accessibilityRole="alert" style={styles.error}>
          {markAll.error.message}
        </Text>
      )}
      <Segments
        options={['All', 'Community', 'Billing'] as const}
        value={filter}
        onChange={setFilter}
      />
      {notifications.isLoading ? (
        <LoadingState label="Loading notifications" />
      ) : notifications.isError ? (
        <ErrorState
          message={notifications.error.message}
          onRetry={() => void notifications.refetch()}
        />
      ) : rows?.length ? (
        rows.map((notification) => (
          <NotificationItem
            key={notification.id}
            notification={notification}
            onRead={(id) => {
              if (!notification.isRead) markRead.mutate(id);
            }}
          />
        ))
      ) : (
        <EmptyState
          title="You’re all caught up"
          message="When creators share something with you, you’ll see it here."
        />
      )}
      {markRead.isError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {markRead.error.message}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 7 },
  title: { color: colors.text, fontSize: 27, lineHeight: 33, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  error: { color: colors.danger, fontSize: 13 },
});
