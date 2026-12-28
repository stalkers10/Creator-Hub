import { useVideoPlayer, VideoView } from 'expo-video';
import { useEvent } from 'expo';
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { AppState, View } from 'react-native';
import { Button } from '@/components/ui/button';

export function PostVideo({ url }: { url: string }) {
  const player = useVideoPlayer(url);
  const focused = useIsFocused();
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  useEffect(() => {
    if (!focused) player.pause();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') player.pause();
    });
    return () => sub.remove();
  }, [player, focused]);
  return (
    <View>
      <VideoView
        player={player}
        nativeControls
        contentFit="contain"
        style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: 'black' }}
      />
      {status === 'error' ? (
        <Button
          label="Retry video"
          onPress={() => void player.replaceAsync(url).catch(() => undefined)}
        />
      ) : null}
    </View>
  );
}
