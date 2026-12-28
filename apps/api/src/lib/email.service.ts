import { env } from '../config/env';

export class EmailDeliveryError extends Error {
  constructor(public readonly reason: 'not_configured' | 'provider_rejected' | 'network_error') {
    super('Password reset email delivery failed');
    this.name = 'EmailDeliveryError';
  }
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character] ?? character,
  );
}

/** Sends a reset email through Brevo. Never logs recipient addresses or reset tokens. */
export async function sendPasswordResetEmail(recipient: string, token: string): Promise<void> {
  const resetUrl = new URL(env.PASSWORD_RESET_URL);
  resetUrl.searchParams.set('token', token);
  const link = resetUrl.toString();
  return sendEmail(
    recipient,
    'Reset your CreatorHub password',
    `<h1>Reset your CreatorHub password</h1><p>We received a request to reset your password.</p><p><a href="${escapeHtml(link)}">Choose a new password</a></p><p>This link expires in 30 minutes. If you did not request this, you can ignore this email.</p>`,
    `We received a request to reset your CreatorHub password. Open this link to choose a new password: ${link}\n\nThis link expires in 30 minutes. If you did not request this, you can ignore this email.`,
  );
}

export function sendVerificationEmail(recipient: string, code: string) {
  const message = `Your CreatorHub verification code is ${code}. It expires in 10 minutes.`;
  return sendEmail(recipient, 'Verify your CreatorHub email', `<p>${message}</p>`, message);
}
async function sendEmail(
  recipient: string,
  subject: string,
  htmlContent: string,
  textContent: string,
) {
  const { BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME } = env;
  if (!BREVO_API_KEY || !BREVO_SENDER_EMAIL || !BREVO_SENDER_NAME) {
    throw new EmailDeliveryError('not_configured');
  }

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'api-key': BREVO_API_KEY,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: BREVO_SENDER_NAME, email: BREVO_SENDER_EMAIL },
      to: [{ email: recipient }],
      subject,
      htmlContent,
      textContent,
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {
    throw new EmailDeliveryError('network_error');
  });

  if (!response.ok) throw new EmailDeliveryError('provider_rejected');
}
