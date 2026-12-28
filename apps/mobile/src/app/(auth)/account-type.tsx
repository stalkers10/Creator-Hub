import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Body, Heading, Label } from '@/components/ui/typography';
import { colors } from '@/theme/colors';

export default function AccountTypeScreen() {
  const router = useRouter();
  return (
    <Screen>
      <Button
        label="Back"
        variant="text"
        onPress={() => router.replace('/(auth)')}
        style={styles.back}
      />
      <View style={styles.intro}>
        <Text style={styles.step}>STEP 1 OF 2</Text>
        <Heading>How will you use CreatorHub?</Heading>
        <Body>Choose the account that fits you best. You can apply to become a Creator later.</Body>
      </View>
      <Card>
        <Label>Subscriber</Label>
        <Body>Follow creators, discover new work and support the people you love.</Body>
        <Button
          label="Continue as Subscriber"
          onPress={() => router.push('/(auth)/register?role=subscriber')}
        />
      </Card>
      <Card>
        <Label>Creator</Label>
        <Body>Share your work and build a community around your creativity.</Body>
        <Button
          label="Continue as Creator"
          variant="secondary"
          onPress={() => router.push('/(auth)/register?role=creator')}
        />
      </Card>
      <Text style={styles.note}>
        Admin accounts are created only through an authorized internal process.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  intro: { gap: 12 },
  step: { color: colors.primary, fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  note: { color: colors.textMuted, textAlign: 'center', fontSize: 12, lineHeight: 18 },
});
