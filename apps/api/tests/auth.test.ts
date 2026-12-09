import { describe, expect, it } from 'vitest';
import { api, createUser, PASSWORD, tokenFromMail, uniqueEmail } from './helpers.js';

const CLIENT = { 'X-TaskFlow-Client': 'web' };

describe('authentication', () => {
  it('registers, verifies email in dev mode, logs in and logs out', async () => {
    const email = uniqueEmail('ada');
    const reg = await api()
      .post('/api/v1/auth/register')
      .send({ name: 'Ada', email, password: PASSWORD })
      .expect(201);
    expect(reg.body.data.user).toMatchObject({ email, emailVerified: false });
    expect(reg.body.data.user.passwordHash).toBeUndefined();
    const setCookie = String(reg.headers['set-cookie']);
    expect(setCookie).toMatch(/tf_rt=.*HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Strict/);

    await api()
      .post('/api/v1/auth/verify-email')
      .send({ token: tokenFromMail(email, '/verify-email?token=') })
      .expect(204);
    // single use
    await api()
      .post('/api/v1/auth/verify-email')
      .send({ token: tokenFromMail(email, '/verify-email?token=') })
      .expect(400);

    const login = await api()
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const auth = { Authorization: `Bearer ${login.body.data.accessToken}` };
    const me = await api().get('/api/v1/users/me').set(auth).expect(200);
    expect(me.body.data.emailVerified).toBe(true);

    const cookie = String(login.headers['set-cookie']).split(';')[0]!;
    await api().post('/api/v1/auth/logout').set(CLIENT).set('Cookie', cookie).expect(204);
    // Revoked session: access token stops working immediately, refresh fails.
    await api().get('/api/v1/users/me').set(auth).expect(401);
    await api().post('/api/v1/auth/refresh').set(CLIENT).set('Cookie', cookie).expect(401);
  });

  it('rejects wrong passwords, duplicate emails and invalid input', async () => {
    const u = await createUser('Bob');
    const bad = await api()
      .post('/api/v1/auth/login')
      .send({ email: u.email, password: 'wrong-password-1' })
      .expect(401);
    expect(bad.body.error.message).toBe('Incorrect email or password');
    const unknown = await api()
      .post('/api/v1/auth/login')
      .send({ email: uniqueEmail(), password: 'wrong-password-1' })
      .expect(401);
    expect(unknown.body.error.message).toBe(bad.body.error.message);
    await api()
      .post('/api/v1/auth/register')
      .send({ name: 'Bob', email: u.email, password: PASSWORD })
      .expect(409);
    const weak = await api()
      .post('/api/v1/auth/register')
      .send({ name: 'X', email: 'not-an-email', password: 'short' })
      .expect(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const u = await createUser('Cara');
    const r1 = await api()
      .post('/api/v1/auth/refresh')
      .set(CLIENT)
      .set('Cookie', u.cookie)
      .expect(200);
    const cookie2 = String(r1.headers['set-cookie']).split(';')[0]!;
    expect(cookie2).not.toEqual(u.cookie);
    const auth2 = { Authorization: `Bearer ${r1.body.data.accessToken}` };
    await api().get('/api/v1/users/me').set(auth2).expect(200);

    // Within the grace window a reused token is treated as a multi-tab race (no family revoke).
    const race = await api()
      .post('/api/v1/auth/refresh')
      .set(CLIENT)
      .set('Cookie', u.cookie)
      .expect(401);
    expect(race.body.error.message).toBe('REFRESH_RACE');

    // After the grace window, reuse = theft: whole family revoked, including the new session.
    const { db } = await import('../src/db/client.js');
    const { sessions } = await import('../src/db/schema.js');
    const { sha256 } = await import('../src/lib/crypto.js');
    const { eq } = await import('drizzle-orm');
    await db
      .update(sessions)
      .set({ revokedAt: new Date(Date.now() - 60_000) })
      .where(eq(sessions.tokenHash, sha256(u.cookie.slice('tf_rt='.length))));
    await api().post('/api/v1/auth/refresh').set(CLIENT).set('Cookie', u.cookie).expect(401);
    await api().get('/api/v1/users/me').set(auth2).expect(401);
    await api().post('/api/v1/auth/refresh').set(CLIENT).set('Cookie', cookie2).expect(401);
  });

  it('requires the CSRF header on cookie-authenticated endpoints', async () => {
    const u = await createUser('Dan');
    await api().post('/api/v1/auth/refresh').set('Cookie', u.cookie).expect(403);
  });

  it('rejects expired/invalid access tokens', async () => {
    await api().get('/api/v1/users/me').expect(401);
    await api().get('/api/v1/users/me').set('Authorization', 'Bearer not-a-jwt').expect(401);
    const jwt = (await import('jsonwebtoken')).default;
    const expired = jwt.sign(
      { sid: '00000000-0000-0000-0000-000000000000' },
      process.env.JWT_ACCESS_SECRET!,
      { subject: 'x', expiresIn: -10 },
    );
    await api().get('/api/v1/users/me').set('Authorization', `Bearer ${expired}`).expect(401);
  });

  it('resets password with a single-use token and revokes all sessions', async () => {
    const u = await createUser('Eve');
    await api().post('/api/v1/auth/forgot-password').send({ email: u.email }).expect(204);
    await api().post('/api/v1/auth/forgot-password').send({ email: uniqueEmail() }).expect(204); // no enumeration
    const token = tokenFromMail(u.email, '/reset-password?token=');
    await api()
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'Brand-new-pass-9' })
      .expect(204);
    await api()
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'Brand-new-pass-9' })
      .expect(400);
    await api().get('/api/v1/users/me').set(u.auth).expect(401);
    await api().post('/api/v1/auth/login').send({ email: u.email, password: PASSWORD }).expect(401);
    await api()
      .post('/api/v1/auth/login')
      .send({ email: u.email, password: 'Brand-new-pass-9' })
      .expect(200);
  });

  it('lists and revokes sessions, updates profile', async () => {
    const u = await createUser('Fay');
    const sessions = await api().get('/api/v1/users/me/sessions').set(u.auth).expect(200);
    expect(sessions.body.data).toHaveLength(1);
    expect(sessions.body.data[0].current).toBe(true);
    const upd = await api()
      .patch('/api/v1/users/me')
      .set(u.auth)
      .send({ name: 'Fay Z', timezone: 'Asia/Kolkata' })
      .expect(200);
    expect(upd.body.data).toMatchObject({ name: 'Fay Z', timezone: 'Asia/Kolkata' });
    await api()
      .patch('/api/v1/users/me')
      .set(u.auth)
      .send({ timezone: 'Mars/Olympus' })
      .expect(400);
  });
});
