import { useEffect } from 'react';
import { useRouter } from 'expo-router';

import { LoadingIndicator } from '@/components/ui/feedback';
import { useAuthenticationState } from '@/features/auth/auth.service';
import { PlaceholderScreen } from '@/components/placeholder-screen';

export default function Screen() {
  const router = useRouter();
  const auth = useAuthenticationState();
  useEffect(() => {
    if (auth.status === 'authenticated' && auth.user?.role !== 'creator') router.replace('/(tabs)/explore');
  }, [auth, router]);
  if (auth.status !== 'authenticated' || auth.user?.role !== 'creator') return <LoadingIndicator label="Checking creator access" />;
  return (
    <PlaceholderScreen
      title="Create"
      description="Publish a video, image or text post."
      todo={[
        'Enable creator mode (FR5)',
        'Pick media and upload to Cloudinary (FR8)',
        'Edit and delete own posts (FR9)',
      ]}
    />
  );
}
