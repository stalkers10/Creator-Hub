import { useState } from 'react';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Avatar } from '@/components/subscriber/avatar';
import { Body } from '@/components/ui/typography';
import { toggleFollow } from '@/features/social/social.service';
import type { CreatorSummary } from '@/features/subscriber/types';
import { colors } from '@/theme/colors';

export function CreatorCard({ creator }: { creator: CreatorSummary }) {
  const [following, setFollowing] = useState(Boolean(creator.isFollowing));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function follow() {
    setLoading(true); setError('');
    try { await toggleFollow(creator.id); setFollowing((value) => !value); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : 'Could not update this follow.'); }
    finally { setLoading(false); }
  }

  return (
    <View style={styles.card}>
      <Link href={{ pathname: '/(subscriber)/creator/[id]', params: { id: creator.id } }} asChild>
        <Pressable accessibilityRole="link" style={styles.profile}>
          <Avatar name={creator.displayName} uri={creator.profilePicture} size={54} />
          <View style={styles.info}><Text style={styles.name} numberOfLines={1}>{creator.displayName}</Text><Body>{creator.category ?? 'Creator'}{creator.followerCount ? ` · ${creator.followerCount.toLocaleString()} followers` : ''}</Body></View>
        </Pressable>
      </Link>
      <Pressable accessibilityRole="button" accessibilityLabel={following ? `Unfollow ${creator.displayName}` : `Follow ${creator.displayName}`} accessibilityState={{ disabled: loading }} disabled={loading} onPress={follow} style={[styles.follow, following && styles.following]}>
        <Text style={[styles.followText, following && styles.followingText]}>{loading ? '…' : following ? 'Following' : 'Follow'}</Text>
      </Pressable>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, gap: 10 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  info: { flex: 1, gap: 3 },
  name: { color: colors.text, fontWeight: '700', fontSize: 15 },
  follow: { minHeight: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  following: { backgroundColor: colors.secondary },
  followText: { color: colors.surface, fontWeight: '700' },
  followingText: { color: colors.primary },
  error: { color: colors.danger, fontSize: 12 },
});
