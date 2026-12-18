import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { queryClient } from '@/lib/query-client';
import { AuthGate } from '@/features/auth/auth-gate';

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="auto" />
      <AuthGate>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="(subscriber)" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="paywall" options={{ presentation: 'modal' }} />
          <Stack.Screen name="registration-success" />
          <Stack.Screen name="verify-email" />
          <Stack.Screen name="restricted" />
        </Stack>
      </AuthGate>
    </QueryClientProvider>
  );
}
