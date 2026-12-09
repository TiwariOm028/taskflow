import { and, desc, eq, gt, lt } from 'drizzle-orm';
import { db, isUniqueViolation } from '../../db/client.js';
import { invitations, users, workspaceMembers, workspaces } from '../../db/schema.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { randomToken, sha256 } from '../../lib/crypto.js';
import { appLink, mailer } from '../../lib/mailer.js';
import { requireWorkspaceRole } from '../access/access.service.js';
import { logActivity } from '../activity/activity.service.js';
import { notify } from '../notifications/notifications.service.js';
import { getUserOrThrow } from '../users/users.service.js';
import { publish, rooms } from '../../realtime/bus.js';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function createInvitation(
  actorId: string,
  workspaceId: string,
  email: string,
  role: 'MANAGER' | 'MEMBER',
) {
  const m = await requireWorkspaceRole(actorId, workspaceId, 'MANAGER');
  if (m.role === 'MANAGER' && role !== 'MEMBER')
    throw forbidden('Managers can only invite members');

  const [already] = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(users.email, email)))
    .limit(1);
  if (already) throw conflict('That person is already a member');

  // An expired pending invitation shouldn't block a fresh one.
  await db
    .update(invitations)
    .set({ status: 'REVOKED' })
    .where(
      and(
        eq(invitations.workspaceId, workspaceId),
        eq(invitations.email, email),
        eq(invitations.status, 'PENDING'),
        lt(invitations.expiresAt, new Date()),
      ),
    );

  const token = randomToken();
  let inv;
  try {
    [inv] = await db
      .insert(invitations)
      .values({
        workspaceId,
        email,
        role,
        tokenHash: sha256(token),
        invitedById: actorId,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      })
      .returning();
  } catch (err) {
    // Partial unique index: one PENDING invitation per (workspace, email), safe under concurrency.
    if (isUniqueViolation(err))
      throw conflict('There is already a pending invitation for that email');
    throw err;
  }
  const [ws, inviter] = await Promise.all([
    db.query.workspaces.findFirst({
      where: eq(workspaces.id, workspaceId),
      columns: { name: true },
    }),
    getUserOrThrow(actorId),
  ]);

  const link = `/invite/${token}`;
  await mailer.send({
    to: email,
    subject: `${inviter.name} invited you to ${ws!.name} on TaskFlow`,
    text: `You've been invited to join "${ws!.name}" as ${role.toLowerCase()}.\n\nAccept: ${appLink(link)}\n\nThis invitation expires in 7 days.`,
  });
  const existingUser = await db.query.users.findFirst({
    where: eq(users.email, email),
    columns: { id: true },
  });
  if (existingUser) {
    await notify({
      userIds: [existingUser.id],
      actorId,
      type: 'INVITATION_RECEIVED',
      workspaceId: null,
      payload: { title: `${inviter.name} invited you to ${ws!.name}`, link },
      dedupKey: `invite:${inv!.id}`,
    });
  }
  await logActivity(db, {
    workspaceId,
    actorId,
    entityType: 'invitation',
    entityId: inv!.id,
    action: 'invited',
    metadata: { email, role },
  });
  const { tokenHash: _t, ...safe } = inv!;
  return safe;
}

export async function listInvitations(actorId: string, workspaceId: string) {
  await requireWorkspaceRole(actorId, workspaceId, 'MANAGER');
  return db.query.invitations.findMany({
    where: and(
      eq(invitations.workspaceId, workspaceId),
      eq(invitations.status, 'PENDING'),
      gt(invitations.expiresAt, new Date()),
    ),
    orderBy: desc(invitations.createdAt),
    columns: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
    with: { invitedBy: { columns: { id: true, name: true } } },
  });
}

export async function revokeInvitation(actorId: string, invitationId: string) {
  const inv = await db.query.invitations.findFirst({ where: eq(invitations.id, invitationId) });
  if (!inv) throw notFound('Invitation');
  await requireWorkspaceRole(actorId, inv.workspaceId, 'MANAGER');
  await db
    .update(invitations)
    .set({ status: 'REVOKED' })
    .where(and(eq(invitations.id, invitationId), eq(invitations.status, 'PENDING')));
}

async function findByToken(token: string) {
  const inv = await db.query.invitations.findFirst({
    where: eq(invitations.tokenHash, sha256(token)),
    with: {
      workspace: { columns: { id: true, name: true, archivedAt: true } },
      invitedBy: { columns: { name: true } },
    },
  });
  if (!inv || inv.workspace.archivedAt) throw notFound('Invitation');
  return inv;
}

export async function previewInvitation(token: string) {
  const inv = await findByToken(token);
  const expired = inv.expiresAt < new Date();
  return {
    workspace: { id: inv.workspace.id, name: inv.workspace.name },
    invitedBy: inv.invitedBy.name,
    email: inv.email,
    role: inv.role,
    status: inv.status === 'PENDING' && expired ? 'EXPIRED' : inv.status,
    expiresAt: inv.expiresAt,
  };
}

export async function acceptInvitation(userId: string, token: string) {
  const inv = await findByToken(token);
  const user = await getUserOrThrow(userId);
  if (user.email !== inv.email) throw forbidden(`This invitation was sent to ${inv.email}`);
  if (!user.emailVerifiedAt)
    throw forbidden('Verify your email address before accepting invitations');

  const result = await db.transaction(async (tx) => {
    // Conditional update: only one concurrent accept can win.
    const won = await tx
      .update(invitations)
      .set({ status: 'ACCEPTED', acceptedAt: new Date() })
      .where(
        and(
          eq(invitations.id, inv.id),
          eq(invitations.status, 'PENDING'),
          gt(invitations.expiresAt, new Date()),
        ),
      )
      .returning({ id: invitations.id });
    if (!won.length) throw badRequest('This invitation is no longer valid');
    const inserted = await tx
      .insert(workspaceMembers)
      .values({ workspaceId: inv.workspaceId, userId, role: inv.role })
      .onConflictDoNothing()
      .returning({ id: workspaceMembers.id });
    if (inserted.length) {
      await logActivity(tx, {
        workspaceId: inv.workspaceId,
        actorId: userId,
        entityType: 'member',
        entityId: userId,
        action: 'joined',
        metadata: { role: inv.role },
      });
    }
    return { workspaceId: inv.workspaceId };
  });
  publish([rooms.workspace(inv.workspaceId)], 'member.changed', { workspaceId: inv.workspaceId });
  return result;
}

export async function declineInvitation(userId: string, token: string) {
  const inv = await findByToken(token);
  const user = await getUserOrThrow(userId);
  if (user.email !== inv.email) throw forbidden(`This invitation was sent to ${inv.email}`);
  const r = await db
    .update(invitations)
    .set({ status: 'DECLINED' })
    .where(and(eq(invitations.id, inv.id), eq(invitations.status, 'PENDING')))
    .returning({ id: invitations.id });
  if (!r.length) throw badRequest('This invitation is no longer valid');
}
