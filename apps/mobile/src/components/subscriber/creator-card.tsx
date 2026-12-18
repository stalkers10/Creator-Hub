import { useEffect, useState } from 'react';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Avatar } from '@/components/subscriber/avatar';
import { Body } from '@/components/ui/typography';
import { toggleFollow } from '@/features/social/social.service';
import { useAuthenticatedUser } from '@/features/auth/auth.service';
import type { CreatorSummary } from '@/features/subscriber/types';
import { colors } from '@/theme/colors';

export function CreatorCard({ creator }: { creator: CreatorSummary }) {
  const [following, setFollowing] = useState(Boolean(creator.isFollowing));
  const [followerCount, setFollowerCount] = useState(creator.followerCount ?? 0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const auth = useAuthenticatedUser();
  useEffect(() => {
    setFollowing(Boolean(creator.isFollowing));
    setFollowerCount(creator.followerCount ?? 0);
  }, [creator.isFollowing, creator.followerCount]);

  async function follow() {
    setLoading(true);
    setError('');
    try {
      const result = await toggleFollow(creator.id, following, followerCount);
      setFollowing(result.following);
      setFollowerCount(result.followerCount);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not update this follow.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.card}>
      <Link href={{ pathname: '/(subscriber)/creator/[id]', params: { id: creator.id } }} asChild>
        <Pressable accessibilityRole="link" style={styles.profile}>
          <Avatar name={creator.displayName} uri={creator.profilePicture} size={54} />
          <View style={styles.info}>
            <Text style={styles.name} numberOfLines={1}>
              {creator.displayName}
            </Text>
            {creator.username ? <Text style={styles.username}>@{creator.username}</Text> : null}
            <Body>
              {creator.category ?? 'Creator'} · {followerCount.toLocaleString()} followers
            </Body>
            {creator.bio ? (
              <Text numberOfLines={2} style={styles.bio}>
                {creator.bio}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </Link>
      {auth.data?.role === 'subscriber' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            following ? `Unfollow ${creator.displayName}` : `Follow ${creator.displayName}`
          }
          accessibilityState={{ disabled: loading, busy: loading }}
          disabled={loading}
          onPress={follow}
          style={[styles.follow, following && styles.following]}
        >
          <Text style={[styles.followText, following && styles.followingText]}>
            {loading ? '…' : following ? 'Following' : 'Follow'}
          </Text>
        </Pressable>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 14,
    gap: 10,
  },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  info: { flex: 1, gap: 3 },
  name: { color: colors.text, fontWeight: '700', fontSize: 15 },
  username: { color: colors.primary, fontSize: 12, fontWeight: '600' },
  bio: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  follow: {
    minHeight: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  following: { backgroundColor: colors.secondary },
  followText: { color: colors.surface, fontWeight: '700' },
  followingText: { color: colors.primary },
  error: { color: colors.danger, fontSize: 12 },
});
