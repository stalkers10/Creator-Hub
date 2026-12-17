import { Tabs } from 'expo-router';
import { Text } from 'react-native';

import { colors } from '@/theme/colors';
import { useAuthenticationState } from '@/features/auth/auth.service';

export default function TabsLayout() {
  const auth = useAuthenticationState();
  const isCreator = auth.user?.role === 'creator';
  const tabIcon = (glyph: string) => ({ focused }: { focused: boolean }) => <Text style={{ color: focused ? colors.primary : colors.textMuted, fontSize: 19 }}>{glyph}</Text>;
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('⌂') }} />
      <Tabs.Screen name="explore" options={{ title: 'Discover', tabBarIcon: tabIcon('⌕') }} />
      <Tabs.Screen name="subscriptions" options={{ title: 'Subscriptions', href: isCreator ? null : undefined, tabBarIcon: tabIcon('✦') }} />
      <Tabs.Screen name="create" options={{ title: 'Create', href: isCreator ? undefined : null, tabBarIcon: tabIcon('＋') }} />
      <Tabs.Screen name="notifications" options={{ title: 'Notifications', tabBarIcon: tabIcon('♡') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: tabIcon('◉') }} />
    </Tabs>
  );
}
