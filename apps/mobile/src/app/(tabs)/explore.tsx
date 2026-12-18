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
  return (
    <Screen>
      <View style={styles.heading}>
        <Text style={styles.title}>Discover</Text>
        <Text style={styles.subtitle}>Find people who make things you love.</Text>
      </View>
      <DemoBadge />
      <TextField
        label="Search creators"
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
            label="All"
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
      <Text style={styles.section}>Creators to explore</Text>
      {creators.isLoading ? (
        <LoadingState label="Searching creators" />
      ) : creators.isError ? (
        <ErrorState message={creators.error.message} onRetry={() => void creators.refetch()} />
      ) : creatorRows.length ? (
        <>
          {creatorRows.map((creator) => (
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
  categoryWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  category: {
    overflow: 'hidden',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 9,
    paddingHorizontal: 13,
    backgroundColor: colors.surface,
  },
  categoryText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  categorySelected: { backgroundColor: colors.secondary, borderColor: colors.secondary },
  categoryTextSelected: { color: colors.primary },
  section: { color: colors.text, fontSize: 17, fontWeight: '700' },
});
