import welcomeCoast from '../../../assets/images/welcome-coast.jpg';
import { Image } from 'expo-image';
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
        <Text style={styles.brand}>CreatorHub</Text>
        <Image
          source={welcomeCoast}
          contentFit="cover"
          style={styles.art}
          accessibilityLabel="A photographer overlooking the coast"
        />
        <Heading style={styles.title}>Great creators. A closer connection.</Heading>
        <Body>
          Discover the stories behind the work. Support creators you love and unlock a little more.
        </Body>
      </View>
      <View style={styles.actions}>
        <Button label="Create an account" onPress={() => router.push('/(auth)/account-type')} />
        <Link href="/(auth)/login" asChild>
          <Button label="I already have an account" variant="secondary" />
        </Link>
        <Button label="Browse as visitor" variant="text" onPress={browseAsVisitor} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 24, paddingTop: 12 },
  brand: { fontSize: 24, color: colors.text, fontWeight: '700' },
  art: { width: '100%', aspectRatio: 1.65, borderRadius: 12 },
  title: { fontSize: 32, lineHeight: 38, maxWidth: 320 },
  actions: { gap: 14 },
});
