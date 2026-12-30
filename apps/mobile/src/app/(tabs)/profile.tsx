import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Avatar } from '@/components/subscriber/avatar';
import { ErrorState, LoadingState } from '@/components/subscriber/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Body, Heading } from '@/components/ui/typography';
import { logout, useAuthenticationState } from '@/features/auth/auth.service';
import { setVisitorMode } from '@/features/auth/visitor-mode';
import { useCreatorModeMutation, useProfile } from '@/features/profile/profile.service';
import { colors } from '@/theme/colors';

export default function ProfileScreen() {
  const router = useRouter();
  const auth = useAuthenticationState();
  const isAuthenticated = auth.status === 'authenticated';
  const profile = useProfile(isAuthenticated);
  const creatorMode = useCreatorModeMutation();
  const [logoutError, setLogoutError] = useState('');
  const [modeError, setModeError] = useState('');

  async function signOut() {
    setLogoutError('');
    try {
      await logout();
    } catch (cause) {
      setLogoutError(cause instanceof Error ? cause.message : 'Signed out locally.');
    } finally {
      setVisitorMode(false);
      router.replace('/(auth)');
    }
  }

  function openAuth(path: '/(auth)/account-type' | '/(auth)/login') {
    setVisitorMode(false);
    router.replace(path);
  }

  function toggleCreatorMode(enable: boolean) {
    setModeError('');
    creatorMode.mutate(
      { enable },
      {
        onError: (cause) =>
          setModeError(
            cause instanceof ApiError ? cause.message : 'Could not update creator mode.',
          ),
      },
    );
  }

  if (!isAuthenticated) {
    return (
      <Screen>
        <Heading>Visitor mode</Heading>
        <Body>
          Sign in or create an account to follow creators, like or comment on posts, manage
          subscriptions, or become a creator.
        </Body>
        <Button label="Create an account" onPress={() => openAuth('/(auth)/account-type')} />
        <Button label="Sign in" variant="secondary" onPress={() => openAuth('/(auth)/login')} />
      </Screen>
    );
  }

  if (profile.isLoading)
    return (
      <Screen>
        <LoadingState label="Loading your profile" />
      </Screen>
    );
  if (profile.isError || !profile.data)
    return (
      <Screen>
        <ErrorState
          message={profile.error?.message ?? 'Profile unavailable.'}
          onRetry={() => void profile.refetch()}
        />
      </Screen>
    );

  const isCreator = profile.data.role === 'creator';

  return (
    <Screen>
      <View style={styles.heading}>
        <Text style={styles.title}>Your profile</Text>
      </View>
      <Card style={styles.profileCard}>
        <Avatar name={profile.data.name} uri={profile.data.profilePicture} size={88} />
        <View style={styles.profileInfo}>
          <Text style={styles.name}>{profile.data.name}</Text>
          <Text style={styles.email}>{profile.data.email}</Text>
          <Text style={styles.role}>
            {profile.data.role[0].toUpperCase() + profile.data.role.slice(1)} account
          </Text>
          {profile.data.bio ? <Text style={styles.bio}>{profile.data.bio}</Text> : null}
        </View>
        <Link
          href={isCreator ? '/(subscriber)/profile/creator-edit' : '/(subscriber)/profile/edit'}
          asChild
        >
          <Pressable accessibilityRole="link" style={styles.edit}>
            <Text style={styles.editText}>Edit profile</Text>
          </Pressable>
        </Link>
      </Card>
      {profile.data.createdAt ? (
        <Text style={styles.email}>
          Member since {new Date(profile.data.createdAt).toLocaleDateString()}
        </Text>
      ) : null}
      {isCreator && profile.data.creatorStats ? (
        <Card style={styles.stats}>
          <Stat label="Published posts" value={profile.data.creatorStats.publishedPostCount} />
          <Stat label="Followers" value={profile.data.creatorStats.followerCount} />
        </Card>
      ) : null}
      {profile.data.role === 'subscriber' && profile.data.subscriberStats ? (
        <Card style={styles.stats}>
          <Stat
            label="Active subscriptions"
            value={profile.data.subscriberStats.activeSubscriptionCount}
          />
          <Stat
            label="Followed creators"
            value={profile.data.subscriberStats.followedCreatorCount}
          />
        </Card>
      ) : null}

      <Card style={styles.modeCard}>
        <View style={styles.modeCopy}>
          <Text style={styles.menuTitle}>Creator mode</Text>
          <Text style={styles.menuDetail}>
            {isCreator
              ? 'Switch off to browse strictly as a subscriber.'
              : 'Switch on to publish posts, offer plans, and view analytics.'}
          </Text>
        </View>
        <Switch
          accessibilityLabel="Creator mode"
          disabled={creatorMode.isPending}
          value={isCreator}
          onValueChange={toggleCreatorMode}
          trackColor={{ false: colors.border, true: colors.primary }}
        />
      </Card>
      {modeError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {modeError}
        </Text>
      ) : null}

      <Text style={styles.section}>Your CreatorHub</Text>
      <Card style={styles.menu}>
        {isCreator ? (
          <>
            <MenuLink
              href="/(subscriber)/profile/dashboard"
              title="Creator dashboard"
              detail="Views, likes, comments, and subscriber stats"
            />
            <View style={styles.rule} />
            <MenuLink
              href="/(subscriber)/profile/plans"
              title="Membership plans"
              detail="Manage prices, benefits, and availability"
            />
            <View style={styles.rule} />
          </>
        ) : null}
        {!isCreator && (
          <>
            <MenuLink
              href="/(tabs)/subscriptions"
              title="Memberships"
              detail="Manage your creator subscriptions"
            />
            <View style={styles.rule} />
          </>
        )}
        <MenuLink
          href="/(subscriber)/profile/payments"
          title="Payment history"
          detail="Review and verify mobile money payments"
        />
        <View style={styles.rule} />
        <MenuLink
          href="/(subscriber)/profile/saved"
          title="Saved content"
          detail="Posts you bookmarked"
        />
        <View style={styles.rule} />
        <MenuLink
          href="/(subscriber)/profile/settings"
          title="Account settings"
          detail="Preferences and account details"
        />
      </Card>
      {logoutError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {logoutError}
        </Text>
      ) : null}
      <Button label="Sign out" variant="secondary" onPress={signOut} />
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

