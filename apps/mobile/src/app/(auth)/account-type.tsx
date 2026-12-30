import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { useState } from 'react';
import { Pressable } from 'react-native';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Body, Heading, Label } from '@/components/ui/typography';
import { colors } from '@/theme/colors';

export default function AccountTypeScreen() {
  const router = useRouter();
  const [role, setRole] = useState<'subscriber' | 'creator'>('subscriber');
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
      {(['subscriber', 'creator'] as const).map((item) => (
        <Pressable
          key={item}
          accessibilityRole="radio"
          accessibilityState={{ checked: item === role }}
          onPress={() => setRole(item)}
        >
          <Card
            style={
              item === role
                ? { backgroundColor: colors.secondary, borderColor: colors.primary }
                : undefined
            }
          >
            <Label>{item === 'subscriber' ? 'Subscriber' : 'Creator'}</Label>
            <Body>
              {item === 'subscriber'
                ? 'Discover creators and subscribe to their work.'
                : 'Publish posts and offer memberships to your community.'}
            </Body>
          </Card>
        </Pressable>
      ))}
      <Button
        label={`Continue as a ${role}`}
        onPress={() => router.push({ pathname: '/(auth)/register', params: { role } })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  intro: { gap: 12 },
  step: { color: colors.primary, fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  note: { color: colors.textMuted, textAlign: 'center', fontSize: 12, lineHeight: 18 },
});
