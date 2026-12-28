import { Link, useRouter } from 'expo-router';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { ErrorState, EmptyState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Body, Heading } from '@/components/ui/typography';
import { useDeletePostMutation, useMyPosts } from '@/features/posts/posts.service';
import { relativeTime } from '@/features/subscriber/format';
import { colors } from '@/theme/colors';

export default function ManagePostsScreen() {
  const router = useRouter();
  const back = (
    <Button
      label="Back"
      variant="text"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))}
    />
  );
  const posts = useMyPosts();
  const remove = useDeletePostMutation();
  const items = posts.data?.pages.flatMap((page) => page.posts) ?? [];
  function confirmDelete(id: string) {
    Alert.alert('Delete post?', 'This will permanently remove the post and its media reference.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(id) },
    ]);
  }
  if (posts.isLoading)
    return (
      <Screen>
        {back}
        <LoadingState label="Loading your posts" />
      </Screen>
    );
  if (posts.isError)
    return (
      <Screen>
        {back}
        <ErrorState message={posts.error.message} onRetry={() => void posts.refetch()} />
      </Screen>
    );
  return (
    <Screen>
      {back}
      <View style={styles.heading}>
        <Heading>My posts</Heading>
        <Body>Manage the content published to your creator page.</Body>
      </View>
      <Button label="Create a post" onPress={() => router.push('/(tabs)/create')} />
      {items.length ? (
        items.map((post) => (
          <Card key={post.id} style={styles.post}>
            <View style={styles.meta}>
              <Text style={styles.kind}>
                {post.type.toUpperCase()}
                {post.isPremium ? ' · MEMBERS' : ' · FREE'}
              </Text>
              <Text style={styles.status}>{post.moderationStatus}</Text>
            </View>
            <Text style={styles.title} numberOfLines={3}>
              {post.caption || post.textContent || 'Untitled post'}
            </Text>
            <Text style={styles.date}>
              Published {new Date(post.createdAt).toLocaleString()} · {relativeTime(post.createdAt)}
            </Text>
            <View style={styles.actions}>
              <Link
                href={{ pathname: '/(subscriber)/content/edit/[id]', params: { id: post.id } }}
                asChild
              >
                <Button label="Edit" variant="secondary" style={styles.action} />
              </Link>
              <Button
                label="Delete"
                variant="text"
                disabled={remove.isPending}
                onPress={() => confirmDelete(post.id)}
                style={styles.action}
              />
            </View>
          </Card>
        ))
      ) : (
        <EmptyState
          title="No posts yet"
          message="Your published posts will appear here."
          actionLabel="Create your first post"
          onAction={() => router.push('/(tabs)/create')}
        />
      )}
      {remove.isError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {remove.error instanceof Error ? remove.error.message : 'Could not delete this post.'}
        </Text>
      ) : null}
      {posts.hasNextPage ? (
        <Button
          label="Load more"
          variant="secondary"
          loading={posts.isFetchingNextPage}
          onPress={() => void posts.fetchNextPage()}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 7 },
  post: { gap: 10 },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kind: { color: colors.primary, fontWeight: '800', fontSize: 11 },
  status: { color: colors.textMuted, textTransform: 'capitalize', fontSize: 12 },
  title: { color: colors.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
  date: { color: colors.textMuted, fontSize: 12 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
  error: { color: colors.danger },
});