type ProfileHref =
  | '/(tabs)/subscriptions'
  | '/(subscriber)/profile/saved'
  | '/(subscriber)/profile/settings'
  | '/(subscriber)/profile/plans'
  | '/(subscriber)/profile/dashboard'
  | '/(subscriber)/profile/payments';

function MenuLink({ href, title, detail }: { href: ProfileHref; title: string; detail: string }) {
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" style={styles.menuLink}>
        <View style={styles.menuCopy}>
          <Text style={styles.menuTitle}>{title}</Text>
          <Text style={styles.menuDetail}>{detail}</Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: colors.text, fontSize: 27, lineHeight: 33, fontWeight: '700' },
  profileCard: { alignItems: 'center', gap: 14 },
  profileInfo: { alignItems: 'center', gap: 5 },
  bio: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  stats: { flexDirection: 'row', justifyContent: 'space-around' },
  stat: { alignItems: 'center', gap: 4, paddingVertical: 6 },
  statValue: { color: colors.text, fontSize: 18, fontWeight: '700' },
  statLabel: { color: colors.textMuted, fontSize: 12 },
  modeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  modeCopy: { flex: 1, gap: 4 },
  name: { color: colors.text, fontSize: 17, fontWeight: '700' },
  email: { color: colors.textMuted, fontSize: 13 },
  role: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  edit: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 7 },
  editText: { color: colors.primary, fontWeight: '700' },
  section: { color: colors.text, fontSize: 17, fontWeight: '700' },
  menu: { paddingHorizontal: 16, paddingVertical: 4, gap: 0 },
  menuLink: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  menuCopy: { gap: 4, flex: 1, paddingRight: 8 },
  menuTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  menuDetail: { color: colors.textMuted, fontSize: 12 },
  chevron: { fontSize: 24, color: colors.textMuted },
  rule: { height: 1, backgroundColor: colors.border },
  error: { color: colors.danger, fontSize: 13 },
});
