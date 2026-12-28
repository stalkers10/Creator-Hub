import { useRouter } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import { Button } from '@/components/ui/button';
import { ContentCard } from '@/components/subscriber/content-card';
import { DemoBadge, EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Screen } from '@/components/ui/screen';
import { useSavedPosts } from '@/features/profile/profile.service';
import { colors } from '@/theme/colors';

export default function SavedContentScreen() {
  const router = useRouter();
  const saved = useSavedPosts();
  return (
    <Screen>
      <Button
        label="Back"
        variant="text"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))}
      />
      <Text style={styles.title}>Saved content</Text>
      <DemoBadge />
      {saved.isLoading ? (
        <LoadingState label="Loading saved posts" />
      ) : saved.isError ? (
        <ErrorState message={saved.error.message} onRetry={() => void saved.refetch()} />
      ) : saved.data?.length ? (
        saved.data.map((post) => <ContentCard key={post.id} post={post} />)
      ) : (
        <EmptyState
          title="Nothing saved yet"
          message="Bookmark a post and it will be waiting for you here."
          actionLabel="Explore posts"
          onAction={() => router.push('/(tabs)')}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 26, lineHeight: 32, fontWeight: '700' },
});
