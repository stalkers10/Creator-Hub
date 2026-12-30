import { StudioDashboard } from '@/features/creators/studio-dashboard';
import { useRouter, useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Avatar } from '@/components/subscriber/avatar';
import { ContentCard } from '@/components/subscriber/content-card';
import { DemoBadge, EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { StoryAvatar } from '@/components/subscriber/story-avatar';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { useAuthenticationState } from '@/features/auth/auth.service';
import { useFeed } from '@/features/feed/feed.service';
import { useMemberships } from '@/features/subscription/subscription.service';
import type { HomeFilter } from '@/features/subscriber/types';
import {
  formatRemainingTime,
  registerDevice,
  sendUsageHeartbeat,
  useQuotaUpdater,
  useTodayQuota,
} from '@/features/usage/usage.service';
import { colors } from '@/theme/colors';

const HEARTBEAT_INTERVAL_SECONDS = 15;

export default function HomeScreen() {
  const auth = useAuthenticationState();
  return auth.user?.role === 'creator' ? <StudioDashboard root /> : <FeedScreen />;
}
function FeedScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  const auth = useAuthenticationState();
  const [filter, setFilter] = useState<HomeFilter>('for-you');
  const memberships = useMemberships(auth.user?.role === 'subscriber');
  const feed = useFeed(filter);
  const quotaQuery = useTodayQuota();
  const updateQuota = useQuotaUpdater();

  const stories = feed.data?.pages.flatMap((page) => page.stories) ?? [];
  const posts = feed.data?.pages.flatMap((page) => page.posts) ?? [];
  const circle = [...new Map(posts.map(({ creator }) => [creator.id, creator])).values()].slice(
    0,
    8,
  );
  const memberCreators = new Set(
    memberships.data?.subscriptions.filter((m) => m.status === 'active').map((m) => m.creator.id),
  );
  const memberPosts = posts
    .filter((p) => memberCreators.has(p.creator.id) && p.viewerHasAccess)
    .slice(0, 2);
  const latestFeedQuota = feed.data?.pages.at(-1)?.quota;
  const quota = quotaQuery.data ?? latestFeedQuota;

  const quotaBlocked =
    (feed.error instanceof ApiError && feed.error.code === 'QUOTA_EXHAUSTED') ||
    (quota != null && !quota.unlimited && quota.remainingSeconds === 0);

  useEffect(() => {
    void registerDevice().catch(() => undefined);
  }, []);

  const refreshQuota = quotaQuery.refetch;
  const refreshFeed = feed.refetch;
  const [syncError, setSyncError] = useState(false);
  useEffect(() => {
    if (!focused || !active) return;
    setSyncError(false);
    let stopped = false;
    let busy = false;
    async function sync() {
      if (busy || stopped) return;
      busy = true;
      try {
        const next = await sendUsageHeartbeat(HEARTBEAT_INTERVAL_SECONDS);
        if (stopped) return;
        setSyncError(false);
        updateQuota(next);
        if (next.remainingSeconds === 0) router.push('/paywall');
      } catch {
        if (!stopped) setSyncError(true);
      } finally {
        busy = false;
      }
    }
    if (quotaBlocked || quota?.unlimited || feed.isError) {
      const check = async () => {
        const result = await refreshQuota();
        if (!stopped && result.data && result.data.remainingSeconds !== 0 && quotaBlocked)
          void refreshFeed();
      };
      void check();
      const interval = setInterval(check, 30000);
      return () => {
        stopped = true;
        clearInterval(interval);
      };
    }
    // Reopen the server session after returning from another screen or background.
    void refreshFeed();
    void refreshQuota();
    const timer = setInterval(sync, HEARTBEAT_INTERVAL_SECONDS * 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [
    focused,
    active,
    quotaBlocked,
    feed.isError,
    quota?.unlimited,
    refreshQuota,
    refreshFeed,
    router,
    updateQuota,
  ]);
  const quotaBannerWarning = Boolean(quota && !quota.unlimited && quota.warning);

  return (
    <Screen scroll={false}>
      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: 22 }}
        data={quotaBlocked || feed.isError || syncError ? [] : posts}
        keyExtractor={(p) => p.id}
        renderItem={({ item, index }) => (
          <View style={{ gap: 16 }}>
            <ContentCard post={item} />
            {index === 0 && memberPosts.length > 0 && (
              <View style={styles.members}>
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>From your memberships</Text>
                  <Pressable
                    accessibilityRole="link"
                    style={styles.search}
                    onPress={() => router.navigate('/(tabs)/subscriptions')}
                  >
                    <Text style={styles.link}>View all</Text>
                  </Pressable>
                </View>
                {memberPosts.map((p) => (
                  <Pressable
                    key={p.id}
                    accessibilityRole="link"
                    style={styles.memberRow}
                    onPress={() =>
                      router.push({ pathname: '/(subscriber)/content/[id]', params: { id: p.id } })
                    }
                  >
                    <Avatar name={p.creator.displayName} uri={p.creator.profilePicture} size={44} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={styles.sectionTitle}>
                        {p.caption || p.type}
                      </Text>
                      <Text>{p.creator.displayName}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}
        onRefresh={() => {
          void refreshFeed();
          void refreshQuota();
        }}
        refreshing={feed.isRefetching}
        ListHeaderComponent={
          <View style={{ gap: 22 }}>
            <View style={styles.top}>
              <Text style={styles.title}>CreatorHub</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Search creators"
                style={styles.search}
                onPress={() => router.navigate('/(tabs)/explore')}
              >
                <Text style={styles.sectionTitle}>Search</Text>
              </Pressable>
            </View>
            <DemoBadge />

            {quota && !quota.unlimited ? (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: '/paywall',
                    params: quota.resetsAt ? { resetsAt: quota.resetsAt } : {},
                  })
                }
                style={[styles.quotaBar, quotaBannerWarning && styles.quotaBarWarning]}
              >
                <Text style={[styles.quotaText, quotaBannerWarning && styles.quotaTextWarning]}>
                  {quotaBannerWarning
                    ? `Low free time: ${formatRemainingTime(quota.remainingSeconds)} left today`
                    : `${formatRemainingTime(quota.remainingSeconds)} free viewing left today`}
                </Text>
                <Text style={[styles.quotaAction, quotaBannerWarning && styles.quotaTextWarning]}>
                  Go unlimited →
                </Text>
              </Pressable>
            ) : null}

            <View style={styles.filterRow}>
              {(['for-you', 'following'] as const).map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: filter === value }}
                  style={[styles.segment, filter === value && styles.selected]}
                  onPress={() => setFilter(value)}
                >
                  <Text
                    style={{
                      color: filter === value ? colors.primary : colors.textMuted,
                      fontWeight: '600',
                    }}
                  >
                    {value === 'for-you' ? 'For you' : 'Following'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {syncError ? (
              <ErrorState
                message="Could not sync viewing time. Check your connection."
                onRetry={() => {
                  setSyncError(false);
                  void refreshFeed();
                }}
              />
            ) : quotaBlocked ? (
              <EmptyState
                title="Free daily viewing time used up"
                message="Subscribe to any creator plan for unlimited access, or wait until your daily quota resets."
                actionLabel="View plans"
                onAction={() =>
                  router.push({
                    pathname: '/paywall',
                    params: quota?.resetsAt ? { resetsAt: quota.resetsAt } : {},
                  })
                }
              />
            ) : feed.isLoading ? (
              <LoadingState label="Finding something for you" />
            ) : feed.isError ? (
              <ErrorState message={feed.error.message} onRetry={() => void feed.refetch()} />
            ) : feed.data ? (
              <>
                {circle.length > 0 && (
                  <>
                    <View style={styles.sectionHead}>
                      <Text style={styles.sectionTitle}>Your creative circle</Text>
                      <Pressable
                        accessibilityRole="link"
                        style={styles.search}
                        onPress={() => router.navigate('/(tabs)/explore')}
                      >
                        <Text style={styles.link}>See all</Text>
                      </Pressable>
                    </View>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.stories}
                    >
                      {circle.map((c) => (
                        <Pressable
                          key={c.id}
                          style={styles.person}
                          accessibilityRole="link"
                          onPress={() =>
                            router.push({
                              pathname: '/(subscriber)/creator/[id]',
                              params: { id: c.id },
                            })
                          }
                        >
                          <Avatar name={c.displayName} uri={c.profilePicture} size={64} />
                          <Text numberOfLines={1} style={styles.personName}>
                            {c.displayName}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </>
                )}
                {stories.length ? (
                  <>
                    <View style={styles.sectionHead}>
                      <Text style={styles.sectionTitle}>Creator stories</Text>
                      <Text style={styles.sectionAside}>Today</Text>
                    </View>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.stories}
                    >
                      {stories.map((story) => (
                        <StoryAvatar key={story.id} story={story} />
                      ))}
                    </ScrollView>
                  </>
                ) : null}
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>
                    {filter === 'for-you' ? 'Made for you' : 'From your creators'}
                  </Text>
                </View>
                {!posts.length ? (
                  <EmptyState
                    title={filter === 'following' ? 'No followed posts yet' : 'No posts yet'}
                    message="Discover creators to see more posts."
                    actionLabel="Discover creators"
                    onAction={() => router.navigate('/(tabs)/explore')}
                  />
                ) : null}
              </>
            ) : null}
          </View>
        }
        ListFooterComponent={
          !quotaBlocked && !syncError && feed.hasNextPage ? (
            <Button
              label="Load more posts"
              variant="secondary"
              loading={feed.isFetchingNextPage}
              onPress={() => void feed.fetchNextPage()}
            />
          ) : undefined
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  greeting: { flex: 1, gap: 5 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  title: { color: colors.text, fontSize: 22, lineHeight: 29, fontWeight: '700' },
  quotaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.secondary,
  },
  quotaBarWarning: { backgroundColor: '#FFF5E3' },
  quotaText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  quotaTextWarning: { color: colors.warning },
  quotaAction: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  filterRow: { flexDirection: 'row', backgroundColor: '#F3F2F6', padding: 4, borderRadius: 12 },
  segment: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  selected: { backgroundColor: colors.surface },
  search: { minHeight: 44, justifyContent: 'center' },
  link: { color: colors.primary, fontWeight: '600' },
  person: { width: 92, alignItems: 'center', gap: 8 },
  personName: { fontSize: 12, color: colors.text },
  members: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  filterButton: { flex: 1 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  sectionAside: { color: colors.textMuted, fontSize: 12 },
  stories: { gap: 12, paddingVertical: 4 },
});
