import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Segments } from '@/components/ui/segments';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Avatar } from '@/components/subscriber/avatar';
import { ContentCard } from '@/components/subscriber/content-card';
import { DemoBadge, EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { useCreatorProfile, useOlderCreatorPosts } from '@/features/creators/creators.service';
import { formatDuration, formatPlanPrice } from '@/features/subscriber/format';
import { toggleFollow } from '@/features/social/social.service';
import { useAuthenticatedUser } from '@/features/auth/auth.service';
import { colors } from '@/theme/colors';

export default function CreatorProfileScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const [filter, setFilter] = useState<'All' | 'Public' | 'Premium'>('All');
  const router = useRouter();
  const query = useCreatorProfile(id);
  const older = useOlderCreatorPosts(id, query.data?.postsNextCursor);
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

  const loadedPosts = [
    ...new Map(
      [...posts, ...(older.data?.pages.flatMap((page) => page.posts) ?? [])].map((p) => [p.id, p]),
    ).values(),
  ];
  const visiblePosts = loadedPosts.filter(
    (p) => filter === 'All' || p.isPremium === (filter === 'Premium'),
  );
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
      ) : null}
      <View style={styles.identity}>
        <Avatar name={creator.displayName} uri={creator.profilePicture} size={76} />
        <View style={styles.identityText}>
          <Text style={styles.name}>{creator.displayName}</Text>
          <Text style={styles.category}>
            {creator.username ? `@${creator.username} · ` : ''}
            {creator.category ?? 'Creator'}
          </Text>
        </View>
      </View>
      {creator.bio ? <Text style={styles.bio}>{creator.bio}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={{ flex: 1 }}>
          <Text style={styles.category}>Followers</Text>
          <Text style={styles.name}>{followerCountOverride ?? creator.followerCount ?? 0}</Text>
        </Card>
        <Card style={{ flex: 1 }}>
          <Text style={styles.category}>Published posts</Text>
          <Text style={styles.name}>{creator.publishedPostCount ?? posts.length}</Text>
        </Card>
      </View>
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
                label={`Join ${plan.name} · ${formatPlanPrice(plan.price ?? plan.priceXaf, plan.currency)}`}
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
      <Segments
        options={['All', 'Public', 'Premium'] as const}
        value={filter}
        onChange={setFilter}
      />
      <View style={styles.posts}>
        {visiblePosts.length ? (
          visiblePosts.map((post) => <ContentCard key={post.id} post={post} />)
        ) : (
          <EmptyState title="No posts yet" message="New work will show up here." />
        )}
      </View>
      {older.isError && (
        <Text accessibilityRole="alert" style={styles.error}>
          {older.error.message}
        </Text>
      )}
      {(older.data ? older.hasNextPage : query.data.postsNextCursor) && (
        <Button
          label="Load older posts"
          variant="secondary"
          loading={older.isFetching}
          onPress={() => void older.fetchNextPage()}
        />
      )}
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
