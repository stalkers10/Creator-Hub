import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { ErrorMessage } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import { forgotPassword } from '@/features/auth/auth.service';
import { colors } from '@/theme/colors';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [complete, setComplete] = useState(false);

  async function submit() {
    setError('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    setLoading(true);
    try {
      await forgotPassword(email.trim().toLowerCase());
      setComplete(true);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Unable to request a reset right now.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Heading>Forgot your password?</Heading>
        <Body>Enter your email and we’ll help you get back into your account.</Body>
      </View>
      {complete ? (
        <View style={styles.notice}>
          <Body>
            If an account exists, password reset instructions will be sent if email delivery is
            available.
          </Body>
        </View>
      ) : (
        <View style={styles.form}>
          <TextField
            label="Email address"
            placeholder="you@example.com"
            keyboardType="email-address"
            textContentType="emailAddress"
            value={email}
            onChangeText={setEmail}
          />
          {error ? <ErrorMessage message={error} /> : null}
          <Button label="Send reset instructions" loading={loading} onPress={submit} />
        </View>
      )}
      <Link href="/(auth)/login" style={styles.link}>
        Back to sign in
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 10, marginTop: 40 },
  form: { gap: 18, marginTop: 12 },
  notice: { padding: 16, borderRadius: 14, backgroundColor: colors.secondary },
  link: {
    textAlign: 'center',
    color: colors.primary,
    fontWeight: '700',
    marginTop: 'auto',
    padding: 12,
  },
});
