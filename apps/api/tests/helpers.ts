import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { devMailer } from '../src/lib/mailer.js';

export const app = createApp();
export const api = () => request(app);
export const PASSWORD = 'Sup3r-secret-pass';

export const uniqueEmail = (prefix = 'user') =>
  `${prefix}-${randomBytes(4).toString('hex')}@example.com`;

/** Most recent token in a dev-outbox email to `to` whose link contains `path`. */
export function tokenFromMail(to: string, path: string) {
  const mail = devMailer.outbox.find((m) => m.to === to && m.text.includes(path));
  const match = mail?.text.match(new RegExp(`${path.replace('?', '\\?')}([A-Za-z0-9_-]+)`));
  if (!match) throw new Error(`No email with ${path} for ${to}`);
  return match[1]!;
}

export interface TestUser {
  id: string;
  email: string;
  name: string;
  token: string;
  cookie: string;
  auth: { Authorization: string };
}

export async function createUser(
  name = 'Test User',
  opts: { verify?: boolean; email?: string } = {},
): Promise<TestUser> {
  const email = opts.email ?? uniqueEmail(name.split(' ')[0]!.toLowerCase());
  const res = await api()
    .post('/api/v1/auth/register')
    .send({ name, email, password: PASSWORD })
    .expect(201);
  if (opts.verify !== false) {
    await api()
      .post('/api/v1/auth/verify-email')
      .send({ token: tokenFromMail(email, '/verify-email?token=') })
      .expect(204);
  }
  const cookie = ([] as string[])
    .concat(res.headers['set-cookie'] ?? [])
    .find((c) => c.startsWith('tf_rt='))!;
  return {
    id: res.body.data.user.id,
    email,
    name,
    token: res.body.data.accessToken,
    cookie: cookie.split(';')[0]!,
    auth: { Authorization: `Bearer ${res.body.data.accessToken}` },
  };
}

export async function createWorkspace(owner: TestUser, name = 'Acme') {
  const res = await api().post('/api/v1/workspaces').set(owner.auth).send({ name }).expect(201);
  return res.body.data.id as string;
}

/** Invites `user` to `workspaceId` and accepts. */
export async function addMember(
  owner: TestUser,
  workspaceId: string,
  user: TestUser,
  role: 'MANAGER' | 'MEMBER' = 'MEMBER',
) {
  await api()
    .post(`/api/v1/workspaces/${workspaceId}/invitations`)
    .set(owner.auth)
    .send({ email: user.email, role })
    .expect(201);
  const token = tokenFromMail(user.email, '/invite/');
  await api().post(`/api/v1/invitations/${token}/accept`).set(user.auth).expect(200);
  return token;
}

export async function createProject(
  user: TestUser,
  workspaceId: string,
  body: Record<string, unknown> = {},
) {
  const key =
    body.key ??
    `P${randomBytes(2)
      .toString('hex')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, 'X')}`;
  const res = await api()
    .post(`/api/v1/workspaces/${workspaceId}/projects`)
    .set(user.auth)
    .send({ name: 'Website', key, ...body })
    .expect(201);
  return res.body.data as { id: string; key: string; workspaceId: string };
}

export async function createTask(
  user: TestUser,
  projectId: string,
  body: Record<string, unknown> = {},
) {
  const res = await api()
    .post(`/api/v1/projects/${projectId}/tasks`)
    .set(user.auth)
    .send({ title: 'A task', ...body })
    .expect(201);
  return res.body.data as { id: string; number: number; status: string; position: number };
}
