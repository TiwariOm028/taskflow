/**
 * Development seed: demo users, a workspace, two projects and realistic tasks.
 * Refuses to run when NODE_ENV=production. Idempotent: skips if the demo user exists.
 *
 *   pnpm db:seed
 *   Login: demo@taskflow.dev / Demo-password-1   (teammate: sam@taskflow.dev, same password)
 */
import { eq } from 'drizzle-orm';
import { db, pool } from './client.js';
import {
  activityLogs,
  labels,
  projectMembers,
  projects,
  subtasks,
  taskLabels,
  tasks,
  users,
  workspaceMembers,
  workspaces,
} from './schema.js';
import { hashPassword } from '../lib/crypto.js';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed a production database.');
  process.exit(1);
}

const day = 86400000;
const at = (days: number) => new Date(Date.now() + days * day);

async function main() {
  if (await db.query.users.findFirst({ where: eq(users.email, 'demo@taskflow.dev') })) {
    console.warn('Seed data already present — skipping.');
    return;
  }
  const passwordHash = await hashPassword('Demo-password-1');
  const [demo, sam, lee] = await db
    .insert(users)
    .values([
      {
        name: 'Demo User',
        email: 'demo@taskflow.dev',
        passwordHash,
        emailVerifiedAt: new Date(),
        timezone: 'Asia/Kolkata',
      },
      { name: 'Sam Rivera', email: 'sam@taskflow.dev', passwordHash, emailVerifiedAt: new Date() },
      { name: 'Lee Chen', email: 'lee@taskflow.dev', passwordHash, emailVerifiedAt: new Date() },
    ])
    .returning();

  const [ws] = await db
    .insert(workspaces)
    .values({ name: 'Acme Studio', slug: 'acme-studio-demo', ownerId: demo!.id })
    .returning();
  await db.insert(workspaceMembers).values([
    { workspaceId: ws!.id, userId: demo!.id, role: 'OWNER' },
    { workspaceId: ws!.id, userId: sam!.id, role: 'MANAGER' },
    { workspaceId: ws!.id, userId: lee!.id, role: 'MEMBER' },
  ]);
  const labelRows = await db
    .insert(labels)
    .values([
      { workspaceId: ws!.id, name: 'bug', color: '#ef4444' },
      { workspaceId: ws!.id, name: 'feature', color: '#6366f1' },
      { workspaceId: ws!.id, name: 'design', color: '#ec4899' },
      { workspaceId: ws!.id, name: 'backend', color: '#14b8a6' },
    ])
    .returning();
  const L = Object.fromEntries(labelRows.map((l) => [l.name, l.id]));

  const [web, mobile] = await db
    .insert(projects)
    .values([
      {
        workspaceId: ws!.id,
        key: 'WEB',
        name: 'Website Relaunch',
        description: 'New marketing site and signup funnel.',
        ownerId: demo!.id,
        color: '#6366f1',
        startAt: at(-20),
        dueAt: at(25),
      },
      {
        workspaceId: ws!.id,
        key: 'MOB',
        name: 'Mobile App v2',
        description: 'Offline mode and push notifications.',
        ownerId: sam!.id,
        color: '#f59e0b',
        startAt: at(-10),
        dueAt: at(60),
      },
    ])
    .returning();
  await db.insert(projectMembers).values([
    { projectId: web!.id, userId: demo!.id, role: 'MANAGER' },
    { projectId: web!.id, userId: lee!.id, role: 'MEMBER' },
    { projectId: mobile!.id, userId: sam!.id, role: 'MANAGER' },
    { projectId: mobile!.id, userId: lee!.id, role: 'MEMBER' },
  ]);

  type Seed = [
    string,
    (typeof tasks.$inferInsert)['status'],
    (typeof tasks.$inferInsert)['priority'],
    string | null,
    number | null,
    string[],
  ];
  const plan: [typeof web, Seed[]][] = [
    [
      web,
      [
        ['Define information architecture', 'DONE', 'HIGH', demo!.id, -12, ['design']],
        ['Homepage hero design', 'DONE', 'MEDIUM', lee!.id, -6, ['design']],
        ['Pricing page copy', 'IN_REVIEW', 'MEDIUM', demo!.id, 1, ['feature']],
        ['Signup form validation', 'IN_PROGRESS', 'HIGH', lee!.id, 2, ['feature', 'backend']],
        ['Fix mobile nav overflow', 'TODO', 'URGENT', lee!.id, -1, ['bug']],
        ['Set up analytics events', 'TODO', 'MEDIUM', demo!.id, 6, ['backend']],
        ['SEO meta tags', 'BACKLOG', 'LOW', null, null, ['feature']],
        ['Accessibility audit', 'BACKLOG', 'HIGH', null, 14, []],
      ],
    ],
    [
      mobile,
      [
        ['Offline sync spike', 'DONE', 'HIGH', sam!.id, -3, ['backend']],
        ['Push notification service', 'IN_PROGRESS', 'HIGH', sam!.id, 9, ['backend', 'feature']],
        ['Settings screen redesign', 'TODO', 'MEDIUM', lee!.id, 12, ['design']],
        ['Crash on Android 12 login', 'TODO', 'URGENT', sam!.id, 0.5, ['bug']],
      ],
    ],
  ];
  for (const [project, rows] of plan) {
    let n = 0;
    const pos: Record<string, number> = {};
    for (const [title, status, priority, assigneeId, dueIn, tagNames] of rows) {
      n++;
      pos[status!] = (pos[status!] ?? 0) + 1000;
      const [t] = await db
        .insert(tasks)
        .values({
          workspaceId: ws!.id,
          projectId: project!.id,
          number: n,
          title,
          status,
          priority,
          assigneeId,
          reporterId: project!.ownerId,
          dueAt: dueIn === null ? null : at(dueIn),
          position: pos[status!]!,
          completedAt: status === 'DONE' ? at(-Math.random() * 14) : null,
          createdAt: at(-15 - Math.random() * 20),
          description: `Details for “${title}”.`,
        })
        .returning();
      if (tagNames.length)
        await db
          .insert(taskLabels)
          .values(tagNames.map((name) => ({ taskId: t!.id, labelId: L[name]! })));
      if (n === 4) {
        await db.insert(subtasks).values([
          {
            parentTaskId: t!.id,
            title: 'Email format',
            done: true,
            position: 1000,
            completedAt: new Date(),
          },
          { parentTaskId: t!.id, title: 'Password strength meter', position: 2000 },
        ]);
      }
      await db.insert(activityLogs).values({
        workspaceId: ws!.id,
        projectId: project!.id,
        taskId: t!.id,
        actorId: project!.ownerId,
        entityType: 'task',
        entityId: t!.id,
        action: 'created',
        metadata: { title, key: `${project!.key}-${n}` },
      });
    }
    await db.update(projects).set({ taskCounter: n }).where(eq(projects.id, project!.id));
  }
  console.warn('Seeded. Login: demo@taskflow.dev / Demo-password-1');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
