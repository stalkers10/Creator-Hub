import { useMutation, useQueryClient } from '@tanstack/react-query';
import { StyleSheet, Text, View } from 'react-native';

import { NotificationItem } from '@/components/subscriber/notification-item';
import { DemoBadge, EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Screen } from '@/components/ui/screen';
import {
  markNotificationRead,
  notificationKeys,
  useNotifications,
} from '@/features/notifications/notifications.service';
import type { NotificationsResponse } from '@/features/subscriber/types';
import { colors } from '@/theme/colors';

export default function NotificationsScreen() {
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

  return (
    <Screen>
      <View style={styles.heading}>
        <Text style={styles.title}>Notifications</Text>
        <Text style={styles.subtitle}>A little update from your community.</Text>
      </View>
      <DemoBadge />
      {notifications.isLoading ? (
        <LoadingState label="Loading notifications" />
      ) : notifications.isError ? (
        <ErrorState
          message={notifications.error.message}
          onRetry={() => void notifications.refetch()}
        />
      ) : notifications.data?.notifications.length ? (
        notifications.data.notifications.map((notification) => (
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
