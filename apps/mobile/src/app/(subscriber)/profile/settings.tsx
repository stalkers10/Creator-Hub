import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingState } from '@/components/subscriber/states';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import {
  changePassword,
  profileKeys,
  updatePreferences,
  useProfile,
} from '@/features/profile/profile.service';
import { colors } from '@/theme/colors';

export default function AccountSettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const profile = useProfile();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const preferences = useMutation({
    mutationFn: updatePreferences,
    onSuccess: (value) =>
      queryClient.setQueryData(profileKeys.me, (current: typeof profile.data) =>
        current ? { ...current, preferences: value } : current,
      ),
  });
  const password = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage('Your password has been changed.');
    },
  });

  if (profile.isLoading)
    return (
      <Screen>
        <LoadingState label="Loading account settings" />
      </Screen>
    );
  if (profile.isError || !profile.data)
    return (
      <Screen>
        <ErrorState
          message={profile.error?.message ?? 'Account settings unavailable.'}
          onRetry={() => void profile.refetch()}
        />
      </Screen>
    );

  const prefs = profile.data.preferences;
  function savePassword() {
    setPasswordMessage('');
    if (newPassword.length < 8) {
      setPasswordMessage('Use a password with at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage('The new passwords do not match.');
      return;
    }
    password.mutate({ currentPassword, newPassword });
  }

  return (
    <Screen>
      <Button
        label="Back"
        variant="text"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))}
      />
      <View style={styles.header}>
        <Heading>Account settings</Heading>
        <Body>Manage your account details and security.</Body>
      </View>
      <Button
        label="Verify email"
        variant="secondary"
        onPress={() => router.push('/verify-email')}
      />
      <Card style={styles.card}>
        <View style={styles.account}>
          <Text style={styles.label}>Account type</Text>
          <Text style={styles.value}>
            {profile.data.role[0].toUpperCase() + profile.data.role.slice(1)}
          </Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.account}>
          <Text style={styles.label}>Email address</Text>
          <Text style={styles.value}>{profile.data.email}</Text>
        </View>
      </Card>
      <Heading>Notifications</Heading>
      <Card style={styles.card}>
        <SettingRow
          label="Push notifications"
          value={prefs.pushNotifications}
          disabled={preferences.isPending}
          onChange={(pushNotifications) => preferences.mutate({ pushNotifications })}
        />
        <View style={styles.divider} />
        <SettingRow
          label="Email updates"
          value={prefs.emailUpdates}
          disabled={preferences.isPending}
          onChange={(emailUpdates) => preferences.mutate({ emailUpdates })}
        />
      </Card>
      {preferences.isError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {preferences.error instanceof ApiError
            ? preferences.error.message
            : 'Could not save notification preferences.'}
        </Text>
      ) : null}
      <Heading>Change password</Heading>
      <TextField
        label="Current password"
        value={currentPassword}
        onChangeText={setCurrentPassword}
        passwordToggle
        secureTextEntry
        autoComplete="current-password"
      />
      <TextField
        label="New password"
        value={newPassword}
        onChangeText={setNewPassword}
        passwordToggle
        secureTextEntry
        autoComplete="new-password"
      />
      <TextField
        label="Confirm new password"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        passwordToggle
        secureTextEntry
        autoComplete="new-password"
      />
      {passwordMessage || password.isError ? (
        <Text accessibilityRole="alert" style={password.isError ? styles.error : styles.success}>
          {password.isError
            ? password.error instanceof ApiError
              ? password.error.message
              : 'Could not change your password.'
            : passwordMessage}
        </Text>
      ) : null}
      <Button
        label="Update password"
        loading={password.isPending}
        disabled={!currentPassword || !newPassword || !confirmPassword}
        onPress={savePassword}
      />
      <Text style={styles.note}>
        A successful password change updates your credentials on the server. Other signed-in
        sessions remain valid until their JWTs expire.
      </Text>
    </Screen>
  );
}

function SettingRow({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        disabled={disabled}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.primary }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8 },
  card: { paddingVertical: 4, gap: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 58,
  },
  account: { minHeight: 54, justifyContent: 'center', gap: 4 },
  label: { color: colors.text, fontWeight: '600' },
  value: { color: colors.textMuted, fontSize: 13 },
  divider: { height: 1, backgroundColor: colors.border },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  error: { color: colors.danger },
  success: { color: colors.success },
});
