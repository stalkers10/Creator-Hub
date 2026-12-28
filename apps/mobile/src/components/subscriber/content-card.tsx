import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Avatar } from '@/components/subscriber/avatar';
import {
  getShareLink,
  reportTarget,
  toggleLike,
  toggleSave,
} from '@/features/social/social.service';
import { relativeTime } from '@/features/subscriber/format';
import type { SubscriberPost } from '@/features/subscriber/types';
import { colors } from '@/theme/colors';

export function ContentCard({ post, detail = false }: { post: SubscriberPost; detail?: boolean }) {
  const [liked, setLiked] = useState(post.isLiked);
  const [saved, setSaved] = useState(post.isSaved);
  const [likes, setLikes] = useState(post.likeCount);
  useEffect(() => {
    setLiked(post.isLiked);
    setSaved(post.isSaved);
    setLikes(post.likeCount);
  }, [post.isLiked, post.isSaved, post.likeCount]);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const locked = post.isPremium && !post.viewerHasAccess;
  const imageUrl = locked ? post.previewImageUrl : post.media[0]?.url;

  async function like() {
    setError('');
    setStatus('');
    try {
      const result = await toggleLike(post.id);
      if (result) {
        setLiked(result.liked);
        setLikes(result.likeCount);
      } else {
        setLiked((value) => !value);
        setLikes((value) => value + (liked ? -1 : 1));
      }
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not update your like.');
    }
  }

  async function save() {
    setError('');
    setStatus('');
    try {
      const result = await toggleSave(post.id);
      setSaved((value) => (result ? result.saved : !value));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not save this post.');
    }
  }

  async function sharePost() {
    setError('');
    setStatus('');
    try {
      const link = await getShareLink(post.id);
      await Share.share({
        message: `${post.creator.displayName} on CreatorHub: ${link.deepLink}`,
        url: link.deepLink,
      });
    } catch (cause) {
      if (cause instanceof ApiError) setError(cause.message);
    }
  }

  async function submitReport() {
    if (submittingReport) return;
    setError('');
    setStatus('');
    setSubmittingReport(true);
    try {
      await reportTarget({ targetType: 'post', targetId: post.id, reason });
      setReporting(false);
      setReason('');
      setStatus('Report submitted. Thank you for helping keep CreatorHub safe.');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not submit report.');
    } finally {
      setSubmittingReport(false);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Link
          href={{ pathname: '/(subscriber)/creator/[id]', params: { id: post.creator.id } }}
          asChild
        >
          <Pressable accessibilityRole="link" style={styles.creator}>
            <Avatar name={post.creator.displayName} uri={post.creator.profilePicture} size={42} />
            <View>
              <Text style={styles.creatorName}>{post.creator.displayName}</Text>
              <Text style={styles.date}>{relativeTime(post.createdAt)}</Text>
            </View>
          </Pressable>
        </Link>
        {post.isPremium ? (
          <View style={styles.premium}>
            <Text style={styles.premiumText}>✦ MEMBERS</Text>
          </View>
        ) : null}
      </View>
      <Link href={{ pathname: '/(subscriber)/content/[id]', params: { id: post.id } }} asChild>
        <Pressable
          accessibilityRole="link"
          disabled={detail}
          accessibilityLabel={`Open post by ${post.creator.displayName}`}
        >
          {imageUrl && !(detail && post.type === 'video') ? (
            <View style={styles.mediaWrap}>
              {post.media[0]?.mediaType === 'video' ? (
                <View style={styles.videoSurface}>
                  <Text style={styles.playText}>▶</Text>
                  <Text style={styles.videoLabel}>Video post</Text>
                </View>
              ) : (
                <Image
                  source={{ uri: imageUrl }}
                  contentFit="cover"
                  style={styles.media}
                  transition={150}
                />
              )}
              {post.type === 'video' ? (
                <View style={styles.play}>
                  <Text style={styles.playText}>▶</Text>
                </View>
              ) : null}
              {locked ? (
                <View style={styles.locked}>
                  <Text style={styles.lockText}>✦ Members only</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {locked ? (
            post.previewText ? (
              <Text style={styles.preview}>{post.previewText}</Text>
            ) : null
          ) : (
            <>
              {post.caption ? <Text style={styles.caption}>{post.caption}</Text> : null}
              {post.textContent ? <Text style={styles.caption}>{post.textContent}</Text> : null}
            </>
          )}
        </Pressable>
      </Link>
      {locked ? (
        <Link
          href={{ pathname: '/(subscriber)/creator/[id]', params: { id: post.creator.id } }}
          asChild
        >
          <Pressable accessibilityRole="link">
            <Text style={styles.join}>Explore membership →</Text>
          </Pressable>
        </Link>
      ) : null}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={liked ? 'Unlike post' : 'Like post'}
          onPress={like}
          style={styles.action}
        >
          <Text style={[styles.glyph, liked && styles.selected]}>{liked ? '♥' : '♡'}</Text>
          <Text style={styles.count}>{likes}</Text>
        </Pressable>
        <Link href={{ pathname: '/(subscriber)/content/[id]', params: { id: post.id } }} asChild>
          <Pressable accessibilityRole="link" style={styles.action}>
            <Text style={styles.glyph}>◯</Text>
            <Text style={styles.count}>{post.commentCount}</Text>
          </Pressable>
        </Link>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share post"
          onPress={sharePost}
          style={styles.action}
        >
          <Text style={styles.glyph}>↗</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Report post"
          onPress={() => {
            setReporting((v) => !v);
            setError('');
            setStatus('');
          }}
          style={styles.action}
        >
          <Text style={[styles.glyph, reporting && styles.selected]}>⚑</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Remove from saved posts' : 'Save post'}
          onPress={save}
          style={styles.save}
        >
          <Text style={[styles.glyph, saved && styles.selected]}>{saved ? '▣' : '▢'}</Text>
        </Pressable>
      </View>
      {reporting ? (
        <View style={styles.reportBox}>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Why are you reporting this post?"
            placeholderTextColor={colors.textMuted}
            style={styles.reportInput}
          />
          <View style={styles.reportActions}>
            <Pressable
              onPress={() => {
                setReporting(false);
                setReason('');
              }}
              style={styles.reportCancel}
            >
              <Text style={styles.reportCancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              disabled={submittingReport}
              onPress={() => void submitReport()}
              style={styles.reportSubmit}
            >
              <Text style={styles.reportSubmitText}>
                {submittingReport ? 'Sending…' : 'Submit report'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {status ? <Text style={styles.status}>{status}</Text> : null}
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
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
    gap: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  creator: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  creatorName: { color: colors.text, fontSize: 14, fontWeight: '700' },
  date: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  premium: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.secondary,
  },
  premiumText: { color: colors.primary, fontWeight: '800', fontSize: 9, letterSpacing: 0.4 },
  mediaWrap: {
    aspectRatio: 1.16,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  media: { width: '100%', height: '100%' },
  videoSurface: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.secondary,
    gap: 8,
  },
  videoLabel: { color: colors.primary, fontWeight: '600' },
  play: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#20202C99',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: { color: colors.surface, fontSize: 18, marginLeft: 3 },
  locked: {
    position: 'absolute',
    top: 12,
    left: 12,
    borderRadius: 10,
    backgroundColor: '#20202CD9',
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  lockText: { color: colors.surface, fontSize: 12, fontWeight: '700' },
  preview: { color: colors.textMuted, lineHeight: 20, fontSize: 14 },
  caption: { color: colors.text, lineHeight: 21, fontSize: 14 },
  join: { color: colors.primary, fontWeight: '700', paddingVertical: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42, minWidth: 36 },
  save: {
    marginLeft: 'auto',
    minHeight: 42,
    minWidth: 42,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  glyph: { color: colors.textMuted, fontSize: 21 },
  selected: { color: colors.primary },
  count: { color: colors.textMuted, fontSize: 13 },
  reportBox: {
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reportInput: {
    color: colors.text,
    fontSize: 13,
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  reportActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  reportCancel: { paddingHorizontal: 10, paddingVertical: 7 },
  reportCancelText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  reportSubmit: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  reportSubmitText: { color: colors.surface, fontSize: 12, fontWeight: '700' },
  status: { color: colors.success, fontSize: 12 },
  error: { color: colors.danger, fontSize: 12 },
});
