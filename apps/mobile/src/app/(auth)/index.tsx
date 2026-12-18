import { Link, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Body, Heading } from '@/components/ui/typography';
import { setVisitorMode } from '@/features/auth/visitor-mode';
import { colors } from '@/theme/colors';

export default function WelcomeScreen() {
  const router = useRouter();
  function browseAsVisitor() {
    setVisitorMode(true);
    router.replace('/(tabs)');
  }
  return (
    <Screen>
      <View style={styles.hero}>
        <View style={styles.mark}>
          <Text style={styles.markText}>C</Text>
        </View>
        <Text style={styles.brand}>CreatorHub</Text>
        <View style={styles.art}>
          <View style={styles.artCircle} />
          <Text style={styles.artGlyph}>✦</Text>
        </View>
        <Heading style={styles.title}>Your people. Your creativity.</Heading>
        <Body style={styles.center}>
          Discover creators you love or build a community around what you create.
        </Body>
      </View>
      <View style={styles.actions}>
        <Button label="Create an account" onPress={() => router.push('/(auth)/account-type')} />
        <Link href="/(auth)/login" asChild>
          <Button label="I already have an account" variant="secondary" />
        </Link>
        <Button label="Browse as visitor" variant="text" onPress={browseAsVisitor} />
      </View>
      <Text style={styles.footnote}>
        A home for the things you make and the people who love them.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingTop: 12 },
  mark: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markText: { color: colors.surface, fontSize: 25, fontWeight: '800' },
  brand: { fontSize: 16, color: colors.text, fontWeight: '700' },
  art: {
    width: 208,
    height: 208,
    borderRadius: 64,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
    overflow: 'hidden',
  },
  artCircle: {
    position: 'absolute',
    width: 126,
    height: 126,
    borderRadius: 63,
    backgroundColor: colors.primary,
    opacity: 0.12,
    top: 28,
    right: 17,
  },
  artGlyph: { color: colors.primary, fontSize: 86, fontWeight: '300' },
  title: { textAlign: 'center', maxWidth: 310 },
  center: { textAlign: 'center', maxWidth: 300 },
  actions: { gap: 12 },
  footnote: { textAlign: 'center', color: colors.textMuted, fontSize: 12, lineHeight: 18 },
});
