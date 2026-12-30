import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { useAuthenticatedUser } from '@/features/auth/auth.service';
import { PostVideo } from '@/components/subscriber/post-video';
import { ContentCard } from '@/components/subscriber/content-card';
import { DemoBadge, EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import { addComment, reportTarget } from '@/features/social/social.service';
import { relativeTime } from '@/features/subscriber/format';
import type { CommentSummary } from '@/features/subscriber/types';
import { usePostDetail } from '@/features/feed/content.service';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import { colors } from '@/theme/colors';

export default function ContentDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const user = useAuthenticatedUser();
  const router = useRouter();
  const query = usePostDetail(id);
  const [comment, setComment] = useState('');
  const [comments, setComments] = useState<CommentSummary[]>([]);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function sendComment() {
    if (sending) return;
    if (!comment.trim()) return setError('Write a comment first.');
    setSending(true);
    setError('');
    try {
      await addComment(id, comment);
      if (subscriberDemoMode)
        setComments((items) => [
          {
            id: `demo-comment-${Date.now()}`,
            userName: 'Alex',
            message: comment.trim(),
            createdAt: new Date().toISOString(),
          },
          ...items,
        ]);
      setComment('');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not add your comment.');
    } finally {
      setSending(false);
    }
  }

  if (query.isLoading)
    return (
      <Screen>
        <LoadingState label="Loading post" />
      </Screen>
    );
  if (query.isError || !query.data)
    return (
      <Screen>
        <Button label="Home" onPress={() => router.replace('/(tabs)')} />
        <ErrorState
          message={query.error?.message ?? 'Post unavailable.'}
          onRetry={() => void query.refetch()}
        />
      </Screen>
    );
  const { post } = query.data;
  const locked = post.isPremium && !post.viewerHasAccess;
  const visibleComments = [...comments, ...query.data.comments];

  return (
    <Screen>
      <Button
        label="Back"
        variant="text"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
        style={styles.back}
      />
      <DemoBadge />
      <ContentCard post={post} detail />
      {!locked && post.media[0]?.mediaType === 'video' ? (
        <PostVideo url={post.media[0].url} />
      ) : null}
      {locked ? (
        <View style={styles.locked}>
          <Heading style={styles.lockTitle}>Members only</Heading>
          <Body>
            This creator’s full post is protected. The API must confirm your membership before
            returning its media.
          </Body>
          <Link
            href={{ pathname: '/(subscriber)/creator/[id]', params: { id: post.creator.id } }}
            asChild
          >
            <Button label="View membership options" />
          </Link>
        </View>
      ) : null}
      {!locked && (
        <>
          <Heading style={styles.commentsTitle}>Conversation · {post.commentCount}</Heading>
          {user.data ? (
            <View style={styles.commentForm}>
              <TextField
                label="Add a comment"
                placeholder="Share a kind thought…"
                value={comment}
                onChangeText={setComment}
                multiline
                style={styles.commentInput}
              />
              <Button label="Post" loading={sending} onPress={sendComment} />
            </View>
          ) : (
            <Button
              label="Sign in to comment"
              variant="secondary"
              onPress={() => router.push('/(auth)/login')}
            />
          )}
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
          {visibleComments.length ? (
            visibleComments.map((item) => (
              <View key={item.id} style={styles.comment}>
                <View style={styles.commentHead}>
                  <Text style={styles.userName}>{item.userName}</Text>
                  <View style={styles.commentMeta}>
                    <Text style={styles.date}>{relativeTime(item.createdAt)}</Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        void reportTarget({
                          targetType: 'comment',
                          targetId: item.id,
                          reason: 'Inappropriate comment',
                        })
                          .then(() =>
                            Alert.alert(
                              'Reported',
                              'This comment has been reported for moderation.',
                            ),
                          )
                          .catch((cause) =>
                            Alert.alert(
                              'Report failed',
                              cause instanceof Error ? cause.message : 'Could not report comment.',
                            ),
                          );
                      }}
                    >
                      <Text style={styles.reportLink}>Report</Text>
                    </Pressable>
                  </View>
                </View>
                <Text style={styles.message}>{item.message}</Text>
              </View>
            ))
          ) : (
            <EmptyState title="Start the conversation" message="Be the first to leave a comment." />
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  locked: { gap: 12, padding: 18, backgroundColor: colors.secondary, borderRadius: 18 },
  lockTitle: { fontSize: 21 },
  creator: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  creatorCopy: { flex: 1, gap: 3 },
  creatorName: { color: colors.text, fontSize: 14, fontWeight: '700' },
  date: { color: colors.textMuted, fontSize: 11 },
  commentsTitle: { fontSize: 20 },
  commentForm: { gap: 10 },
  commentInput: { minHeight: 88, textAlignVertical: 'top', paddingTop: 14 },
  comment: { gap: 7, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  commentHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  commentMeta: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reportLink: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  userName: { color: colors.text, fontWeight: '700', fontSize: 13 },
  message: { color: colors.text, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger },
});
