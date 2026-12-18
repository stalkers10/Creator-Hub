import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createPasswordResetRateLimit } from './password-reset-rate-limit';

describe('password reset rate limit', () => {
  it('limits by client address and returns a retry interval', async () => {
    const app = express();
    app.post(
      '/forgot-password',
      createPasswordResetRateLimit({ windowMs: 60_000, maxRequests: 2 }),
      (_req, res) => {
        res.status(200).json({ message: 'generic' });
      },
    );

    expect((await request(app).post('/forgot-password')).status).toBe(200);
    expect((await request(app).post('/forgot-password')).status).toBe(200);
    const limited = await request(app).post('/forgot-password');
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
