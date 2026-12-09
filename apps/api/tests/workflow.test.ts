import { describe, expect, it } from 'vitest';
import {
  addMember,
  api,
  createProject,
  createTask,
  createUser,
  createWorkspace,
  tokenFromMail,
} from './helpers.js';

describe('workspaces and invitations', () => {
  it('invited user accepts an unexpired invitation exactly once', async () => {
    const owner = await createUser('Olivia');
    const invitee = await createUser('Ian');
    const ws = await createWorkspace(owner);
    await api()
      .post(`/api/v1/workspaces/${ws}/invitations`)
      .set(owner.auth)
      .send({ email: invitee.email })
      .expect(201);
    const token = tokenFromMail(invitee.email, '/invite/');
    const preview = await api().get(`/api/v1/invitations/${token}`).expect(200);
    expect(preview.body.data).toMatchObject({
      email: invitee.email,
      status: 'PENDING',
      workspace: { id: ws },
    });

    // Concurrent accepts: exactly one wins.
    const results = await Promise.all(
      [1, 2, 3].map(() => api().post(`/api/v1/invitations/${token}/accept`).set(invitee.auth)),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 400)).toHaveLength(2);

    const members = await api()
      .get(`/api/v1/workspaces/${ws}/members`)
      .set(invitee.auth)
      .expect(200);
    expect(members.body.data.map((m: { user: { id: string } }) => m.user.id).sort()).toEqual(
      [owner.id, invitee.id].sort(),
    );
    // invitation notification was delivered to the existing account
    const notes = await api().get('/api/v1/notifications').set(invitee.auth).expect(200);
    expect(notes.body.data.some((n: { type: string }) => n.type === 'INVITATION_RECEIVED')).toBe(
      true,
    );
  });

  it('rejects invitations for a different or unverified email, and expired ones', async () => {
    const owner = await createUser('Oscar');
    const other = await createUser('Mallory');
    const unverified = await createUser('Uma', { verify: false });
    const ws = await createWorkspace(owner);
    await api()
      .post(`/api/v1/workspaces/${ws}/invitations`)
      .set(owner.auth)
      .send({ email: unverified.email })
      .expect(201);
    const token = tokenFromMail(unverified.email, '/invite/');
    await api().post(`/api/v1/invitations/${token}/accept`).set(other.auth).expect(403);
    await api().post(`/api/v1/invitations/${token}/accept`).set(unverified.auth).expect(403);

    const late = await createUser('Lara');
    await api()
      .post(`/api/v1/workspaces/${ws}/invitations`)
      .set(owner.auth)
      .send({ email: late.email })
      .expect(201);
    const lateToken = tokenFromMail(late.email, '/invite/');
    const { db } = await import('../src/db/client.js');
    const { invitations } = await import('../src/db/schema.js');
    const { eq } = await import('drizzle-orm');
    await db
      .update(invitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(invitations.email, late.email));
    await api().post(`/api/v1/invitations/${lateToken}/accept`).set(late.auth).expect(400);
    // Expired invitation does not block a fresh one
    await api()
      .post(`/api/v1/workspaces/${ws}/invitations`)
      .set(owner.auth)
      .send({ email: late.email })
      .expect(201);
  });

  it('concurrent duplicate invitations create exactly one pending invite', async () => {
    const owner = await createUser('Pam');
    const ws = await createWorkspace(owner);
    const email = `dup-${Date.now()}@example.com`;
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        api().post(`/api/v1/workspaces/${ws}/invitations`).set(owner.auth).send({ email }),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
    const pending = await api()
      .get(`/api/v1/workspaces/${ws}/invitations`)
      .set(owner.auth)
      .expect(200);
    expect(pending.body.data.filter((i: { email: string }) => i.email === email)).toHaveLength(1);
  });

  it('team members cannot perform owner-only actions; managers have limited invite rights', async () => {
    const owner = await createUser('Quinn');
    const member = await createUser('Mia');
    const manager = await createUser('Max');
    const ws = await createWorkspace(owner);
    await addMember(owner, ws, member, 'MEMBER');
    await addMember(owner, ws, manager, 'MANAGER');

    await api()
      .patch(`/api/v1/workspaces/${ws}`)
      .set(member.auth)
      .send({ name: 'Hacked' })
      .expect(403);
    await api().delete(`/api/v1/workspaces/${ws}`).set(member.auth).expect(403);
    await api()
      .patch(`/api/v1/workspaces/${ws}/members/${owner.id}`)
      .set(member.auth)
      .send({ role: 'MEMBER' })
      .expect(403);
    await api().delete(`/api/v1/workspaces/${ws}/members/${owner.id}`).set(member.auth).expect(403);
    await api()
      .post(`/api/v1/workspaces/${ws}/invitations`)
      .set(member.auth)
      .send({ email: 'x@example.com' })
      .expect(403);
    await api()
      .post(`/api/v1/workspaces/${ws}/projects`)
      .set(member.auth)
      .send({ name: 'Nope', key: 'NOPE' })
      .expect(403);

    await api()
      .post(`/api/v1/workspaces/${ws}/invitations`)
      .set(manager.auth)
      .send({ email: 'y@example.com', role: 'MANAGER' })
      .expect(403);
    await api()
      .post(`/api/v1/workspaces/${ws}/invitations`)
      .set(manager.auth)
      .send({ email: 'y@example.com', role: 'MEMBER' })
      .expect(201);
    await api()
      .patch(`/api/v1/workspaces/${ws}/members/${member.id}`)
      .set(manager.auth)
      .send({ role: 'MANAGER' })
      .expect(403);

    // Owner can promote; the last owner cannot be demoted or removed
    await api()
      .patch(`/api/v1/workspaces/${ws}/members/${member.id}`)
      .set(owner.auth)
      .send({ role: 'MANAGER' })
      .expect(200);
    await api()
      .patch(`/api/v1/workspaces/${ws}/members/${owner.id}`)
      .set(owner.auth)
      .send({ role: 'MEMBER' })
      .expect(400);
    await api().delete(`/api/v1/workspaces/${ws}/members/${owner.id}`).set(owner.auth).expect(403);
    await api()
      .patch(`/api/v1/workspaces/${ws}`)
      .set(owner.auth)
      .send({ name: 'Acme Inc' })
      .expect(200);
  });
});

