import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Avatar } from '@/components/subscriber/avatar';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/subscriber/states';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import {
  profileKeys,
  updateProfile,
  uploadProfilePicture,
  useProfile,
} from '@/features/profile/profile.service';
import { colors } from '@/theme/colors';

export default function EditProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const profile = useProfile();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [pickerError, setPickerError] = useState('');
  useEffect(() => {
    if (profile.data) {
      setName(profile.data.name);
      setUsername(profile.data.username ?? '');
      setBio(profile.data.bio ?? '');
    }
  }, [profile.data]);
  const save = useMutation({
    mutationFn: () =>
      updateProfile({
        name: name.trim(),
        username: username.trim().toLowerCase() || null,
        bio: bio.trim() || null,
      }),
    onSuccess: async (user) => {
      queryClient.setQueryData(profileKeys.me, user);
      await queryClient.invalidateQueries({ queryKey: profileKeys.me });
      Alert.alert('Profile saved', 'Your profile has been updated.', [
        { text: 'Done', onPress: () => router.back() },
      ]);
    },
  });
  const photo = useMutation({
    mutationFn: (asset: ImagePicker.ImagePickerAsset) =>
      uploadProfilePicture(
        asset.uri,
        asset.mimeType ?? 'image/jpeg',
        asset.fileName ?? 'profile.jpg',
      ),
    onSuccess: async (user) => {
      queryClient.setQueryData(profileKeys.me, user);
      await queryClient.invalidateQueries({ queryKey: profileKeys.me });
      Alert.alert('Photo updated', 'Your profile picture has been changed.');
    },
  });

  async function choosePhoto() {
    setPickerError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!result.canceled) {
        const asset = result.assets[0];
        if ((asset.fileSize ?? 0) > 5 * 1024 * 1024) {
          setPickerError('Choose an image smaller than 5 MB.');
          return;
        }
        photo.mutate(asset);
      }
    } catch {
      setPickerError('Could not open your photo library. Check the app permission and try again.');
    }
  }

  if (profile.isError)
    return (
      <Screen>
        <ErrorState message={profile.error.message} onRetry={() => void profile.refetch()} />
      </Screen>
    );
  if (profile.isLoading || !profile.data)
    return (
      <Screen>
        <Body>Loading your profile…</Body>
      </Screen>
    );

  return (
    <Screen>
      <View style={styles.header}>
        <Heading>Edit profile</Heading>
        <Body>Update the details shown to your CreatorHub community.</Body>
      </View>
      <View style={styles.photo}>
        <Avatar name={name || profile.data.name} uri={profile.data.profilePicture} size={88} />
        <Button
          label={photo.isPending ? 'Uploading photo…' : 'Change profile photo'}
          variant="secondary"
          loading={photo.isPending}
          disabled={save.isPending}
          onPress={() => void choosePhoto()}
        />
      </View>
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        textContentType="name"
        autoCapitalize="words"
        maxLength={80}
      />
      <TextField
        label="Username"
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        maxLength={30}
        placeholder="your_name"
      />
      <TextField
        label="Bio"
        value={bio}
        onChangeText={setBio}
        multiline
        maxLength={500}
        placeholder="A little about you"
        style={styles.bio}
      />
      <View style={styles.field}>
        <Text style={styles.label}>Email address</Text>
        <Text style={styles.readOnly}>{profile.data.email}</Text>
        <Text style={styles.note}>Email changes are not supported yet.</Text>
      </View>
      {pickerError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {pickerError}
        </Text>
      ) : null}
      {save.isError || photo.isError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {(save.error ?? photo.error) instanceof ApiError
            ? (save.error ?? photo.error)?.message
            : 'Could not update your profile.'}
        </Text>
      ) : null}
      <Button
        label="Save changes"
        loading={save.isPending}
        disabled={
          !name.trim() ||
          name.trim().length > 80 ||
          bio.trim().length > 500 ||
          (username.trim() !== '' && !/^[a-z0-9_]{3,30}$/i.test(username.trim())) ||
          photo.isPending
        }
        onPress={() => save.mutate()}
      />
      <Button label="Cancel" variant="text" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8 },
  photo: { alignItems: 'center', gap: 12, paddingVertical: 8 },
  field: { gap: 8 },
  label: { color: colors.text, fontWeight: '600', fontSize: 14 },
  readOnly: {
    color: colors.textMuted,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
  },
  note: { color: colors.textMuted, fontSize: 12 },
  bio: { minHeight: 110, textAlignVertical: 'top', paddingTop: 14 },
  error: { color: colors.danger },
});
