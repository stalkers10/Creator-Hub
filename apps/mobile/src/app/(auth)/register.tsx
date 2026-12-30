import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { ErrorMessage } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import { register } from '@/features/auth/auth.service';
import type { AccountRole } from '@content-platform/shared';

export default function RegisterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string }>();
  const role: 'subscriber' | 'creator' = params.role === 'creator' ? 'creator' : 'subscriber';
  const roleLabel = role === 'creator' ? 'Creator' : 'Subscriber';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit() {
    setError('');
    if (!name.trim()) return setError('Enter your name.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (password.length < 8) return setError('Use a password with at least 8 characters.');
    const passwordBytes = Array.from(password).reduce((count, character) => {
      const code = character.codePointAt(0) ?? 0;
      return count + (code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4);
    }, 0);
    if (passwordBytes > 72) return setError('Password must be 72 bytes or fewer.');
    if (password !== confirmPassword) return setError('Your passwords do not match.');
    setLoading(true);
    try {
      const result = await register({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        role,
      });
      router.replace(
        `/registration-success?role=${result.user.role as AccountRole}&email=${encodeURIComponent(result.user.email)}`,
      );
    } catch (cause) {
      if (!(cause instanceof ApiError)) {
        setError('Unable to create your account right now. Please try again.');
      } else if (cause.code === 'CONFLICT' || cause.status === 409) {
        setError(
          'An account with this email already exists. Sign in or use a different email address.',
        );
      } else if (cause.code === 'VALIDATION_ERROR') {
        setError(validationMessage(cause.details) ?? cause.message);
      } else if (cause.code === 'NETWORK_ERROR') {
        setError(cause.message);
      } else if (cause.code === 'CONFIGURATION_ERROR' || cause.code === 'CLIENT_STORAGE_ERROR') {
        setError(cause.message);
      } else if (cause.code === 'DATABASE_ERROR') {
        setError('Account services are temporarily unavailable. Please try again later.');
      } else if (cause.status >= 500 || cause.code === 'INTERNAL_ERROR') {
        setError('CreatorHub could not create your account right now. Please try again later.');
      } else {
        setError(cause.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <Button label="Back" variant="text" onPress={() => router.replace('/(auth)/account-type')} />
      <View style={styles.header}>
        <Heading>Your next chapter starts here.</Heading>
        <Body>Join CreatorHub as a {roleLabel}.</Body>
      </View>
      <View style={styles.form}>
        <TextField
          label="Full name"
          placeholder="Your name"
          textContentType="name"
          autoComplete="name"
          autoCapitalize="words"
          value={name}
          onChangeText={setName}
          returnKeyType="next"
        />
        <TextField
          label="Email address"
          placeholder="you@example.com"
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          value={email}
          onChangeText={setEmail}
          returnKeyType="next"
        />
        <TextField
          label="Password"
          placeholder="At least 8 characters"
          passwordToggle
          textContentType="newPassword"
          autoComplete="new-password"
          value={password}
          onChangeText={setPassword}
          returnKeyType="next"
        />
        <TextField
          label="Confirm password"
          placeholder="Enter your password again"
          passwordToggle
          textContentType="newPassword"
          autoComplete="new-password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          returnKeyType="done"
          onSubmitEditing={submit}
        />
        {error ? <ErrorMessage message={error} /> : null}
        <Button label={`Create ${roleLabel} account`} loading={loading} onPress={submit} />
      </View>
      <View style={styles.footer}>
        <Body>Already have an account?</Body>
        <Link href="/(auth)/login" style={styles.link}>
          Sign in
        </Link>
      </View>
    </Screen>
  );
}

function validationMessage(details: unknown): string | undefined {
  if (!details || typeof details !== 'object') return undefined;
  const record = details as Record<string, unknown>;
  const flattened =
    record.fieldErrors && typeof record.fieldErrors === 'object'
      ? (record.fieldErrors as Record<string, unknown>)
      : record;
  if (!flattened || typeof flattened !== 'object') return undefined;
  const first = Object.values(flattened)
    .flat()
    .find((item): item is string => typeof item === 'string');
  return first;
}

const styles = StyleSheet.create({
  header: { gap: 10, marginTop: 15 },
  form: { gap: 16 },
  footer: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 'auto' },
  link: { color: '#7047EB', fontSize: 15, fontWeight: '700' },
});
