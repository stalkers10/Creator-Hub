import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/subscriber/avatar';
import { DemoBadge, ErrorState, LoadingState } from '@/components/subscriber/states';
import { useStories } from '@/features/stories/stories.service';
import { colors } from '@/theme/colors';

export default function StoryViewerScreen() {
  const { creatorId = '' } = useLocalSearchParams<{ creatorId: string }>();
  const router = useRouter();
  const query = useStories();
  const [selectedIndex, setSelectedIndex] = useState<number | undefined>();
  if (query.isLoading)
    return (
      <View style={styles.center}>
        <LoadingState label="Opening story" />
      </View>
    );
  if (query.isError)
    return (
      <View style={styles.center}>
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
        <Pressable onPress={() => router.back()}>
          <Text style={styles.link}>Close</Text>
        </Pressable>
      </View>
    );
  const initialIndex = Math.max(
    0,
    query.data?.findIndex((item) => item.creator.id === creatorId) ?? 0,
  );
  const index = selectedIndex ?? initialIndex;
  const story = query.data?.[index];
  if (!story)
    return (
      <View style={styles.center}>
        <Text style={styles.body}>No stories are available right now.</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.link}>Close</Text>
        </Pressable>
      </View>
    );

  return (
    <View style={styles.screen}>
      {story.imageUrl ? (
        <Image
          source={{ uri: story.imageUrl }}
          contentFit="cover"
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.backdrop]} />
      )}
      <View style={styles.scrim} />
      <View style={styles.progress}>
        {query.data?.map((item, position) => (
          <View key={item.id} style={styles.track}>
            <View style={[styles.bar, position <= index && styles.barOn]} />
          </View>
        ))}
      </View>
      <View style={styles.top}>
        <View style={styles.creator}>
          <Avatar name={story.creator.displayName} uri={story.creator.profilePicture} size={40} />
          <View>
            <Text style={styles.creatorName}>{story.creator.displayName}</Text>
            <Text style={styles.time}>Today</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close story"
          onPress={() => router.back()}
          style={styles.close}
        >
          <Text style={styles.closeText}>×</Text>
        </Pressable>
      </View>
      <View style={styles.storyCaption}>
        <DemoBadge />
        <Text style={styles.caption}>{story.caption}</Text>
      </View>
      <View style={styles.nav}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous story"
          onPress={() => setSelectedIndex((value) => Math.max(0, (value ?? initialIndex) - 1))}
          style={styles.navZone}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next story"
          onPress={() =>
            index < (query.data?.length ?? 1) - 1
              ? setSelectedIndex((value) =>
                  Math.min((query.data?.length ?? 1) - 1, (value ?? initialIndex) + 1),
                )
              : router.back()
          }
          style={styles.navZone}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#191821', justifyContent: 'space-between' },
  backdrop: { backgroundColor: colors.primary },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: '#13121A44' },
  progress: { flexDirection: 'row', gap: 5, paddingHorizontal: 14, paddingTop: 58, zIndex: 1 },
  track: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#FFFFFF66', overflow: 'hidden' },
  bar: { width: '0%', height: 3, backgroundColor: colors.surface },
  barOn: { width: '100%' },
  top: {
    position: 'absolute',
    top: 70,
    left: 16,
    right: 16,
    zIndex: 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  creator: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  creatorName: { color: colors.surface, fontWeight: '700' },
  time: { color: '#FFFFFFBB', fontSize: 11, marginTop: 3 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: colors.surface, fontSize: 32, fontWeight: '300' },
  storyCaption: { zIndex: 1, gap: 10, padding: 24, marginBottom: 44 },
  caption: { color: colors.surface, fontSize: 21, fontWeight: '700', lineHeight: 29 },
  nav: { ...StyleSheet.absoluteFill, zIndex: 1, flexDirection: 'row' },
  navZone: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', backgroundColor: colors.background, padding: 20 },
  body: { color: colors.textMuted, textAlign: 'center' },
  link: { color: colors.primary, textAlign: 'center', fontWeight: '700', padding: 16 },
});
