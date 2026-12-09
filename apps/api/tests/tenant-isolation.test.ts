import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import {
  addMember,
  api,
  app,
  createProject,
  createTask,
  createUser,
  createWorkspace,
  type TestUser,
} from './helpers.js';
import { createSocketServer } from '../src/realtime/socket.js';

/** Workspace A (alice + amy) vs workspace B (bob). Bob must never see or touch A's data. */
let alice: TestUser, amy: TestUser, bob: TestUser;
let wsA: string, wsB: string;
let projectA: { id: string },
  taskA: { id: string },
  commentA: string,
  attachmentA: string,
  labelA: string;

beforeAll(async () => {
  alice = await createUser('Alice');
  amy = await createUser('Amy');
  bob = await createUser('Bob');
  wsA = await createWorkspace(alice, 'Alpha');
  wsB = await createWorkspace(bob, 'Beta');
  await addMember(alice, wsA, amy);
  projectA = await createProject(alice, wsA, { key: 'AAA' });
  taskA = await createTask(alice, projectA.id, { title: 'Secret' });
  commentA = (
    await api().post(`/api/v1/tasks/${taskA.id}/comments`).set(alice.auth).send({ body: 'private' })
  ).body.data.id;
  labelA = (
    await api()
      .post(`/api/v1/workspaces/${wsA}/labels`)
      .set(alice.auth)
      .send({ name: 'A-only', color: '#111111' })
  ).body.data.id;
  attachmentA = (
    await api()
      .post(`/api/v1/tasks/${taskA.id}/attachments`)
      .set(alice.auth)
      .attach('file', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' })
  ).body.data.id;
});

describe('tenant isolation (HTTP)', () => {
  const reads = () => [
    `/api/v1/workspaces/${wsA}`,
    `/api/v1/workspaces/${wsA}/members`,
    `/api/v1/workspaces/${wsA}/projects`,
    `/api/v1/workspaces/${wsA}/activity`,
    `/api/v1/workspaces/${wsA}/dashboard`,
    `/api/v1/workspaces/${wsA}/labels`,
    `/api/v1/workspaces/${wsA}/invitations`,
    `/api/v1/workspaces/${wsA}/reports`,
    `/api/v1/projects/${projectA.id}`,
    `/api/v1/projects/${projectA.id}/tasks`,
    `/api/v1/projects/${projectA.id}/members`,
    `/api/v1/projects/${projectA.id}/overview`,
    `/api/v1/projects/${projectA.id}/analytics`,
    `/api/v1/projects/${projectA.id}/activity`,
    `/api/v1/tasks/${taskA.id}`,
    `/api/v1/tasks/${taskA.id}/comments`,
    `/api/v1/tasks/${taskA.id}/attachments`,
    `/api/v1/tasks/${taskA.id}/activity`,
    `/api/v1/attachments/${attachmentA}/download`,
  ];

  it('outsider gets 404 on every read of another workspace', async () => {
    for (const url of reads()) {
      const res = await api().get(url).set(bob.auth);
      expect(res.status, url).toBe(404);
    }
    const cal = await api()
      .get(`/api/v1/workspaces/${wsA}/calendar?from=2026-01-01T00:00:00Z&to=2026-12-31T00:00:00Z`)
      .set(bob.auth);
    expect(cal.status).toBe(404);
  });

  it('outsider cannot mutate another workspace', async () => {
    const attempts = [
      api().patch(`/api/v1/workspaces/${wsA}`).send({ name: 'pwned' }),
      api().post(`/api/v1/workspaces/${wsA}/invitations`).send({ email: 'evil@example.com' }),
      api().post(`/api/v1/workspaces/${wsA}/projects`).send({ name: 'Evil', key: 'EVIL' }),
      api().post(`/api/v1/workspaces/${wsA}/labels`).send({ name: 'x', color: '#000000' }),
      api().patch(`/api/v1/projects/${projectA.id}`).send({ name: 'pwned' }),
      api().delete(`/api/v1/projects/${projectA.id}`),
      api().post(`/api/v1/projects/${projectA.id}/members`).send({ userId: bob.id }),
      api().post(`/api/v1/projects/${projectA.id}/tasks`).send({ title: 'evil' }),
      api().patch(`/api/v1/tasks/${taskA.id}`).send({ title: 'pwned' }),
      api().post(`/api/v1/tasks/${taskA.id}/move`).send({ status: 'DONE', afterTaskId: null }),
      api().delete(`/api/v1/tasks/${taskA.id}`),
      api().post(`/api/v1/tasks/${taskA.id}/comments`).send({ body: 'hi' }),
      api().patch(`/api/v1/comments/${commentA}`).send({ body: 'pwned' }),
      api().delete(`/api/v1/comments/${commentA}`),
      api().post(`/api/v1/tasks/${taskA.id}/subtasks`).send({ title: 'x' }),
      api().delete(`/api/v1/attachments/${attachmentA}`),
      api().delete(`/api/v1/labels/${labelA}`),
    ];
    for (const [i, req] of attempts.entries()) {
      const res = await req.set(bob.auth);
      expect(res.status, `attempt #${i}`).toBe(404);
    }
    const task = await api().get(`/api/v1/tasks/${taskA.id}`).set(alice.auth).expect(200);
    expect(task.body.data.title).toBe('Secret');
  });

  it('client-supplied foreign IDs are rejected (assignee, labels, project member)', async () => {
    await api()
      .patch(`/api/v1/tasks/${taskA.id}`)
      .set(alice.auth)
      .send({ assigneeId: bob.id })
      .expect(404);
    await api()
      .post(`/api/v1/projects/${projectA.id}/members`)
      .set(alice.auth)
      .send({ userId: bob.id })
      .expect(404);
    const projectB = await createProject(bob, wsB, { key: 'BBB' });
    await api()
      .post(`/api/v1/projects/${projectB.id}/tasks`)
      .set(bob.auth)
      .send({ title: 'x', labelIds: [labelA] })
      .expect(400);
    // Mentioning an outsider never notifies them
    await api()
      .post(`/api/v1/tasks/${taskA.id}/comments`)
      .set(alice.auth)
      .send({ body: `hey @[Bob](${bob.id})` })
      .expect(201);
    const notes = (await api().get('/api/v1/notifications').set(bob.auth)).body.data;
    expect(notes.filter((n: { type: string }) => n.type === 'MENTIONED')).toHaveLength(0);
  });

  it('removed members lose access immediately', async () => {
    const temp = await createUser('Temp');
    await addMember(alice, wsA, temp);
    await api().get(`/api/v1/projects/${projectA.id}`).set(temp.auth).expect(200);
    await api().delete(`/api/v1/workspaces/${wsA}/members/${temp.id}`).set(alice.auth).expect(204);
    await api().get(`/api/v1/projects/${projectA.id}`).set(temp.auth).expect(404);
  });

  it('validation rejects malformed IDs and oversized bodies', async () => {
    await api().get('/api/v1/tasks/not-a-uuid').set(alice.auth).expect(400);
    await api()
      .post(`/api/v1/projects/${projectA.id}/tasks`)
      .set(alice.auth)
      .send({ title: 'x'.repeat(201) })
      .expect(400);
    await api()
      .post(`/api/v1/projects/${projectA.id}/tasks`)
      .set(alice.auth)
      .send({ title: 'ok', priority: 'CRITICAL' })
      .expect(400);
    await api()
      .post(`/api/v1/tasks/${taskA.id}/comments`)
      .set(alice.auth)
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ body: 'x'.repeat(1_100_000) }))
      .expect(413);
  });
});

