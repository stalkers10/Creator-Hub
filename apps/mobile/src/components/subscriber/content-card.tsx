import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Avatar } from '@/components/subscriber/avatar';
import { relativeTime } from '@/features/subscriber/format';
import { toggleLike, toggleSave } from '@/features/social/social.service';
import type { SubscriberPost } from '@/features/subscriber/types';
import { colors } from '@/theme/colors';

export function ContentCard({ post }: { post: SubscriberPost }) {
  const [liked, setLiked] = useState(post.isLiked);
  const [saved, setSaved] = useState(post.isSaved);
  const [likes, setLikes] = useState(post.likeCount);
  const [error, setError] = useState('');
  const locked = post.isPremium && !post.viewerHasAccess;
  const imageUrl = locked ? post.previewImageUrl : post.media[0]?.url;

  async function like() {
    setError('');
    try { await toggleLike(post.id); setLiked((value) => !value); setLikes((value) => value + (liked ? -1 : 1)); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : 'Could not update your like.'); }
  }

  async function save() {
    setError('');
    try { await toggleSave(post.id); setSaved((value) => !value); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : 'Could not save this post.'); }
  }

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Link href={{ pathname: '/(subscriber)/creator/[id]', params: { id: post.creator.id } }} asChild>
          <Pressable accessibilityRole="link" style={styles.creator}>
            <Avatar name={post.creator.displayName} uri={post.creator.profilePicture} size={42} />
            <View><Text style={styles.creatorName}>{post.creator.displayName}</Text><Text style={styles.date}>{relativeTime(post.createdAt)}</Text></View>
          </Pressable>
        </Link>
        {post.isPremium ? <View style={styles.premium}><Text style={styles.premiumText}>✦ MEMBERS</Text></View> : null}
      </View>
      <Link href={{ pathname: '/(subscriber)/content/[id]', params: { id: post.id } }} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={`Open post by ${post.creator.displayName}`}>
          {imageUrl ? <View style={styles.mediaWrap}>
            {post.media[0]?.mediaType === 'video' ? <View style={styles.videoSurface}><Text style={styles.playText}>▶</Text><Text style={styles.videoLabel}>Video post</Text></View> : <Image source={{ uri: imageUrl }} contentFit="cover" style={styles.media} transition={150} />}
            {post.type === 'video' ? <View style={styles.play}><Text style={styles.playText}>▶</Text></View> : null}
            {locked ? <View style={styles.locked}><Text style={styles.lockText}>✦ Members only</Text></View> : null}
          </View> : null}
          {locked ? post.previewText ? <Text style={styles.preview}>{post.previewText}</Text> : null : <>
            {post.caption ? <Text style={styles.caption}>{post.caption}</Text> : null}
            {post.textContent ? <Text style={styles.caption}>{post.textContent}</Text> : null}
          </>}
        </Pressable>
      </Link>
      {locked ? <Link href={{ pathname: '/(subscriber)/creator/[id]', params: { id: post.creator.id } }} asChild><Pressable accessibilityRole="link"><Text style={styles.join}>Explore membership →</Text></Pressable></Link> : null}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={liked ? 'Unlike post' : 'Like post'} onPress={like} style={styles.action}><Text style={[styles.glyph, liked && styles.selected]}>{liked ? '♥' : '♡'}</Text><Text style={styles.count}>{likes}</Text></Pressable>
        <Link href={{ pathname: '/(subscriber)/content/[id]', params: { id: post.id } }} asChild><Pressable accessibilityRole="link" style={styles.action}><Text style={styles.glyph}>◯</Text><Text style={styles.count}>{post.commentCount}</Text></Pressable></Link>
        <Pressable accessibilityRole="button" accessibilityLabel={saved ? 'Remove from saved posts' : 'Save post'} onPress={save} style={styles.save}><Text style={[styles.glyph, saved && styles.selected]}>{saved ? '▣' : '▢'}</Text></Pressable>
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 20, padding: 14, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  creator: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  creatorName: { color: colors.text, fontSize: 14, fontWeight: '700' },
  date: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  premium: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.secondary },
  premiumText: { color: colors.primary, fontWeight: '800', fontSize: 9, letterSpacing: 0.4 },
  mediaWrap: { aspectRatio: 1.16, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  media: { width: '100%', height: '100%' },
  videoSurface: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.secondary, gap: 8 },
  videoLabel: { color: colors.primary, fontWeight: '600' },
  play: { position: 'absolute', width: 52, height: 52, borderRadius: 26, backgroundColor: '#20202C99', alignItems: 'center', justifyContent: 'center' },
  playText: { color: colors.surface, fontSize: 18, marginLeft: 3 },
  locked: { position: 'absolute', top: 12, left: 12, borderRadius: 10, backgroundColor: '#20202CD9', paddingHorizontal: 11, paddingVertical: 8 },
  lockText: { color: colors.surface, fontSize: 12, fontWeight: '700' },
  preview: { color: colors.textMuted, lineHeight: 20, fontSize: 14 },
  caption: { color: colors.text, lineHeight: 21, fontSize: 14 },
  join: { color: colors.primary, fontWeight: '700', paddingVertical: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 20, paddingTop: 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42, minWidth: 40 },
  save: { marginLeft: 'auto', minHeight: 42, minWidth: 42, alignItems: 'flex-end', justifyContent: 'center' },
  glyph: { color: colors.textMuted, fontSize: 23 },
  selected: { color: colors.primary },
  count: { color: colors.textMuted, fontSize: 13 },
  error: { color: colors.danger, fontSize: 12 },
});
