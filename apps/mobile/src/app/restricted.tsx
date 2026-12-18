import { Link, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/subscriber/avatar';
import { ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Body, Heading } from '@/components/ui/typography';
import { logout } from '@/features/auth/auth.service';
import { useProfile } from '@/features/profile/profile.service';
import { colors } from '@/theme/colors';

export default function RestrictedMobileAccountScreen() {
  const router = useRouter();
  const profile = useProfile();
  async function signOut() {
    await logout();
    router.replace('/(auth)');
  }

  if (profile.isLoading)
    return (
      <Screen>
        <LoadingState label="Loading administrator account" />
      </Screen>
    );
  if (profile.isError || !profile.data)
    return (
      <Screen>
        <ErrorState
          message={profile.error?.message ?? 'Account profile unavailable.'}
          onRetry={() => void profile.refetch()}
        />
      </Screen>
    );

  return (
    <Screen>
      <Heading>Administrator account</Heading>
      <Body>
        Account details are available here. Administrative tools remain in the authorized web
        dashboard.
      </Body>
      <Card style={styles.card}>
        <Avatar name={profile.data.name} uri={profile.data.profilePicture} size={76} />
        <View style={styles.details}>
          <Text style={styles.name}>{profile.data.name}</Text>
          <Text style={styles.email}>{profile.data.email}</Text>
          {profile.data.bio ? <Text style={styles.bio}>{profile.data.bio}</Text> : null}
          <Text style={styles.meta}>Administrator</Text>
          <Text style={styles.meta}>
            Account created {new Date(profile.data.createdAt).toLocaleDateString()}
          </Text>
        </View>
      </Card>
      <Button label="Open admin console" onPress={() => router.push('/(subscriber)/admin')} />
      <Link href="/(subscriber)/profile/edit" asChild>
        <Pressable accessibilityRole="link" style={styles.link}>
          <Text style={styles.linkText}>Edit profile</Text>
        </Pressable>
      </Link>
      <Link href="/(subscriber)/profile/settings" asChild>
        <Pressable accessibilityRole="link" style={styles.link}>
          <Text style={styles.linkText}>Account settings</Text>
        </Pressable>
      </Link>
      <Button label="Sign out" variant="secondary" onPress={signOut} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  details: { flex: 1, gap: 5 },
  name: { color: colors.text, fontSize: 17, fontWeight: '700' },
  email: { color: colors.textMuted, fontSize: 13 },
  bio: { color: colors.text, fontSize: 13, lineHeight: 18 },
  meta: { color: colors.textMuted, fontSize: 12 },
  link: { minHeight: 48, justifyContent: 'center' },
  linkText: { color: colors.primary, fontWeight: '700' },
});
