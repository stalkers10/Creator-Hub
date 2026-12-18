import { useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ElementRef } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { ErrorMessage } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { Body, Heading } from '@/components/ui/typography';
import { resendVerificationCode, verifyEmail } from '@/features/auth/auth.service';
import { colors } from '@/theme/colors';

export default function VerifyEmailScreen() {
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const inputs = useRef<Array<ElementRef<typeof TextInput> | null>>([]);

  async function submit() {
    setError('');
    if (code.some((digit) => !digit)) return setError('Enter all six digits.');
    setLoading(true);
    try {
      await verifyEmail(email, code.join(''));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Unable to verify this email.');
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    setError('');
    try {
      await resendVerificationCode(email);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Unable to resend a code.');
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Heading>Verify your email</Heading>
        <Body>Enter the six-digit code sent to {email || 'your email address'}.</Body>
      </View>
      <View style={styles.codeRow}>
        {code.map((digit, index) => (
          <TextInput
            key={index}
            ref={(node) => {
              inputs.current[index] = node;
            }}
            accessibilityLabel={`Verification digit ${index + 1}`}
            accessibilityHint="Enter one digit"
            keyboardType="number-pad"
            maxLength={1}
            selectTextOnFocus
            value={digit}
            onChangeText={(value) => {
              const next = [...code];
              next[index] = value.replace(/\D/g, '').slice(-1);
              setCode(next);
              if (next[index] && index < 5) inputs.current[index + 1]?.focus();
            }}
            onKeyPress={({ nativeEvent }) => {
              if (nativeEvent.key === 'Backspace' && !digit && index > 0)
                inputs.current[index - 1]?.focus();
            }}
            style={styles.digit}
          />
        ))}
      </View>
      {error ? <ErrorMessage message={error} /> : null}
      <Button label="Verify email" loading={loading} onPress={submit} />
      <Button label="Resend code" variant="secondary" onPress={resend} />
      <Text style={styles.note}>
        Email verification has not been implemented by the API yet. No code has been sent.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 10, marginTop: 48 },
  codeRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginVertical: 18 },
  digit: {
    flex: 1,
    maxWidth: 50,
    height: 58,
    textAlign: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 22,
    fontWeight: '700',
  },
  note: { textAlign: 'center', color: colors.warning, fontSize: 13, lineHeight: 19 },
});
