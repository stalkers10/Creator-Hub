import { Tabs } from 'expo-router';
import { Text } from 'react-native';

import { colors } from '@/theme/colors';
import { useAuthenticationState } from '@/features/auth/auth.service';

export default function TabsLayout() {
  const auth = useAuthenticationState();
  const isAuthenticated = auth.status === 'authenticated';
  const isCreator = auth.user?.role === 'creator';
  const tabIcon =
    (glyph: string) =>
    ({ focused }: { focused: boolean }) => (
      <Text style={{ color: focused ? colors.primary : colors.textMuted, fontSize: 19 }}>
        {glyph}
      </Text>
    );
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary }}>
      <Tabs.Screen
        name="index"
        options={{ title: isCreator ? 'Studio' : 'Home', tabBarIcon: tabIcon('⌂') }}
      />
      <Tabs.Screen name="explore" options={{ title: 'Discover', tabBarIcon: tabIcon('⌕') }} />
      <Tabs.Screen
        name="subscriptions"
        options={{
          title: 'Subscriptions',
          href: !isAuthenticated || isCreator ? null : undefined,
          tabBarIcon: tabIcon('✦'),
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: 'Create',
          href: isAuthenticated && isCreator ? undefined : null,
          tabBarIcon: tabIcon('＋'),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Notifications',
          href: isAuthenticated ? undefined : null,
          tabBarIcon: tabIcon('♡'),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: isAuthenticated ? 'Profile' : 'Account', tabBarIcon: tabIcon('◉') }}
      />
    </Tabs>
  );
}
