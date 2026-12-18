import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingState } from '@/components/subscriber/states';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import { useProfile, profileKeys } from '@/features/profile/profile.service';
import { updateCreatorProfile, uploadCreatorCover } from '@/features/creators/creators.service';
import { colors } from '@/theme/colors';

export default function CreatorEditProfileScreen() {
  const router = useRouter();
  const cache = useQueryClient();
  const profile = useProfile();
  const [displayName, setName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [category, setCategory] = useState('');
  const [links, setLinks] = useState('');
  const [cover, setCover] = useState<string | null>(null);
  useEffect(() => {
    const p = profile.data;
    if (p) {
      setName(p.creatorProfile?.displayName ?? p.name);
      setUsername(p.username ?? '');
      setBio(p.bio ?? '');
      setCategory(p.creatorProfile?.category ?? '');
      setLinks(JSON.stringify(p.creatorProfile?.socialLinks ?? {}, null, 2));
      setCover(p.creatorProfile?.coverImage ?? null);
    }
  }, [profile.data]);
  const save = useMutation({
    mutationFn: async () => {
      let socialLinks: Record<string, string>;
      try {
        socialLinks = JSON.parse(links) as Record<string, string>;
      } catch {
        throw new ApiError(
          400,
          'INVALID_SOCIAL_LINKS',
          'Social links must be valid JSON with URL values.',
        );
      }
      if (
        !socialLinks ||
        Array.isArray(socialLinks) ||
        Object.values(socialLinks).some(
          (value) => typeof value !== 'string' || !/^https?:\/\//.test(value),
        )
      )
        throw new ApiError(
          400,
          'INVALID_SOCIAL_LINKS',
          'Social links must be an object with valid http or https URLs.',
        );
      return updateCreatorProfile({
        displayName: displayName.trim(),
        username: username.trim().toLowerCase() || null,
        bio: bio.trim() || null,
        category: category.trim() || null,
        socialLinks,
        coverImage: cover,
      });
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: profileKeys.me });
      Alert.alert('Profile saved', 'Your creator profile has been updated.', [
        { text: 'Done', onPress: () => router.back() },
      ]);
    },
  });
  async function chooseCover() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [2, 1],
      quality: 0.85,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(asset.mimeType ?? '') ||
      (asset.fileSize ?? 0) > 5 * 1024 * 1024
    ) {
      Alert.alert('Invalid image', 'Choose a JPG, PNG or WebP image smaller than 5 MB.');
      return;
    }
    try {
      setCover(await uploadCreatorCover(asset));
    } catch (error) {
      Alert.alert(
        'Upload failed',
        error instanceof Error ? error.message : 'Could not upload the cover image.',
      );
    }
  }
  if (profile.isLoading)
    return (
      <Screen>
        <LoadingState label="Loading creator profile" />
      </Screen>
    );
  if (profile.isError || !profile.data)
    return (
      <Screen>
        <ErrorState
          message={profile.error?.message ?? 'Creator profile unavailable.'}
          onRetry={() => void profile.refetch()}
        />
      </Screen>
    );
  return (
    <Screen>
      <View style={styles.header}>
        <Heading>Edit creator profile</Heading>
        <Body>These details appear on your public creator page.</Body>
      </View>
      {cover ? (
        <Image source={{ uri: cover }} style={styles.cover} />
      ) : (
        <View style={styles.coverBlank}>
          <Text style={styles.muted}>No cover image</Text>
        </View>
      )}
      <Button label="Change cover image" variant="secondary" onPress={() => void chooseCover()} />
      <TextField label="Display name" value={displayName} onChangeText={setName} maxLength={80} />
      <TextField
        label="Username"
        value={username}
        onChangeText={setUsername}
        maxLength={30}
        placeholder="your_name"
      />
      <TextField
        label="Category"
        value={category}
        onChangeText={setCategory}
        maxLength={60}
        placeholder="Art, food, music…"
      />
      <TextField
        label="Biography"
        value={bio}
        onChangeText={setBio}
        multiline
        maxLength={500}
        style={styles.multiline}
      />
      <TextField
        label="Social links (JSON)"
        value={links}
        onChangeText={setLinks}
        multiline
        autoCapitalize="none"
        style={styles.multiline}
        placeholder={'{ "instagram": "https://…" }'}
      />
      {save.isError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {save.error instanceof Error ? save.error.message : 'Could not save profile.'}
        </Text>
      ) : null}
      <Button
        label="Save changes"
        loading={save.isPending}
        disabled={
          !displayName.trim() ||
          (username.trim() !== '' && !/^[a-z0-9_]{3,30}$/i.test(username.trim())) ||
          bio.trim().length > 500
        }
        onPress={() => save.mutate()}
      />
      <Button label="Cancel" variant="text" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8 },
  cover: { width: '100%', height: 150, borderRadius: 16 },
  coverBlank: {
    width: '100%',
    height: 150,
    borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  muted: { color: colors.textMuted },
  multiline: { minHeight: 100, textAlignVertical: 'top', paddingTop: 14 },
  error: { color: colors.danger },
});