describe('tenant isolation (Socket.IO)', () => {
  let url: string;
  const server = createServer(app);
  const sockets: Socket[] = [];

  beforeAll(async () => {
    createSocketServer(server);
    await new Promise<void>((r) => server.listen(0, r));
    url = `http://localhost:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await new Promise((r) => server.close(r));
  });

  const open = (token?: string) =>
    new Promise<Socket>((resolve, reject) => {
      const s = connect(url, {
        auth: token ? { token } : {},
        transports: ['websocket'],
        reconnection: false,
      });
      sockets.push(s);
      s.on('connect', () => resolve(s));
      s.on('connect_error', reject);
    });
  const subscribe = (s: Socket, room: string) =>
    new Promise<{ ok: boolean }>((resolve) => s.emit('subscribe', { room }, resolve));

  it('rejects unauthenticated sockets', async () => {
    await expect(open()).rejects.toThrow('unauthorized');
    await expect(open('garbage')).rejects.toThrow('unauthorized');
  });

  it('authorizes room subscriptions server-side', async () => {
    const bobSocket = await open(bob.token);
    expect(await subscribe(bobSocket, `workspace:${wsA}`)).toEqual({
      ok: false,
      error: 'forbidden',
    });
    expect(await subscribe(bobSocket, `project:${projectA.id}`)).toEqual({
      ok: false,
      error: 'forbidden',
    });
    expect(await subscribe(bobSocket, `user:${alice.id}`)).toEqual({
      ok: false,
      error: 'forbidden',
    });
    expect(await subscribe(bobSocket, `workspace:${wsB}`)).toEqual({ ok: true });

    const amySocket = await open(amy.token);
    expect(await subscribe(amySocket, `project:${projectA.id}`)).toEqual({ ok: true });
    const got = new Promise<{ taskId: string }>((resolve) =>
      amySocket.once('task.updated', resolve),
    );
    let bobGot = false;
    bobSocket.on('task.updated', () => (bobGot = true));
    await api()
      .patch(`/api/v1/tasks/${taskA.id}`)
      .set(alice.auth)
      .send({ priority: 'HIGH' })
      .expect(200);
    expect((await got).taskId).toBe(taskA.id);
    await new Promise((r) => setTimeout(r, 100));
    expect(bobGot).toBe(false);
  });

  it('delivers notifications to the personal room only', async () => {
    const amySocket = await open(amy.token);
    const note = new Promise<{ type: string }>((resolve) =>
      amySocket.once('notification.created', resolve),
    );
    await api()
      .patch(`/api/v1/tasks/${taskA.id}`)
      .set(alice.auth)
      .send({ assigneeId: amy.id })
      .expect(200);
    expect((await note).type).toBe('TASK_ASSIGNED');
  });
});
