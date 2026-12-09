# Database ERD

Source of truth: [`apps/api/src/db/schema.ts`](../apps/api/src/db/schema.ts). Migrations: [`apps/api/drizzle/`](../apps/api/drizzle). Tables use snake_case. All IDs are UUID v4 and all timestamps are UTC.

```mermaid
erDiagram
  User ||--o{ Session : has
  User ||--o{ EmailToken : has
  User ||--o{ WorkspaceMember : joins
  Workspace ||--o{ WorkspaceMember : has
  Workspace ||--o{ Invitation : issues
  Workspace ||--o{ Project : contains
  Workspace ||--o{ Label : defines
  Workspace ||--o{ Notification : scopes
  Workspace ||--o{ ActivityLog : records
  Project ||--o{ ProjectMember : has
  Project ||--o{ Task : contains
  Project ||--o{ Milestone : has
  Task ||--o{ Subtask : has
  Task ||--o{ TaskLabel : tagged
  Label ||--o{ TaskLabel : tags
  Task ||--o{ Comment : has
  Task ||--o{ Attachment : has
  User ||--o{ Task : "assignee / reporter"
  User ||--o{ Notification : receives

  User { uuid id PK; string email UK; string passwordHash; datetime emailVerifiedAt; string timezone }
  Session { uuid id PK; uuid userId FK; uuid familyId; string tokenHash UK; datetime expiresAt; datetime revokedAt }
  Workspace { uuid id PK; string slug UK; uuid ownerId FK; enum plan; datetime archivedAt }
  WorkspaceMember { uuid id PK; uuid workspaceId FK; uuid userId FK; enum role }
  Invitation { uuid id PK; uuid workspaceId FK; string email; string tokenHash UK; enum status; datetime expiresAt }
  Project { uuid id PK; uuid workspaceId FK; string key; enum visibility; int taskCounter; datetime archivedAt }
  ProjectMember { uuid id PK; uuid projectId FK; uuid userId FK; enum role }
  Task { uuid id PK; uuid workspaceId FK; uuid projectId FK; int number; enum status; enum priority; float position }
  Subtask { uuid id PK; uuid parentTaskId FK; bool done; float position }
  Label { uuid id PK; uuid workspaceId FK; string name }
  TaskLabel { uuid taskId PK; uuid labelId PK }
  Comment { uuid id PK; uuid taskId FK; uuid authorId FK; datetime deletedAt }
  Attachment { uuid id PK; uuid taskId FK; string storageKey UK; int sizeBytes }
  Notification { uuid id PK; uuid userId FK; string type; string dedupKey UK; datetime readAt }
  ActivityLog { uuid id PK; uuid workspaceId FK; uuid projectId; uuid taskId; string action }
  Milestone { uuid id PK; uuid projectId FK; datetime dueAt }
```

## Constraints and indexes worth knowing

| Constraint                                                                             | Purpose                                                          |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `WorkspaceMember (workspaceId, userId)` unique                                         | No duplicate membership                                          |
| `invitations (workspace_id, lower(email)) WHERE status='PENDING'` partial unique index | No duplicate pending invitations, even under concurrent requests |
| `Project (workspaceId, key)` unique; `Task (projectId, number)` unique                 | Human task keys like `WEB-42`                                    |
| `Task (projectId, status, position)`                                                   | Board column reads                                               |
| `Task (workspaceId, assigneeId)`                                                       | "My tasks" dashboard                                             |
| `Notification.dedupKey` unique                                                         | Idempotent notifications under job retry                         |
| `Session.familyId`                                                                     | Refresh-token reuse detection revokes the whole family           |

## Review notes (tenant-isolation pass)

- `Task.workspaceId` duplicates `Project.workspaceId` on purpose, for workspace-wide queries (dashboard, reports). It is always set by the server from the project, never from the client.
- `Notification.workspaceId` is nullable because invitation notifications go to people who aren't members yet.
- Cascades: deleting a workspace removes everything under it. User deletion is not exposed in v1. Ownership FKs are `RESTRICT`, so an account can't vanish while it owns data.
