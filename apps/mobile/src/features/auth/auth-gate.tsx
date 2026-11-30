import { useEffect, type ReactNode } from 'react';
import { useRouter, useSegments } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAuthenticationState } from './auth.service';
import { LoadingIndicator } from '@/components/ui/feedback';
import { colors } from '@/theme/colors';

export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuthenticationState();
  const router = useRouter();
  const segments = useSegments();
  const group = segments[0];
  const isPasswordResetRoute = group === '(auth)' && segments[1] === 'reset-password';
  const isAdminAccountRoute = group === '(subscriber)' && segments[1] === 'profile'
    && (segments[2] === 'edit' || segments[2] === 'settings');
  const isEntryRoute = group === undefined;

  useEffect(() => {
    if (auth.status === 'loading') return;
    if (auth.status === 'unauthenticated') {
      if (group !== '(auth)' && group !== 'verify-email') router.replace('/(auth)');
      return;
    }
    if (auth.user?.role === 'admin') {
      if (group !== 'restricted' && !isPasswordResetRoute && !isAdminAccountRoute) router.replace('/restricted');
      return;
    }
    if ((group === '(auth)' && !isPasswordResetRoute) || isEntryRoute) router.replace('/(tabs)');
  }, [auth, group, isAdminAccountRoute, isPasswordResetRoute, router]);

  const redirecting = auth.status === 'loading'
    || (auth.status === 'unauthenticated' && group !== '(auth)' && group !== 'verify-email')
    || (auth.user?.role === 'admin' && group !== 'restricted' && !isPasswordResetRoute && !isAdminAccountRoute)
    || (auth.user && auth.user.role !== 'admin' && ((group === '(auth)' && !isPasswordResetRoute) || isEntryRoute));

  return (
    <View style={styles.root}>
      {children}
      {redirecting ? (
        <View pointerEvents="auto" style={styles.overlay}>
          <LoadingIndicator label={auth.status === 'loading' ? 'Restoring your session' : 'Opening your account'} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFill, zIndex: 10, backgroundColor: colors.background },
});