describe('projects and tasks', () => {
  async function setup() {
    const owner = await createUser('Owner');
    const pm = await createUser('Pat');
    const member = await createUser('Morgan');
    const ws = await createWorkspace(owner);
    await addMember(owner, ws, pm, 'MANAGER');
    await addMember(owner, ws, member, 'MEMBER');
    return { owner, pm, member, ws };
  }

  it('project manager manages only projects they manage', async () => {
    const { owner, pm, member, ws } = await setup();
    const mine = await createProject(pm, ws, { key: 'MINE' });
    const others = await createProject(owner, ws, { key: 'OTHR' });
    await api()
      .patch(`/api/v1/projects/${mine.id}`)
      .set(pm.auth)
      .send({ status: 'ON_HOLD' })
      .expect(200);
    await api()
      .patch(`/api/v1/projects/${others.id}`)
      .set(pm.auth)
      .send({ status: 'ON_HOLD' })
      .expect(403);
    await api()
      .patch(`/api/v1/projects/${mine.id}`)
      .set(member.auth)
      .send({ name: 'Xyz' })
      .expect(403);
    await api()
      .post(`/api/v1/workspaces/${ws}/projects`)
      .set(pm.auth)
      .send({ name: 'Dup', key: 'MINE' })
      .expect(409);

    // Private project: hidden from non-members
    const secret = await createProject(owner, ws, { key: 'SEC', visibility: 'PRIVATE' });
    await api().get(`/api/v1/projects/${secret.id}`).set(member.auth).expect(404);
    const list = await api().get(`/api/v1/workspaces/${ws}/projects`).set(member.auth).expect(200);
    expect(list.body.data.map((p: { key: string }) => p.key)).not.toContain('SEC');
    await api()
      .post(`/api/v1/projects/${secret.id}/members`)
      .set(owner.auth)
      .send({ userId: member.id })
      .expect(201);
    await api().get(`/api/v1/projects/${secret.id}`).set(member.auth).expect(200);
    // Archive / restore
    await api().delete(`/api/v1/projects/${mine.id}`).set(pm.auth).expect(204);
    const archived = await api()
      .get(`/api/v1/workspaces/${ws}/projects?archived=true`)
      .set(pm.auth)
      .expect(200);
    expect(archived.body.data.map((p: { id: string }) => p.id)).toContain(mine.id);
    await api().post(`/api/v1/projects/${mine.id}/restore`).set(pm.auth).expect(204);
  });

  it('task fields persist after reload; board ordering, filters and delete rules', async () => {
    const { owner, pm, member, ws } = await setup();
    const project = await createProject(pm, ws, { key: 'WEB' });
    const label = (
      await api()
        .post(`/api/v1/workspaces/${ws}/labels`)
        .set(member.auth)
        .send({ name: 'bug', color: '#ef4444' })
        .expect(201)
    ).body.data;
    const due = new Date(Date.now() + 3 * 86400000).toISOString();

    const t1 = await createTask(member, project.id, {
      title: 'First',
      priority: 'HIGH',
      assigneeId: member.id,
      dueAt: due,
      labelIds: [label.id],
    });
    const t2 = await createTask(member, project.id, { title: 'Second' });
    const t3 = await createTask(member, project.id, { title: 'Third' });
    expect([t1.number, t2.number, t3.number]).toEqual([1, 2, 3]);

    const detail = (await api().get(`/api/v1/tasks/${t1.id}`).set(member.auth).expect(200)).body
      .data;
    expect(detail).toMatchObject({
      title: 'First',
      priority: 'HIGH',
      status: 'TODO',
      assigneeId: member.id,
      dueAt: due,
    });
    expect(detail.labels.map((l: { id: string }) => l.id)).toEqual([label.id]);

    await api()
      .patch(`/api/v1/tasks/${t2.id}`)
      .set(member.auth)
      .send({ priority: 'URGENT', assigneeId: pm.id })
      .expect(200);

    // Drag t3 to top of In Progress, then t1 after it, then t2 between them
    await api()
      .post(`/api/v1/tasks/${t3.id}/move`)
      .set(member.auth)
      .send({ status: 'IN_PROGRESS', afterTaskId: null })
      .expect(200);
    await api()
      .post(`/api/v1/tasks/${t1.id}/move`)
      .set(member.auth)
      .send({ status: 'IN_PROGRESS', afterTaskId: t3.id })
      .expect(200);
    await api()
      .post(`/api/v1/tasks/${t2.id}/move`)
      .set(member.auth)
      .send({ status: 'IN_PROGRESS', afterTaskId: t3.id })
      .expect(200);
    const board = (
      await api()
        .get(`/api/v1/projects/${project.id}/tasks?status=IN_PROGRESS`)
        .set(member.auth)
        .expect(200)
    ).body.data;
    expect(board.map((t: { title: string }) => t.title)).toEqual(['Third', 'Second', 'First']);
    // invalid anchor (not in target column)
    await api()
      .post(`/api/v1/tasks/${t1.id}/move`)
      .set(member.auth)
      .send({ status: 'DONE', afterTaskId: t2.id })
      .expect(400);

    // Filters
    const urgent = (
      await api()
        .get(`/api/v1/projects/${project.id}/tasks?priority=URGENT`)
        .set(member.auth)
        .expect(200)
    ).body.data;
    expect(urgent.map((t: { id: string }) => t.id)).toEqual([t2.id]);
    const labelled = (
      await api()
        .get(`/api/v1/projects/${project.id}/tasks?labelId=${label.id}`)
        .set(member.auth)
        .expect(200)
    ).body.data;
    expect(labelled.map((t: { id: string }) => t.id)).toEqual([t1.id]);
    const mine = (
      await api()
        .get(`/api/v1/projects/${project.id}/tasks?assigneeId=me`)
        .set(member.auth)
        .expect(200)
    ).body.data;
    expect(mine.map((t: { id: string }) => t.id)).toEqual([t1.id]);
    await api()
      .get(`/api/v1/projects/${project.id}/tasks?status=NOPE`)
      .set(member.auth)
      .expect(400);

    // Done sets completedAt; moving back clears it
    const done = (
      await api()
        .post(`/api/v1/tasks/${t1.id}/move`)
        .set(member.auth)
        .send({ status: 'DONE', afterTaskId: null })
        .expect(200)
    ).body.data;
    expect(done.completedAt).not.toBeNull();

    // Delete: member who isn't reporter → 403; reporter or PM → ok
    const t4 = await createTask(pm, project.id, { title: 'PM task' });
    await api().delete(`/api/v1/tasks/${t4.id}`).set(member.auth).expect(403);
    await api().delete(`/api/v1/tasks/${t3.id}`).set(member.auth).expect(204);
    await api().delete(`/api/v1/tasks/${t4.id}`).set(owner.auth).expect(204);
    await api().get(`/api/v1/tasks/${t4.id}`).set(owner.auth).expect(404);

    // History recorded
    const history = (
      await api().get(`/api/v1/tasks/${t1.id}/activity`).set(member.auth).expect(200)
    ).body.data;
    expect(history.some((h: { action: string }) => h.action === 'created')).toBe(true);
  });

  it('renumbers a column when positions get too close', async () => {
    const { pm, ws } = await setup();
    const project = await createProject(pm, ws);
    const a = await createTask(pm, project.id, { title: 'a' });
    const b = await createTask(pm, project.id, { title: 'b' });
    const { db } = await import('../src/db/client.js');
    const { tasks } = await import('../src/db/schema.js');
    const { eq } = await import('drizzle-orm');
    await db.update(tasks).set({ position: 1 }).where(eq(tasks.id, a.id));
    await db
      .update(tasks)
      .set({ position: 1 + 1e-9 })
      .where(eq(tasks.id, b.id));
    const c = await createTask(pm, project.id, { title: 'c' });
    await api()
      .post(`/api/v1/tasks/${c.id}/move`)
      .set(pm.auth)
      .send({ status: 'TODO', afterTaskId: a.id })
      .expect(200);
    const list = (await api().get(`/api/v1/projects/${project.id}/tasks`).set(pm.auth).expect(200))
      .body.data;
    expect(list.map((t: { title: string }) => t.title)).toEqual(['a', 'c', 'b']);
  });

  it('subtasks, comments with mentions, notifications and analytics', async () => {
    const { pm, member, ws } = await setup();
    const project = await createProject(pm, ws, { key: 'APP' });
    const task = await createTask(pm, project.id, {
      title: 'Ship it',
      assigneeId: member.id,
      dueAt: new Date(Date.now() - 86400000).toISOString(),
    });

    const st = (
      await api()
        .post(`/api/v1/tasks/${task.id}/subtasks`)
        .set(member.auth)
        .send({ title: 'Write tests' })
        .expect(201)
    ).body.data;
    await api()
      .patch(`/api/v1/subtasks/${st.id}`)
      .set(member.auth)
      .send({ done: true })
      .expect(200);

    const comment = (
      await api()
        .post(`/api/v1/tasks/${task.id}/comments`)
        .set(member.auth)
        .send({ body: `Ready for review @[Pat](${pm.id})` })
        .expect(201)
    ).body.data;
    await api()
      .patch(`/api/v1/comments/${comment.id}`)
      .set(pm.auth)
      .send({ body: 'edited by someone else' })
      .expect(403);
    await api()
      .patch(`/api/v1/comments/${comment.id}`)
      .set(member.auth)
      .send({ body: 'Ready for review (edited)' })
      .expect(200);

    // Assignment → member notified; mention → pm notified
    const memberNotes = (await api().get('/api/v1/notifications').set(member.auth).expect(200)).body
      .data;
    expect(memberNotes.some((n: { type: string }) => n.type === 'TASK_ASSIGNED')).toBe(true);
    const pmNotes = (await api().get('/api/v1/notifications?unread=true').set(pm.auth).expect(200))
      .body.data;
    const mention = pmNotes.find((n: { type: string }) => n.type === 'MENTIONED');
    expect(mention.payload.link).toContain(task.id);
    const count = (await api().get('/api/v1/notifications/unread-count').set(pm.auth).expect(200))
      .body.data.count;
    await api().patch(`/api/v1/notifications/${mention.id}/read`).set(pm.auth).expect(204);
    expect(
      (await api().get('/api/v1/notifications/unread-count').set(pm.auth)).body.data.count,
    ).toBe(count - 1);
    await api().patch(`/api/v1/notifications/${mention.id}/read`).set(member.auth).expect(404);
    await api().post('/api/v1/notifications/read-all').set(pm.auth).expect(204);
    expect(
      (await api().get('/api/v1/notifications/unread-count').set(pm.auth)).body.data.count,
    ).toBe(0);

    // Analytics match seeded data: 2 tasks, 1 done, 1 overdue
    const t2 = await createTask(pm, project.id, { title: 'Done one' });
    await api()
      .post(`/api/v1/tasks/${t2.id}/move`)
      .set(pm.auth)
      .send({ status: 'DONE', afterTaskId: null })
      .expect(200);
    const a = (
      await api().get(`/api/v1/projects/${project.id}/analytics`).set(member.auth).expect(200)
    ).body.data;
    expect(a).toMatchObject({ total: 2, done: 1, overdue: 1, completion: 50 });
    expect(a.byStatus.find((s: { status: string }) => s.status === 'DONE').count).toBe(1);
    expect(a.workload[0]).toMatchObject({ user: { id: member.id }, open: 1, overdue: 1 });
    expect(a.trend.reduce((s: number, w: { created: number }) => s + w.created, 0)).toBe(2);
    expect(a.trend.reduce((s: number, w: { completed: number }) => s + w.completed, 0)).toBe(1);

    const overview = (
      await api().get(`/api/v1/projects/${project.id}/overview`).set(member.auth).expect(200)
    ).body.data;
    expect(overview).toMatchObject({ total: 2, done: 1, overdue: 1, completion: 50 });
    const dash = (
      await api().get(`/api/v1/workspaces/${ws}/dashboard`).set(member.auth).expect(200)
    ).body.data;
    expect(dash.stats).toMatchObject({ open: 1, overdue: 1 });
  });

  it('due-soon reminder job is idempotent', async () => {
    const { pm, member, ws } = await setup();
    const project = await createProject(pm, ws);
    await createTask(pm, project.id, {
      title: 'Soon',
      assigneeId: member.id,
      dueAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    const { runDueSoonReminders } = await import('../src/jobs/reminders.js');
    await runDueSoonReminders();
    await runDueSoonReminders();
    const notes = (await api().get('/api/v1/notifications').set(member.auth)).body.data;
    expect(notes.filter((n: { type: string }) => n.type === 'TASK_DUE_SOON')).toHaveLength(1);
  });

  it('uploads, downloads and validates attachments', async () => {
    const { pm, member, ws } = await setup();
    const project = await createProject(pm, ws);
    const task = await createTask(pm, project.id);
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const up = await api()
      .post(`/api/v1/tasks/${task.id}/attachments`)
      .set(member.auth)
      .attach('file', png, { filename: 'shot.png', contentType: 'image/png' })
      .expect(201);
    const dl = await api()
      .get(`/api/v1/attachments/${up.body.data.id}/download`)
      .set(pm.auth)
      .expect(200);
    expect(dl.headers['content-disposition']).toContain('attachment');
    // Spoofed type and disallowed type
    await api()
      .post(`/api/v1/tasks/${task.id}/attachments`)
      .set(member.auth)
      .attach('file', Buffer.from('MZ\x90\x00'), { filename: 'x.png', contentType: 'image/png' })
      .expect(400);
    await api()
      .post(`/api/v1/tasks/${task.id}/attachments`)
      .set(member.auth)
      .attach('file', Buffer.from('<script>'), { filename: 'x.html', contentType: 'text/html' })
      .expect(400);
    await api().delete(`/api/v1/attachments/${up.body.data.id}`).set(member.auth).expect(204);
  });
});
