import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Body, Heading } from '@/components/ui/typography';
import { colors } from '@/theme/colors';

export default function RegistrationSuccessScreen() {
  const router = useRouter();
  const { role, email } = useLocalSearchParams<{ role?: string; email?: string }>();
  const accountType = role === 'creator' ? 'Creator' : 'Subscriber';
  return (
    <Screen>
      <View style={styles.hero}>
        <View style={styles.check}>
          <Text style={styles.checkText}>✓</Text>
        </View>
        <Heading style={styles.center}>You’re in!</Heading>
        <Body style={styles.center}>
          Your {accountType} account is ready. Welcome to CreatorHub{email ? `, ${email}` : ''}.
        </Body>
      </View>
      <Card>
        <Body style={styles.notice}>
          Email verification is not enabled by the current service, so your account is not verified
          by email.
        </Body>
      </Card>
      <Button label="Continue to CreatorHub" onPress={() => router.replace('/(tabs)')} />
      {email ? (
        <Button
          label="Email verification details"
          variant="text"
          onPress={() => router.push(`/verify-email?email=${encodeURIComponent(email)}`)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18 },
  check: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#E6F5EF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: { color: colors.success, fontSize: 38, fontWeight: '700' },
  center: { textAlign: 'center' },
  notice: { color: colors.warning },
});
