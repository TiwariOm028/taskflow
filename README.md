# TaskFlow

A multi-tenant project management SaaS: workspaces, role-based access, projects, Kanban and list views, real-time collaboration, notifications and analytics.

**Stack:** React 19 + TypeScript + Vite + Tailwind v4 + TanStack Query · Node 22 + Express 5 + TypeScript · PostgreSQL + Drizzle ORM · Socket.IO · Vitest + Supertest + Playwright · Docker + GitHub Actions.

> Built from the _TaskFlow Claude Master Build Prompt_. One deliberate stack deviation: Drizzle replaces Prisma. See [docs/decisions.md](docs/decisions.md) (D3).

## Quick start

Prerequisites: Node ≥ 20.19 (22 recommended), pnpm 10 (`corepack enable`), Docker (or a local Postgres 16).

```bash
pnpm install
cp .env.example .env                 # then set JWT_ACCESS_SECRET (command is in the file)
docker compose up -d                 # Postgres (+ taskflow_test DB) and Redis
pnpm db:migrate                      # apply SQL migrations
pnpm db:seed                         # optional demo data
pnpm dev                             # API on :4000, web on :5173
```

Open http://localhost:5173 and sign in as `demo@taskflow.dev` / `Demo-password-1` (teammates: `sam@` and `lee@taskflow.dev`, same password), or create your own account.

**Emails in development** are not sent. They are logged by the API and kept in an outbox at http://localhost:4000/api/v1/dev/mail, where you'll find verification, reset and invitation links. This endpoint is never mounted in production.

**API docs:** http://localhost:4000/api/v1/docs (Swagger UI), generated from the route registry.

## Scripts

| Command                                   | What it does                                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `pnpm dev`                                | API (tsx watch) and web (Vite) together                                                                      |
| `pnpm lint` / `pnpm format:check`         | ESLint (zero warnings) / Prettier                                                                            |
| `pnpm typecheck`                          | `tsc --noEmit` for every package                                                                             |
| `pnpm test`                               | API integration tests (needs the `taskflow_test` DB) + web unit tests                                        |
| `pnpm build`                              | Production builds: `apps/api/dist`, `apps/web/dist`                                                          |
| `pnpm db:migrate` / `pnpm db:seed`        | Apply migrations / seed demo data (refuses in production)                                                    |
| `pnpm --filter @taskflow/api db:generate` | Generate a new SQL migration after editing `schema.ts`                                                       |
| `pnpm --filter @taskflow/web e2e`         | Playwright journey tests against a running dev stack (`CHROME_PATH=/path/to/chrome` to use installed Chrome) |

## Repository layout

```
apps/api         Express API: src/modules/* (feature modules), src/db (schema, migrations), tests/
apps/web         React SPA: src/features/*, src/components, src/lib, e2e/
packages/shared  Zod schemas, enums and helpers shared by API and web
docs/            PRD, architecture, ERD, API plan, security, decisions, roadmap, deployment
```

## What's implemented

- **Auth:** register, email verification, login, logout, forgot/reset password, refresh-token rotation with reuse detection, session list and revoke, profile, timezone, notification preferences.
- **Workspaces:** create, rename, archive, switch; email invitations that expire and work once; roles (owner / manager / member) enforced on the server.
- **Projects:** create, edit, archive, restore; public or private visibility; project members and managers; overview; search, sort and cursor pagination.
- **Tasks:** Kanban with optimistic drag-and-drop (keyboard accessible) and rollback; list view with filters and sorting; subtasks, labels, comments with @mentions, attachments (type and size checks, authorized download), activity history.
- **Real-time:** authenticated Socket.IO with server-checked rooms. Live board, comment, notification and membership updates.
- **Notifications:** in-app centre, unread count, mark read; due-soon reminder job (idempotent).
- **Reports:** project and workspace analytics (status, priority, workload, weekly trend), personal dashboard, calendar.
- **Quality:** 30 API integration tests (including tenant isolation over HTTP and sockets, concurrency and rate limits), web unit tests, Playwright journeys at desktop and mobile sizes.

Not built yet (designed in [docs/roadmap.md](docs/roadmap.md)): timeline/Gantt and milestones UI, custom statuses, AI assistant, billing, real email/S3 adapters.

## Documentation

[Product requirements](docs/product-requirements.md) · [Architecture](docs/architecture.md) · [ERD](docs/database-erd.md) · [API plan](docs/api-plan.md) · [Security & permissions](docs/security.md) · [Decisions](docs/decisions.md) · [Roadmap](docs/roadmap.md) · [Deployment](docs/deployment.md)
