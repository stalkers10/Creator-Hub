import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/subscriber/avatar';
import { ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { logout } from '@/features/auth/auth.service';
import { useProfile } from '@/features/profile/profile.service';
import { colors } from '@/theme/colors';

export default function ProfileScreen() {
  const router = useRouter();
  const profile = useProfile();
  const [logoutError, setLogoutError] = useState('');

  async function signOut() {
    setLogoutError('');
    try { await logout(); }
    catch (cause) { setLogoutError(cause instanceof Error ? cause.message : 'Signed out locally.'); }
    finally { router.replace('/(auth)'); }
  }

  if (profile.isLoading) return <Screen><LoadingState label="Loading your profile" /></Screen>;
  if (profile.isError || !profile.data) return <Screen><ErrorState message={profile.error?.message ?? 'Profile unavailable.'} onRetry={() => void profile.refetch()} /></Screen>;

  return (
    <Screen>
      <View style={styles.heading}><Text style={styles.title}>Profile</Text></View>
      <Card style={styles.profileCard}>
        <Avatar name={profile.data.name} uri={profile.data.profilePicture} size={76} />
        <View style={styles.profileInfo}><Text style={styles.name}>{profile.data.name}</Text><Text style={styles.email}>{profile.data.email}</Text><Text style={styles.role}>{profile.data.role[0].toUpperCase() + profile.data.role.slice(1)} account</Text>{profile.data.bio ? <Text style={styles.bio}>{profile.data.bio}</Text> : null}</View>
        <Link href={profile.data.role === 'creator' ? '/(subscriber)/profile/creator-edit' : '/(subscriber)/profile/edit'} asChild><Pressable accessibilityRole="link" style={styles.edit}><Text style={styles.editText}>Edit</Text></Pressable></Link>
      </Card>
      {profile.data.createdAt ? <Text style={styles.email}>Member since {new Date(profile.data.createdAt).toLocaleDateString()}</Text> : null}
      {profile.data.role === 'creator' && profile.data.creatorStats ? <Card style={styles.stats}>
        <Stat label="Published posts" value={profile.data.creatorStats.publishedPostCount} />
        <Stat label="Followers" value={profile.data.creatorStats.followerCount} />
      </Card> : null}
      {profile.data.role === 'subscriber' && profile.data.subscriberStats ? <Card style={styles.stats}>
        <Stat label="Active subscriptions" value={profile.data.subscriberStats.activeSubscriptionCount} />
        <Stat label="Followed creators" value={profile.data.subscriberStats.followedCreatorCount} />
      </Card> : null}
      <Text style={styles.section}>Your CreatorHub</Text>
      <Card style={styles.menu}>
        {profile.data.role === 'creator' ? <><MenuLink href="/(subscriber)/profile/plans" title="Membership plans" detail="Manage prices, benefits, and availability" /><View style={styles.rule} /></> : null}
        <MenuLink href="/(tabs)/subscriptions" title="Memberships" detail="Manage your creator subscriptions" />
        <View style={styles.rule} />
        <MenuLink href="/(subscriber)/profile/saved" title="Saved content" detail="Posts you bookmarked" />
        <View style={styles.rule} />
        <MenuLink href="/(subscriber)/profile/settings" title="Account settings" detail="Preferences and account details" />
      </Card>
      {logoutError ? <Text accessibilityRole="alert" style={styles.error}>{logoutError}</Text> : null}
      <Button label="Sign out" variant="secondary" onPress={signOut} />
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

function MenuLink({ href, title, detail }: { href: '/(tabs)/subscriptions' | '/(subscriber)/profile/saved' | '/(subscriber)/profile/settings' | '/(subscriber)/profile/plans'; title: string; detail: string }) {
  return <Link href={href} asChild><Pressable accessibilityRole="link" style={styles.menuLink}><View style={styles.menuCopy}><Text style={styles.menuTitle}>{title}</Text><Text style={styles.menuDetail}>{detail}</Text></View><Text style={styles.chevron}>›</Text></Pressable></Link>;
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: colors.text, fontSize: 27, lineHeight: 33, fontWeight: '700' },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  profileInfo: { flex: 1, gap: 5 },
  bio: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  stats: { flexDirection: 'row', justifyContent: 'space-around' },
  stat: { alignItems: 'center', gap: 4, paddingVertical: 6 },
  statValue: { color: colors.text, fontSize: 18, fontWeight: '700' },
  statLabel: { color: colors.textMuted, fontSize: 12 },
  name: { color: colors.text, fontSize: 17, fontWeight: '700' },
  email: { color: colors.textMuted, fontSize: 13 },
  role: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  edit: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 7 },
  editText: { color: colors.primary, fontWeight: '700' },
  section: { color: colors.text, fontSize: 17, fontWeight: '700' },
  menu: { paddingHorizontal: 16, paddingVertical: 4, gap: 0 },
  menuLink: { minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  menuCopy: { gap: 4 },
  menuTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  menuDetail: { color: colors.textMuted, fontSize: 12 },
  chevron: { fontSize: 24, color: colors.textMuted },
  rule: { height: 1, backgroundColor: colors.border },
  error: { color: colors.danger, fontSize: 13 },
});
