import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import { usePostMutation, type PostDraft } from '@/features/posts/posts.service';
import type { PostType } from '@content-platform/shared';
import { colors } from '@/theme/colors';

export default function CreatePostScreen() {
  const router = useRouter();
  const publish = usePostMutation();
  const [type, setType] = useState<PostType>('text');
  const [caption, setCaption] = useState('');
  const [textContent, setTextContent] = useState('');
  const [isPremium, setPremium] = useState(false);
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset>();
  const [formError, setFormError] = useState('');

  async function chooseMedia(kind: 'image' | 'video') {
    setFormError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: kind === 'image' ? ['images'] : ['videos'],
        quality: 0.9,
        videoMaxDuration: 1800,
      });
      if (result.canceled) return;
      const selected = result.assets[0];
      const maxSize = kind === 'image' ? 15 * 1024 * 1024 : 100 * 1024 * 1024;
      if (selected.fileSize != null && selected.fileSize > maxSize) {
        setFormError(`Choose a file smaller than ${kind === 'image' ? '15 MB' : '100 MB'}.`);
        return;
      }
      setType(kind);
      setAsset(selected);
    } catch {
      setFormError('Could not open the media library. Check app permissions and try again.');
    }
  }

  function submit() {
    setFormError('');
    if (type === 'text' && !textContent.trim()) {
      setFormError('Write some text before publishing.');
      return;
    }
    if (type !== 'text' && !asset) {
      setFormError('Choose an image or video before publishing.');
      return;
    }
    const draft: PostDraft = { type, caption, textContent, isPremium, ...(asset ? { asset } : {}) };
    publish.mutate(draft, {
      onSuccess: () => {
        setCaption('');
        setTextContent('');
        setPremium(false);
        setAsset(undefined);
        setType('text');
        Alert.alert('Published', 'Your post is now live.', [
          { text: 'View my posts', onPress: () => router.push('/(subscriber)/content/manage') },
          { text: 'Done' },
        ]);
      },
      onError: (error) =>
        setFormError(
          error instanceof ApiError ? error.message : 'Could not publish this post. Try again.',
        ),
    });
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Heading>Create a post</Heading>
        <Body>Share something new with your community.</Body>
      </View>
      <Button
        label="Manage my posts"
        variant="secondary"
        onPress={() => router.push('/(subscriber)/content/manage')}
      />
      <View style={styles.typeRow}>
        <TypeButton
          label="Text"
          selected={type === 'text'}
          onPress={() => {
            setType('text');
            setAsset(undefined);
          }}
        />
        <TypeButton
          label="Image"
          selected={type === 'image'}
          onPress={() => void chooseMedia('image')}
        />
        <TypeButton
          label="Video"
          selected={type === 'video'}
          onPress={() => void chooseMedia('video')}
        />
      </View>
      {type === 'text' ? (
        <TextField
          label="Your post"
          value={textContent}
          onChangeText={setTextContent}
          multiline
          maxLength={20_000}
          placeholder="What would you like to share?"
          style={styles.bodyField}
        />
      ) : (
        <Card style={styles.mediaCard}>
          {asset?.type === 'image' ? (
            <Image source={{ uri: asset.uri }} contentFit="cover" style={styles.preview} />
          ) : (
            <View style={styles.videoPreview}>
              <Text style={styles.videoMark}>▶</Text>
              <Text style={styles.fileName}>
                {asset?.fileName ?? (asset ? 'Video selected' : 'No video selected')}
              </Text>
            </View>
          )}
          <Button
            label={asset ? 'Replace media' : `Choose ${type}`}
            variant="secondary"
            onPress={() => void chooseMedia(type)}
          />
        </Card>
      )}
      <TextField
        label="Caption"
        value={caption}
        onChangeText={setCaption}
        multiline
        maxLength={500}
        placeholder="Add a caption (optional)"
        style={styles.captionField}
      />
      <Card style={styles.premiumRow}>
        <View style={styles.premiumCopy}>
          <Text style={styles.premiumTitle}>Members only</Text>
          <Text style={styles.help}>
            Only active subscribers to your creator membership can view this post.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Members only post"
          value={isPremium}
          onValueChange={setPremium}
          trackColor={{ false: colors.border, true: colors.primary }}
        />
      </Card>
      <Text style={styles.status}>
        Publishing makes this post visible immediately. You can edit or remove it later.
      </Text>
      {formError || publish.isError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {formError ||
            (publish.error instanceof Error
              ? publish.error.message
              : 'Could not publish the post.')}
        </Text>
      ) : null}
      <Button
        label="Publish post"
        loading={publish.isPending}
        disabled={publish.isPending}
        onPress={submit}
      />
    </Screen>
  );
}

function TypeButton({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.typeButton, selected && styles.typeSelected]}
    >
      <Text style={[styles.typeText, selected && styles.typeTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { gap: 7 },
  typeRow: { flexDirection: 'row', gap: 8 },
  typeButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 13,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeSelected: { backgroundColor: colors.secondary, borderColor: colors.secondary },
  typeText: { color: colors.textMuted, fontWeight: '600' },
  typeTextSelected: { color: colors.primary },
  bodyField: { minHeight: 190, textAlignVertical: 'top', paddingTop: 14 },
  captionField: { minHeight: 88, textAlignVertical: 'top', paddingTop: 14 },
  mediaCard: { padding: 12 },
  preview: { height: 220, width: '100%', borderRadius: 12 },
  videoPreview: {
    height: 220,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.secondary,
    gap: 10,
  },
  videoMark: { fontSize: 35, color: colors.primary },
  fileName: { color: colors.textMuted, textAlign: 'center' },
  premiumRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  premiumCopy: { flex: 1, gap: 4 },
  premiumTitle: { color: colors.text, fontWeight: '700' },
  help: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  status: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  error: { color: colors.danger },
});
