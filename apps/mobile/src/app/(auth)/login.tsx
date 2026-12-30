import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { ErrorMessage } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import { login } from '@/features/auth/auth.service';

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit() {
    setError('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (!password) return setError('Enter your password.');
    setLoading(true);
    try {
      const result = await login({ email: email.trim().toLowerCase(), password });
      router.replace(result.user.role === 'admin' ? '/restricted' : '/(tabs)');
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : 'Unable to sign in. Check your connection and try again.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <Button label="Back" variant="text" onPress={() => router.replace('/(auth)')} />
      <View style={styles.header}>
        <Heading>Your people. Your inspiration.</Heading>
        <Body>Log in to pick up where you left off.</Body>
      </View>
      <View style={styles.form}>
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
          placeholder="Enter your password"
          passwordToggle
          textContentType="password"
          autoComplete="current-password"
          value={password}
          onChangeText={setPassword}
          returnKeyType="done"
          onSubmitEditing={submit}
        />
        <Link href="/(auth)/forgot-password" style={styles.forgot}>
          Forgot password?
        </Link>
        {error ? <ErrorMessage message={error} /> : null}
        <Button label="Log in" style={styles.authAction} loading={loading} onPress={submit} />
      </View>
      <View style={styles.footer}>
        <Body>New to CreatorHub?</Body>
        <Link href="/(auth)/account-type" style={styles.link}>
          Create an account
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  authAction: { backgroundColor: '#B83260' },
  header: { gap: 10, marginTop: 35 },
  form: { gap: 18, marginTop: 10 },
  forgot: { alignSelf: 'flex-end', color: '#7047EB', fontSize: 14, fontWeight: '600', padding: 6 },
  footer: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 'auto' },
  link: { color: '#7047EB', fontSize: 15, fontWeight: '700' },
});
