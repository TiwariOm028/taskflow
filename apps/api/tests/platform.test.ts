import { describe, expect, it } from 'vitest';
import { extractMentionIds } from '@taskflow/shared';
import { api, createUser, PASSWORD } from './helpers.js';
import { registry } from '../src/lib/route.js';
import { env } from '../src/config/env.js';

describe('platform', () => {
  it('health and readiness', async () => {
    expect((await api().get('/health').expect(200)).body.status).toBe('ok');
    expect((await api().get('/ready').expect(200)).body.db).toBe('ok');
  });

  it('OpenAPI documents every registered route', async () => {
    const spec = (await api().get('/api/v1/openapi.json').expect(200)).body;
    for (const r of registry) {
      const path = `/api/v1${r.path.replace(/:(\w+)/g, '{$1}')}`;
      expect(spec.paths[path]?.[r.method], `${r.method} ${path}`).toBeDefined();
    }
    expect(registry.length).toBeGreaterThan(60);
  });

  it('returns safe errors and security headers', async () => {
    const res = await api().get('/api/v1/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    await api()
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad json')
      .expect(400);
  });

  it('rate-limits login attempts', async () => {
    const u = await createUser('Rita');
    env.RATE_LIMIT_DISABLED = 'false';
    try {
      let limited = false;
      for (let i = 0; i < 25 && !limited; i++) {
        const r = await api()
          .post('/api/v1/auth/login')
          .send({ email: u.email, password: 'wrong-password-1' });
        limited = r.status === 429;
      }
      expect(limited).toBe(true);
      const blocked = await api()
        .post('/api/v1/auth/login')
        .send({ email: u.email, password: PASSWORD });
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('RATE_LIMITED');
    } finally {
      env.RATE_LIMIT_DISABLED = 'true';
    }
  });

  it('parses @mentions', () => {
    const id = '7f0c1a5e-6a8e-4c8a-9a4b-1c2d3e4f5a6b';
    expect(extractMentionIds(`hi @[Ann Lee](${id}) and again @[Ann](${id}) @not`)).toEqual([id]);
  });
});
