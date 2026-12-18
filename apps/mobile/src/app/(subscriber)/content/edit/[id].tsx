import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import { useManagedPost, useUpdatePostMutation } from '@/features/posts/posts.service';
import { colors } from '@/theme/colors';

export default function EditPostScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const query = useManagedPost(id);
  const [caption, setCaption] = useState('');
  const [text, setText] = useState('');
  const [premium, setPremium] = useState(false);
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset>();
  const [error, setError] = useState('');
  const save = useUpdatePostMutation(id);
  useEffect(() => {
    if (query.data?.post) {
      setCaption(query.data.post.caption ?? '');
      setText(query.data.post.textContent ?? '');
      setPremium(query.data.post.isPremium);
    }
  }, [query.data]);
  async function chooseMedia() {
    const type = query.data?.post.type;
    if (type !== 'image' && type !== 'video') return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: type === 'image' ? ['images'] : ['videos'],
        quality: 0.9,
        videoMaxDuration: 1800,
      });
      if (!result.canceled) setAsset(result.assets[0]);
    } catch {
      setError('Could not open your media library.');
    }
  }
  if (query.isLoading)
    return (
      <Screen>
        <LoadingState label="Loading post" />
      </Screen>
    );
  if (query.isError || !query.data)
    return (
      <Screen>
        <ErrorState
          message={query.error?.message ?? 'Post unavailable.'}
          onRetry={() => void query.refetch()}
        />
      </Screen>
    );
  const post = query.data.post;
  function submit() {
    setError('');
    if (post.type === 'text' && !text.trim()) {
      setError('Text posts need content.');
      return;
    }
    save.mutate(
      {
        type: post.type,
        caption,
        textContent: text,
        isPremium: premium,
        ...(asset ? { asset } : {}),
      },
      {
        onSuccess: () => {
          Alert.alert('Saved', 'Your post has been updated.', [
            { text: 'Done', onPress: () => router.back() },
          ]);
        },
        onError: (cause) =>
          setError(cause instanceof ApiError ? cause.message : 'Could not update your post.'),
      },
    );
  }
  return (
    <Screen>
      <View style={styles.heading}>
        <Heading>Edit post</Heading>
        <Body>
          Published {new Date(post.createdAt).toLocaleString()} · {post.moderationStatus}
        </Body>
      </View>
      {post.type === 'text' ? (
        <TextField
          label="Post text"
          value={text}
          onChangeText={setText}
          multiline
          maxLength={20_000}
          style={styles.text}
        />
      ) : (
        <Card style={styles.media}>
          {asset?.type === 'image' ? (
            <Image source={{ uri: asset.uri }} contentFit="cover" style={styles.preview} />
          ) : post.media[0]?.mediaType === 'image' ? (
            <Image source={{ uri: post.media[0].url }} contentFit="cover" style={styles.preview} />
          ) : (
            <View style={styles.video}>
              <Text style={styles.videoText}>{asset?.fileName ?? 'Video post'}</Text>
            </View>
          )}
          <Button
            label={asset ? 'Replace selected media' : 'Replace media'}
            variant="secondary"
            onPress={() => void chooseMedia()}
          />
        </Card>
      )}
      <TextField
        label="Caption"
        value={caption}
        onChangeText={setCaption}
        multiline
        maxLength={500}
        style={styles.caption}
      />
      <Card style={styles.premium}>
        <View style={styles.copy}>
          <Text style={styles.title}>Members only</Text>
          <Text style={styles.hint}>Access is checked by the API for every view.</Text>
        </View>
        <Switch
          accessibilityLabel="Members only post"
          value={premium}
          onValueChange={setPremium}
          trackColor={{ false: colors.border, true: colors.primary }}
        />
      </Card>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {save.isError && !error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {save.error instanceof Error ? save.error.message : 'Could not save this post.'}
        </Text>
      ) : null}
      <Button label="Save changes" loading={save.isPending} onPress={submit} />
      <Button label="Cancel" variant="text" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 6 },
  text: { minHeight: 180, textAlignVertical: 'top', paddingTop: 14 },
  caption: { minHeight: 80, textAlignVertical: 'top', paddingTop: 14 },
  media: { padding: 12 },
  preview: { width: '100%', height: 190, borderRadius: 12 },
  video: {
    height: 190,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.secondary,
  },
  videoText: { color: colors.textMuted },
  premium: { flexDirection: 'row', alignItems: 'center' },
  copy: { flex: 1, gap: 4 },
  title: { color: colors.text, fontWeight: '700' },
  hint: { color: colors.textMuted, fontSize: 12 },
  error: { color: colors.danger },
});
