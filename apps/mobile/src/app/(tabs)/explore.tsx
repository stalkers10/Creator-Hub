import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CreatorCard } from '@/components/subscriber/creator-card';
import { DemoBadge, EmptyState, ErrorState, LoadingState } from '@/components/subscriber/states';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { useCreatorSearch } from '@/features/creators/creators.service';
import { subscriberDemoMode } from '@/features/subscriber/demo-mode';
import { colors } from '@/theme/colors';

const categories = ['All', 'Art & Design', 'Food', 'Photography', 'Illustration'];

export default function DiscoverScreen() {
  const [input, setInput] = useState('');
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState('All');
  useEffect(() => {
    const timeout = setTimeout(() => setTerm(input.trim()), 250);
    return () => clearTimeout(timeout);
  }, [input]);
  const creators = useCreatorSearch(term);
  const filtered = (creators.data ?? []).filter((creator) => category === 'All' || creator.category === category);

  return (
    <Screen>
      <View style={styles.heading}><Text style={styles.title}>Discover</Text><Text style={styles.subtitle}>Find people who make things you love.</Text></View>
      <DemoBadge />
      <TextField label="Search creators" placeholder="Try art, food, photography…" value={input} onChangeText={setInput} returnKeyType="search" clearButtonMode="while-editing" />
      {subscriberDemoMode ? <View style={styles.categoryWrap}>{categories.map((item) => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: category === item }} onPress={() => setCategory(item)} style={[styles.category, category === item && styles.categorySelected]}><Text style={[styles.categoryText, category === item && styles.categoryTextSelected]}>{item}</Text></Pressable>)}</View> : null}
      <Text style={styles.section}>Creators to explore</Text>
      {creators.isLoading ? <LoadingState label="Searching creators" /> : creators.isError ? <ErrorState message={creators.error.message} onRetry={() => void creators.refetch()} /> : filtered.length ? filtered.map((creator) => <CreatorCard key={creator.id} creator={creator} />) : <EmptyState title="No creators found" message="Try a different name or choose another interest." />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 7 },
  title: { color: colors.text, fontSize: 27, lineHeight: 33, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  categoryWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  category: { overflow: 'hidden', borderRadius: 20, borderWidth: 1, borderColor: colors.border, paddingVertical: 9, paddingHorizontal: 13, backgroundColor: colors.surface },
  categoryText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  categorySelected: { backgroundColor: colors.secondary, borderColor: colors.secondary },
  categoryTextSelected: { color: colors.primary },
  section: { color: colors.text, fontSize: 17, fontWeight: '700' },
});
