import { useRouter } from 'expo-router';
import { Avatar } from '@/components/subscriber/avatar';
import { Image } from 'expo-image';
import { Card } from '@/components/ui/card';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CreatorCard } from '@/components/subscriber/creator-card';
import { DemoBadge, EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { useCreatorCategories, useCreatorDiscovery } from '@/features/creators/creators.service';
import { colors } from '@/theme/colors';

export default function DiscoverScreen() {
  const router = useRouter();
  const [input, setInput] = useState('');
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  useEffect(() => {
    const timeout = setTimeout(() => setTerm(input.trim()), 250);
    return () => clearTimeout(timeout);
  }, [input]);

  const categories = useCreatorCategories();
  const creators = useCreatorDiscovery(term, category);
  const creatorRows = creators.data?.pages.flatMap((page) => page.creators) ?? [];
  const featured =
    !term && !category ? (creatorRows.find((c) => c.coverImage) ?? creatorRows[0]) : undefined;
  const rows = creatorRows.filter((c) => c.id !== featured?.id);
  return (
    <Screen>
      <View style={styles.heading}>
        <Text style={styles.title}>Find your inspiration</Text>
      </View>
      <DemoBadge />
      <TextField
        label="Search CreatorHub"
        placeholder="Search by name or username"
        value={input}
        onChangeText={setInput}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      {categories.isError ? (
        <ErrorState message={categories.error.message} onRetry={() => void categories.refetch()} />
      ) : (
        <View style={styles.categoryWrap}>
          <CategoryChip
            label="For you"
            selected={category === null}
            onPress={() => setCategory(null)}
          />
          {(categories.data ?? []).map((item) => (
            <CategoryChip
              key={item}
              label={item}
              selected={category === item}
              onPress={() => setCategory(category === item ? null : item)}
            />
          ))}
        </View>
      )}
      {featured && !creators.isError && (
        <Card>
          {featured.coverImage ? (
            <Image
              source={{ uri: featured.coverImage }}
              style={{ width: '100%', aspectRatio: 1.55, borderRadius: 12 }}
              contentFit="cover"
            />
          ) : (
            <View style={styles.portrait}>
              <Avatar name={featured.displayName} uri={featured.profilePicture} size={76} />
            </View>
          )}
          <Text style={styles.section}>{featured.displayName}</Text>
          {featured.bio && (
            <Text style={styles.subtitle} numberOfLines={3}>
              {featured.bio}
            </Text>
          )}
          <Button
            variant="secondary"
            label={`Explore ${featured.displayName}`}
            onPress={() =>
              router.push({ pathname: '/(subscriber)/creator/[id]', params: { id: featured.id } })
            }
          />
        </Card>
      )}
      {rows.length > 0 && (
        <Text style={styles.section}>{term ? 'Search results' : 'Creators to know'}</Text>
      )}
      {creators.isLoading ? (
        <LoadingState label="Searching creators" />
      ) : creators.isError ? (
        <ErrorState message={creators.error.message} onRetry={() => void creators.refetch()} />
      ) : creatorRows.length ? (
        <>
          {rows.map((creator) => (
            <CreatorCard key={creator.id} creator={creator} />
          ))}
          {creators.hasNextPage ? (
            <Button
              label="Load more creators"
              variant="secondary"
              loading={creators.isFetchingNextPage}
              onPress={() => void creators.fetchNextPage()}
            />
          ) : null}
        </>
      ) : (
        <EmptyState
          title="No creators found"
          message="Try another name or select a different category."
        />
      )}
    </Screen>
  );
}

function CategoryChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.category, selected && styles.categorySelected]}
    >
      <Text style={[styles.categoryText, selected && styles.categoryTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 7 },
  title: { color: colors.text, fontSize: 27, lineHeight: 33, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  portrait: {
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    height: 132,
    borderRadius: 12,
  },
  categoryWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 4,
    gap: 4,
    backgroundColor: '#F3F2F6',
    borderRadius: 12,
  },
  category: {
    overflow: 'hidden',
    borderRadius: 9,
    minHeight: 44,
    justifyContent: 'center',
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 13,
    backgroundColor: 'transparent',
  },
  categoryText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  categorySelected: { backgroundColor: colors.surface },
  categoryTextSelected: { color: colors.primary },
  section: { color: colors.text, fontSize: 17, fontWeight: '700' },
});
