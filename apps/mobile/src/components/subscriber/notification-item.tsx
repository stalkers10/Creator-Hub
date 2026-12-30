import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/subscriber/avatar';
import { relativeTime } from '@/features/subscriber/format';
import type { SubscriberNotification } from '@/features/subscriber/types';
import { colors } from '@/theme/colors';

export function NotificationItem({
  notification,
  onRead,
}: {
  notification: SubscriberNotification;
  onRead: (id: string) => void;
}) {
  const content = (
    <View style={[styles.row, !notification.isRead && styles.unread]}>
      {notification.creator ? (
        <Avatar
          name={notification.creator.displayName}
          uri={notification.creator.profilePicture}
          size={46}
        />
      ) : (
        <View style={styles.icon}>
          <Text style={styles.glyph}>✦</Text>
        </View>
      )}
      <View style={styles.body}>
        <Text style={styles.message}>
          <Text style={styles.name}>{notification.creator?.displayName ?? 'CreatorHub'} </Text>
          {notification.message}
        </Text>
        <Text style={styles.time}>{relativeTime(notification.createdAt)}</Text>
      </View>
      {!notification.isRead ? <View accessibilityLabel="Unread" style={styles.unreadDot} /> : null}
    </View>
  );

  if (
    notification.actorId ||
    notification.type === 'payment_result' ||
    notification.type.startsWith('subscription_')
  ) {
    const href = notification.actorId
      ? { pathname: '/(subscriber)/user/[id]' as const, params: { id: notification.actorId } }
      : notification.type === 'payment_result'
        ? '/(subscriber)/profile/payments'
        : '/(tabs)/subscriptions';
    return (
      <Link href={href} asChild>
        <Pressable accessibilityRole="link" onPress={() => onRead(notification.id)}>
          {content}
        </Pressable>
      </Link>
    );
  }
  if (notification.postId)
    return (
      <Link
        href={{ pathname: '/(subscriber)/content/[id]', params: { id: notification.postId } }}
        asChild
      >
        <Pressable accessibilityRole="link" onPress={() => onRead(notification.id)}>
          {content}
        </Pressable>
      </Link>
    );
  if (notification.creator)
    return (
      <Link
        href={{ pathname: '/(subscriber)/creator/[id]', params: { id: notification.creator.id } }}
        asChild
      >
        <Pressable accessibilityRole="link" onPress={() => onRead(notification.id)}>
          {content}
        </Pressable>
      </Link>
    );
  return (
    <Pressable accessibilityRole="button" onPress={() => onRead(notification.id)}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    backgroundColor: colors.surface,
    borderRadius: 16,
  },
  unread: { backgroundColor: '#F3EFFF' },
  icon: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 23,
    backgroundColor: colors.secondary,
  },
  glyph: { color: colors.primary, fontSize: 21 },
  body: { flex: 1, gap: 5 },
  message: { color: colors.text, fontSize: 13, lineHeight: 19 },
  name: { fontWeight: '700' },
  time: { color: colors.textMuted, fontSize: 11 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
});
