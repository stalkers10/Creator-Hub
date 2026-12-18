import { afterEach, describe, expect, it, vi } from 'vitest';

const brevoConfig = vi.hoisted(() => ({
  BREVO_API_KEY: 'test-api-key',
  BREVO_SENDER_EMAIL: 'no-reply@example.com',
  BREVO_SENDER_NAME: 'CreatorHub',
  PASSWORD_RESET_URL: 'contentplatform://reset-password',
}));

vi.mock('../config/env', () => ({ env: brevoConfig }));

import { EmailDeliveryError, sendPasswordResetEmail } from './email.service';

afterEach(() => vi.unstubAllGlobals());

describe('Brevo password reset email', () => {
  it('sends matching plain text and HTML content with the reset link', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const token = 'unit-test-reset-token';

    await sendPasswordResetEmail('subscriber@example.com', token);

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((options.headers as Record<string, string>)['api-key']).toBe('test-api-key');
    const body = JSON.parse(String(options.body)) as {
      to: { email: string }[];
      htmlContent: string;
      textContent: string;
    };
    expect(body.to[0]?.email).toBe('subscriber@example.com');
    expect(body.htmlContent).toContain(`contentplatform://reset-password?token=${token}`);
    expect(body.textContent).toContain(`contentplatform://reset-password?token=${token}`);
    expect(body.textContent).toContain('30 minutes');
  });

  it('returns only a safe provider error category when Brevo rejects the message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('provider detail', { status: 401 })),
    );
    await expect(sendPasswordResetEmail('subscriber@example.com', 'token')).rejects.toMatchObject<
      Partial<EmailDeliveryError>
    >({ reason: 'provider_rejected' });
  });

  it('does not try a send when Brevo configuration is incomplete', async () => {
    brevoConfig.BREVO_API_KEY = '';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(sendPasswordResetEmail('subscriber@example.com', 'token')).rejects.toMatchObject<
      Partial<EmailDeliveryError>
    >({ reason: 'not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
    brevoConfig.BREVO_API_KEY = 'test-api-key';
  });
});
