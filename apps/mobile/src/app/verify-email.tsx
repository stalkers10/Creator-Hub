import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Body, Heading } from '@/components/ui/typography';
import {
  getVerification,
  sendCode,
  verifyEmail,
  useAuthenticatedUser,
} from '@/features/auth/auth.service';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const user = useAuthenticatedUser().data;
  const status = useQuery({
    queryKey: ['verification', user?.id],
    queryFn: getVerification,
    enabled: !!user,
  });
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  async function perform(send: boolean) {
    setBusy(true);
    setMessage('');
    try {
      const result = await (send ? sendCode() : verifyEmail(code));
      if (result.verified) {
        setDone(true);
        void status.refetch();
      } else {
        setCode('');
        setMessage('Code sent. It expires in 10 minutes.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen>
      <Heading>Verify your email</Heading>
      <Body>{user?.email}</Body>
      {done || status.data?.verified ? (
        <Body>Email verified.</Body>
      ) : (
        <>
          <Button
            label="Send verification code"
            disabled={busy || status.isLoading}
            onPress={() => void perform(true)}
          />
          <TextField
            label="Six-digit code"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
          />
          <Button
            label="Verify email"
            disabled={busy || code.length !== 6}
            onPress={() => void perform(false)}
          />
          {message ? <Body>{message}</Body> : null}
        </>
      )}
      <Button
        label="Done"
        variant="secondary"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
      />
    </Screen>
  );
}
