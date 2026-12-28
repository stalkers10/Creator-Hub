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
import { useProfile } from '@/features/profile/profile.service';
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
  const router = useRouter();
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  const auth = useAuthenticationState();
  const [filter, setFilter] = useState<HomeFilter>('for-you');
  const user = useProfile(auth.status === 'authenticated');
  const feed = useFeed(filter);
  const quotaQuery = useTodayQuota();
  const updateQuota = useQuotaUpdater();

  const stories = feed.data?.pages.flatMap((page) => page.stories) ?? [];
  const posts = feed.data?.pages.flatMap((page) => page.posts) ?? [];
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
        renderItem={({ item }) => <ContentCard post={item} />}
        onRefresh={() => {
          void refreshFeed();
          void refreshQuota();
        }}
        refreshing={feed.isRefetching}
        ListHeaderComponent={
          <View style={{ gap: 22 }}>
            <View style={styles.top}>
              <View style={styles.greeting}>
                <Text style={styles.eyebrow}>CREATORHUB</Text>
                <Text style={styles.title}>
                  Good to see you{user.data?.name ? `, ${user.data.name.split(' ')[0]}` : ''}
                </Text>
              </View>
              <Avatar
                name={user.data?.name ?? 'Visitor'}
                uri={user.data?.profilePicture}
                size={44}
              />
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
              <Button
                label="For You"
                variant={filter === 'for-you' ? 'primary' : 'secondary'}
                onPress={() => setFilter('for-you')}
                style={styles.filterButton}
              />
              <Button
                label="Following"
                variant={filter === 'following' ? 'primary' : 'secondary'}
                onPress={() => setFilter('following')}
                style={styles.filterButton}
              />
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
                  <EmptyState title="No posts yet" message="Discover creators to see more posts." />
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
  filterRow: { flexDirection: 'row', gap: 10 },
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
