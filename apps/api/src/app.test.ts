import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from './app';
import { signToken } from './lib/jwt';
import { getDatabaseErrorCode } from './middleware/error-handler';

vi.mock('./lib/session', () => ({
  currentUser: async (id: string) => ({ id, role: 'subscriber' }),
}));
const app = createApp();

describe('API base', () => {
  it('answers the health check', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('validates feed pagination before querying posts', async () => {
    const res = await request(app).get('/feed?limit=not-a-number');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects invalid registration data before touching the database', async () => {
    const res = await request(app).post('/auth/register').send({ email: 'nope', password: '1' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects public Admin registration', async () => {
    const res = await request(app).post('/auth/register').send({
      name: 'Admin',
      email: 'admin@example.com',
      password: 'long-password',
      role: 'admin',
    });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('requires an explicit Subscriber or Creator role at registration', async () => {
    const res = await request(app).post('/auth/register').send({
      name: 'User',
      email: 'user@example.com',
      password: 'long-password',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires a token on protected routes', async () => {
    const res = await request(app).get('/users/me');
    expect(res.status).toBe(401);
  });

  it('protects profile updates and rejects role changes before database access', async () => {
    const token = signToken({ id: 'subscriber-id', role: 'subscriber' });
    const anonymous = await request(app).patch('/users/me').send({ name: 'Changed' });
    expect(anonymous.status).toBe(401);
    const roleChange = await request(app)
      .patch('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ role: 'admin' });
    expect(roleChange.status).toBe(400);
    expect(roleChange.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('validates public profile identifiers', async () => {
    const res = await request(app).get('/users/not-a-uuid');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('keeps admin routes away from non-admins', async () => {
    const unauthenticated = await request(app).get('/admin/dashboard');
    expect(unauthenticated.status).toBe(401);

    const token = signToken({ id: 'subscriber-id', role: 'subscriber' });
    const authenticated = await request(app)
      .get('/admin/dashboard')
      .set('Authorization', `Bearer ${token}`);
    expect(authenticated.status).toBe(403);
  });
});

describe('database error classification', () => {
  it('recognizes PostgreSQL errors wrapped by Drizzle', () => {
    const driverError = Object.assign(new Error('password authentication failed'), {
      code: '28P01',
    });
    const drizzleError = Object.assign(new Error('Failed query: select ... params: private-data'), {
      cause: driverError,
    });
    expect(getDatabaseErrorCode(drizzleError)).toBe('28P01');
  });

  it('recognizes database connection failures', () => {
    expect(
      getDatabaseErrorCode(
        Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' }),
      ),
    ).toBe('ECONNREFUSED');
  });

  it('does not classify unrelated errors as database failures', () => {
    expect(getDatabaseErrorCode(new Error('unexpected failure'))).toBeUndefined();
  });
});
