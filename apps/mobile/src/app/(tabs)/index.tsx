import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/subscriber/avatar';
import { ContentCard } from '@/components/subscriber/content-card';
import { DemoBadge, EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { StoryAvatar } from '@/components/subscriber/story-avatar';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { useFeed } from '@/features/feed/feed.service';
import { useProfile } from '@/features/profile/profile.service';
import type { HomeFilter } from '@/features/subscriber/types';
import { colors } from '@/theme/colors';

export default function HomeScreen() {
  const [filter, setFilter] = useState<HomeFilter>('for-you');
  const user = useProfile();
  const feed = useFeed(filter);
  const stories = feed.data?.pages.flatMap((page) => page.stories) ?? [];
  const posts = feed.data?.pages.flatMap((page) => page.posts) ?? [];

  return (
    <Screen>
      <View style={styles.top}>
        <View style={styles.greeting}><Text style={styles.eyebrow}>CREATORHUB</Text><Text style={styles.title}>Good to see you{user.data?.name ? `, ${user.data.name.split(' ')[0]}` : ''}</Text></View>
        <Avatar name={user.data?.name ?? 'You'} size={44} />
      </View>
      <DemoBadge />
      <View style={styles.filterRow}>
        <Button label="For You" variant={filter === 'for-you' ? 'primary' : 'secondary'} onPress={() => setFilter('for-you')} style={styles.filterButton} />
        <Button label="Following" variant={filter === 'following' ? 'primary' : 'secondary'} onPress={() => setFilter('following')} style={styles.filterButton} />
      </View>
      {feed.isLoading ? <LoadingState label="Finding something for you" /> : feed.isError ? <ErrorState message={feed.error.message} onRetry={() => void feed.refetch()} /> : feed.data ? <>
        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Creator stories</Text><Text style={styles.sectionAside}>Today</Text></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stories}>
          {stories.map((story) => <StoryAvatar key={story.id} story={story} />)}
        </ScrollView>
        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>{filter === 'for-you' ? 'Made for you' : 'From your creators'}</Text></View>
        {posts.length ? posts.map((post) => <ContentCard key={post.id} post={post} />) : <EmptyState title="No posts yet" message="Follow a few creators and their latest work will show up here." />}
        {feed.hasNextPage ? <Button label="Load more posts" variant="secondary" loading={feed.isFetchingNextPage} onPress={() => void feed.fetchNextPage()} /> : null}
      </> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  greeting: { flex: 1, gap: 5 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  title: { color: colors.text, fontSize: 22, lineHeight: 29, fontWeight: '700' },
  filterRow: { flexDirection: 'row', gap: 10 },
  filterButton: { flex: 1 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  sectionAside: { color: colors.textMuted, fontSize: 12 },
  stories: { gap: 12, paddingVertical: 4 },
});
