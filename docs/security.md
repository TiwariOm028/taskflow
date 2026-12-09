# Security Model

## Tenant isolation

- Every workspace-owned row carries `workspaceId` (Project, Task, Label, Invitation, Notification, ActivityLog) or is reachable through a parent (Comment/Attachment/Subtask → Task).
- All authorization goes through `modules/access/access.service.ts`:
  - `requireWorkspaceRole(userId, workspaceId, minRole)`
  - `requireProjectAccess(userId, projectId, 'view' | 'manage')`
  - `requireTaskAccess(userId, taskId, 'view' | 'manage')`
- IDs from the client (`workspaceId`, `projectId`, `assigneeId`, `labelIds`…) are always re-checked: assignees must be workspace members with project access, and labels must belong to the task's workspace.
- When a user lacks access, the API returns **404**, not 403, so other tenants' IDs can't be probed for existence.
- `apps/api/tests/tenant-isolation.test.ts` checks that a member of workspace A cannot read or change B's projects, tasks, comments, members, attachments or reports, or join its socket rooms.

## Permission matrix

| Action                                                 |           Owner           |       Manager        |       Member       |
| ------------------------------------------------------ | :-----------------------: | :------------------: | :----------------: |
| Rename/archive workspace, change roles, remove members |             ✓             |          –           |         –          |
| Invite members / revoke invitations                    |             ✓             | ✓ (Member role only) |         –          |
| Create project                                         |             ✓             |          ✓           |         –          |
| Edit/archive project, manage project members           |             ✓             |  if project MANAGER  | if project MANAGER |
| View project                                           |             ✓             |     if visible\*     |    if visible\*    |
| Create/update tasks, comment, upload                   |             ✓             |     if visible\*     |    if visible\*    |
| Delete task                                            |             ✓             |  if project MANAGER  |   reporter only    |
| Edit/delete comment                                    | author (owner can delete) |        author        |       author       |

\* visible = project visibility `WORKSPACE`, or the user is a project member.

## Other controls

- Passwords: Argon2id (`argon2` defaults: m=64 MiB, t=3, p=4). Login answers in the same way for "no such user" and "wrong password".
- Tokens (refresh, email verification, reset, invitation): random 32 bytes, stored as SHA-256 hashes, single-use, with expiry.
- Password reset revokes all sessions.
- Rate limits: auth (20/15 min/IP), forgot-password and invitations (10/hour), uploads (30/10 min), global API (600/5 min).
- `helmet`, narrow CORS (`WEB_ORIGIN`), 1 MB JSON limit, zod validation of params/query/body with UUID checks.
- Uploads: 10 MB max, MIME allowlist, generated storage keys, download only through an authorized endpoint with `Content-Disposition: attachment`.
- Errors: central handler; stack traces are logged and never returned in production. Pino redacts `authorization`, `cookie`, `password` and `token`.
- Concurrency: a partial unique index stops duplicate pending invitations. Invitation acceptance uses a conditional update (`status = PENDING`), so only one accept can win. Notifications have a unique `dedupKey`.
