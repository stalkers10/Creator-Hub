import { useEffect, type ReactNode } from 'react';
import { useRouter, useSegments } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAuthenticationState } from './auth.service';
import { setVisitorMode, useVisitorMode } from './visitor-mode';
import { LoadingIndicator } from '@/components/ui/feedback';
import { colors } from '@/theme/colors';

export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuthenticationState();
  const visitorMode = useVisitorMode();
  const router = useRouter();
  const segments = useSegments();
  const group = segments[0];
  const isPasswordResetRoute = group === '(auth)' && segments[1] === 'reset-password';
  const isAdminAllowedRoute =
    group === 'restricted' ||
    group === 'verify-email' ||
    (group === '(subscriber)' &&
      ((segments[1] === 'profile' && (segments[2] === 'edit' || segments[2] === 'settings')) ||
        segments[1] === 'admin'));
  const isVisitorAllowedRoute =
    visitorMode &&
    ((group === '(tabs)' &&
      (segments[1] === undefined || segments[1] === 'profile' || segments[1] === 'explore')) ||
      group === 'paywall' ||
      (group === '(subscriber)' &&
        (segments[1] === 'creator' || (segments[1] === 'content' && segments[2] === '[id]'))));
  const isPublicLink =
    group === '(subscriber)' &&
    (segments[1] === 'creator' || (segments[1] === 'content' && segments[2] === '[id]'));
  const creatorOnly =
    (group === '(tabs)' && segments[1] === 'create') ||
    (group === '(subscriber)' &&
      ((segments[1] === 'profile' &&
        ['plans', 'plan-edit', 'dashboard', 'creator-edit'].includes(segments[2] ?? '')) ||
        (segments[1] === 'content' && segments[2] !== '[id]')));
  const subscriberOnly =
    (group === '(tabs)' && segments[1] === 'subscriptions') ||
    (group === '(subscriber)' && (segments[1] === 'checkout' || segments[1] === 'subscriptions'));
  const wrongRole =
    group === 'restricted' ||
    (group === '(subscriber)' && segments[1] === 'admin') ||
    (creatorOnly && auth.user?.role !== 'creator') ||
    (subscriberOnly && auth.user?.role !== 'subscriber');
  const isEntryRoute = group === undefined || wrongRole;

  useEffect(() => {
    if (auth.status === 'loading') return;
    if (auth.status === 'unauthenticated') {
      if (isPublicLink && !visitorMode) {
        setVisitorMode(true);
        return;
      }
      if (group !== '(auth)' && !isVisitorAllowedRoute) router.replace('/(auth)');
      return;
    }
    if (auth.user?.role === 'admin') {
      if (!isAdminAllowedRoute && !isPasswordResetRoute) router.replace('/restricted');
      return;
    }
    if ((group === '(auth)' && !isPasswordResetRoute) || isEntryRoute) router.replace('/(tabs)');
  }, [
    auth,
    group,
    isAdminAllowedRoute,
    isPublicLink,
    visitorMode,
    isEntryRoute,
    isPasswordResetRoute,
    isVisitorAllowedRoute,
    router,
  ]);

  const redirecting =
    auth.status === 'loading' ||
    (auth.status === 'unauthenticated' && group !== '(auth)' && !isVisitorAllowedRoute) ||
    (auth.user?.role === 'admin' && !isAdminAllowedRoute && !isPasswordResetRoute) ||
    (auth.user &&
      auth.user.role !== 'admin' &&
      ((group === '(auth)' && !isPasswordResetRoute) || isEntryRoute));

  return (
    <View style={styles.root}>
      {children}
      {redirecting ? (
        <View pointerEvents="auto" style={styles.overlay}>
          <LoadingIndicator
            label={auth.status === 'loading' ? 'Restoring your session' : 'Opening your account'}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFill, zIndex: 10, backgroundColor: colors.background },
});
