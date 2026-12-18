import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/subscriber/avatar';
import { ErrorState, LoadingState } from '@/components/subscriber/states';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Body, Heading } from '@/components/ui/typography';
import { usePublicProfile } from '@/features/profile/profile.service';
import { colors } from '@/theme/colors';

export default function PublicUserProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const profile = usePublicProfile(id);
  if (profile.isLoading)
    return (
      <Screen>
        <LoadingState label="Loading profile" />
      </Screen>
    );
  if (profile.isError || !profile.data)
    return (
      <Screen>
        <ErrorState
          message={profile.error?.message ?? 'This profile is unavailable.'}
          onRetry={() => void profile.refetch()}
        />
      </Screen>
    );
  return (
    <Screen>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={() => router.back()}
      >
        <Text style={styles.back}>‹ Back</Text>
      </Pressable>
      <Card style={styles.card}>
        <Avatar name={profile.data.name} uri={profile.data.profilePicture} size={92} />
        <View style={styles.copy}>
          <Heading>{profile.data.name}</Heading>
          <Text style={styles.role}>
            {profile.data.role[0].toUpperCase() + profile.data.role.slice(1)}
          </Text>
        </View>
      </Card>
      <Heading>About</Heading>
      <Card>
        {profile.data.bio ? (
          <Body>{profile.data.bio}</Body>
        ) : (
          <Body>This user hasn’t added a bio yet.</Body>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { color: colors.primary, fontWeight: '700', fontSize: 15, paddingVertical: 8 },
  card: { alignItems: 'center', gap: 14 },
  copy: { alignItems: 'center', gap: 4 },
  role: { color: colors.textMuted, fontSize: 13 },
});
