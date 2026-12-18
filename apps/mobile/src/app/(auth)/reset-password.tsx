import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { ErrorMessage } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import { resetPassword } from '@/features/auth/auth.service';
import { colors } from '@/theme/colors';

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const token = Array.isArray(params.token) ? (params.token[0] ?? '') : (params.token ?? '');
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [complete, setComplete] = useState(false);

  async function submit() {
    setError('');
    if (!token) return setError('This reset link is incomplete. Request a new one.');
    if (password.length < 8) return setError('Use a password with at least 8 characters.');
    if (new TextEncoder().encode(password).byteLength > 72)
      return setError('Password must be 72 bytes or fewer.');
    if (password !== confirmPassword) return setError('Your passwords do not match.');

    setLoading(true);
    try {
      await resetPassword(token, password);
      setComplete(true);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'INVALID_RESET_TOKEN') {
        setError('This reset link is invalid or expired. Request a new one.');
      } else if (cause instanceof ApiError) {
        setError(cause.message);
      } else {
        setError('Unable to reset your password right now. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      {complete ? (
        <View style={styles.notice}>
          <Heading>Password updated</Heading>
          <Body>Your password has been changed. Sign in with your new password.</Body>
          <Button label="Back to sign in" onPress={() => router.replace('/(auth)/login')} />
        </View>
      ) : (
        <>
          <View style={styles.header}>
            <Heading>Create a new password</Heading>
            <Body>Choose a password with at least 8 characters.</Body>
          </View>
          <View style={styles.form}>
            <TextField
              label="New password"
              placeholder="At least 8 characters"
              passwordToggle
              textContentType="newPassword"
              autoComplete="new-password"
              value={password}
              onChangeText={setPassword}
              returnKeyType="next"
            />
            <TextField
              label="Confirm new password"
              placeholder="Enter the password again"
              passwordToggle
              textContentType="newPassword"
              autoComplete="new-password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              returnKeyType="done"
              onSubmitEditing={submit}
            />
            {error ? <ErrorMessage message={error} /> : null}
            <Button label="Update password" loading={loading} onPress={submit} />
          </View>
        </>
      )}
      {!complete ? (
        <Link href="/(auth)/forgot-password" style={styles.link}>
          Request a new reset link
        </Link>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 10, marginTop: 35 },
  form: { gap: 16, marginTop: 12 },
  notice: { gap: 16, padding: 18, borderRadius: 14, backgroundColor: colors.secondary },
  link: {
    textAlign: 'center',
    color: colors.primary,
    fontWeight: '700',
    marginTop: 'auto',
    padding: 12,
  },
});
