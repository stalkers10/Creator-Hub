import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Avatar } from '@/components/subscriber/avatar';
import { ContentCard } from '@/components/subscriber/content-card';
import { DemoBadge, EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { useCreatorProfile } from '@/features/creators/creators.service';
import { formatDuration, formatPlanPrice } from '@/features/subscriber/format';
import { toggleFollow } from '@/features/social/social.service';
import { useAuthenticatedUser } from '@/features/auth/auth.service';
import { colors } from '@/theme/colors';

export default function CreatorProfileScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const query = useCreatorProfile(id);
  const auth = useAuthenticatedUser();
  const [followingOverride, setFollowing] = useState<boolean | undefined>();
  const [followerCountOverride, setFollowerCount] = useState<number | undefined>();
  const following = followingOverride ?? Boolean(query.data?.creator.isFollowing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function follow() {
    setBusy(true);
    setError('');
    try {
      const result = await toggleFollow(id, following, query.data?.creator.followerCount ?? 0);
      setFollowing(result.following);
      setFollowerCount(result.followerCount);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not update this follow.');
    } finally {
      setBusy(false);
    }
  }

  if (query.isLoading)
    return (
      <Screen>
        <LoadingState label="Loading creator" />
      </Screen>
    );
  if (query.isError || !query.data)
    return (
      <Screen>
        <ErrorState
          message={query.error?.message ?? 'Creator not found.'}
          onRetry={() => void query.refetch()}
        />
      </Screen>
    );
  const { creator, plans, posts } = query.data;

  return (
    <Screen>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
        style={styles.back}
      >
        <Text style={styles.backText}>‹ Back</Text>
      </Pressable>
      <DemoBadge />
      {creator.coverImage ? (
        <Image source={{ uri: creator.coverImage }} contentFit="cover" style={styles.cover} />
      ) : (
        <View style={styles.coverFallback} />
      )}
      <View style={styles.identity}>
        <Avatar name={creator.displayName} uri={creator.profilePicture} size={76} />
        <View style={styles.identityText}>
          <Text style={styles.name}>{creator.displayName}</Text>
          <Text style={styles.category}>
            {creator.username ? `@${creator.username} · ` : ''}
            {creator.category ?? 'Creator'} · {followerCountOverride ?? creator.followerCount ?? 0}{' '}
            followers
          </Text>
        </View>
      </View>
      {creator.bio ? <Text style={styles.bio}>{creator.bio}</Text> : null}
      {creator.publishedPostCount !== undefined ? (
        <Text style={styles.category}>{creator.publishedPostCount} published posts</Text>
      ) : null}
      {creator.username ? <Text style={styles.category}>@{creator.username}</Text> : null}
      {creator.socialLinks &&
        Object.entries(creator.socialLinks).map(([network, url]) => (
          <Text
            key={network}
            accessibilityRole="link"
            onPress={() => {
              void import('react-native').then(({ Linking }) => Linking.openURL(url));
            }}
            style={styles.social}
          >
            {network}: {url}
          </Text>
        ))}
      {auth.data?.role === 'subscriber' ? (
        <Button
          label={following ? 'Following' : 'Follow creator'}
          variant={following ? 'secondary' : 'primary'}
          loading={busy}
          onPress={follow}
        />
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {!auth.data ? (
        <Button
          label="Sign in to follow or subscribe"
          onPress={() => router.push('/(auth)/login')}
        />
      ) : null}
      <Text style={styles.section}>Membership</Text>
      {plans.length ? (
        plans.map((plan) => (
          <Card key={plan.id} style={styles.planCard}>
            <View style={styles.planCopy}>
              <Text style={styles.planName}>{plan.name}</Text>
              <Text style={styles.planDetail}>
                {formatPlanPrice(plan.price ?? plan.priceXaf, plan.currency)} ·{' '}
                {formatDuration(plan.durationDays)}
              </Text>
              {plan.description ? <Text style={styles.planDetail}>{plan.description}</Text> : null}
              {plan.benefits?.map((benefit) => (
                <Text key={benefit} style={styles.planDetail}>
                  • {benefit}
                </Text>
              ))}
            </View>
            {auth.data?.role === 'subscriber' ? (
              <Button
                label="Subscribe"
                onPress={() =>
                  router.push(
                    `/(subscriber)/checkout?creatorId=${encodeURIComponent(creator.id)}&planId=${encodeURIComponent(plan.id)}`,
                  )
                }
              />
            ) : null}
          </Card>
        ))
      ) : (
        <EmptyState
          title="No plans available"
          message="This creator has not published a membership plan yet."
        />
      )}
      <Text style={styles.section}>Latest work</Text>
      <View style={styles.posts}>
        {posts.length ? (
          posts.map((post) => <ContentCard key={post.id} post={post} />)
        ) : (
          <EmptyState title="No posts yet" message="New work will show up here." />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', paddingHorizontal: 4 },
  backText: { color: colors.primary, fontWeight: '700', fontSize: 15 },
  cover: { height: 165, width: '100%', borderRadius: 20, backgroundColor: colors.secondary },
  coverFallback: {
    height: 165,
    width: '100%',
    borderRadius: 20,
    backgroundColor: colors.secondary,
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  identityText: { flex: 1, gap: 4 },
  name: { color: colors.text, fontSize: 21, fontWeight: '700' },
  category: { color: colors.textMuted, fontSize: 13 },
  bio: { color: colors.text, fontSize: 14, lineHeight: 22 },
  social: { color: colors.primary, fontSize: 13 },
  section: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: 2 },
  planCard: { gap: 14 },
  planCopy: { gap: 5 },
  planName: { color: colors.text, fontWeight: '700', fontSize: 15 },
  planDetail: { color: colors.textMuted, fontSize: 13 },
  posts: { gap: 14 },
  error: { color: colors.danger, fontSize: 13 },
});
