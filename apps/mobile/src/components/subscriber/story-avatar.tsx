import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/subscriber/avatar';
import type { StorySummary } from '@/features/subscriber/types';
import { colors } from '@/theme/colors';

export function StoryAvatar({ story }: { story: StorySummary }) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View ${story.creator.displayName}'s story`}
      onPress={() =>
        router.push({
          pathname: '/(subscriber)/story/[creatorId]',
          params: { creatorId: story.creator.id },
        })
      }
      style={styles.item}
    >
      <View style={[styles.ring, story.viewed && styles.viewed]}>
        {story.thumbnailUrl ? (
          <Image source={{ uri: story.thumbnailUrl }} contentFit="cover" style={styles.image} />
        ) : (
          <Avatar name={story.creator.displayName} uri={story.creator.profilePicture} size={60} />
        )}
        {!story.viewed ? (
          <View style={styles.dot}>
            <Text style={styles.plus}>+</Text>
          </View>
        ) : null}
      </View>
      <Text numberOfLines={1} style={styles.name}>
        {story.creator.displayName.split(' ')[0]}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: { width: 72, alignItems: 'center', gap: 5 },
  ring: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2.5,
    borderColor: colors.primary,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewed: { borderColor: colors.border },
  image: { width: 58, height: 58, borderRadius: 29 },
  dot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plus: { color: colors.surface, fontWeight: '700', fontSize: 15, lineHeight: 18 },
  name: { color: colors.textMuted, fontSize: 11, maxWidth: 68 },
});
