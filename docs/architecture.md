# Architecture

A **modular monolith**: one Express API, one React SPA, one PostgreSQL database, Redis optional. This is the simplest shape that meets the requirements, and modules have clear boundaries if they ever need to be split out.

```
┌──────────────┐  HTTPS /api/v1 (JSON)   ┌────────────────────────────┐     ┌────────────┐
│  apps/web    │ ───────────────────────▶│ apps/api (Express 5)       │────▶│ PostgreSQL │
│  React SPA   │ ◀── Socket.IO (wss) ────│  modules/* → services      │     └────────────┘
└──────────────┘                         │  access.service (authz)    │     ┌────────────┐
                                         │  realtime (Socket.IO)      │────▶│ Redis (opt)│
                                         │  jobs (due-soon reminders) │     └────────────┘
                                         └────────────────────────────┘
```

## Repository layout

```
apps/api      Express API, Drizzle schema + SQL migrations (drizzle/), tests
  src/config       env validation (zod)
  src/db           Drizzle schema, client, migrator, seed
  src/lib          logger, errors, crypto, mailer, storage, route registry, OpenAPI
  src/middleware   auth, error handler, rate limits
  src/modules/*    auth, users, workspaces, invitations, projects, tasks, comments,
                   labels, attachments, notifications, activity, reports, access
  src/realtime     Socket.IO server + room authorization
  src/jobs         due-date reminder job (idempotent)
apps/web      React 19 + Vite + Tailwind v4 SPA
  src/app          router, providers, app shell
  src/features/*   auth, workspaces, projects, tasks, notifications, reports, account
  src/components   shared UI primitives
packages/shared  zod schemas, enums and types shared by API and web
docs/            these documents
```

## Request flow

`route (validate with zod) → service (business rules + authorization via access.service) → Drizzle`. Route handlers contain no business logic. After a write commits, the service records an `ActivityLog` row and emits a Socket.IO event. Clients treat socket events only as cache-invalidation hints and refetch persisted state, so a reconnecting client can never miss data.

## Auth model

- Access token: JWT (HS256, 15 min) held **in memory** by the SPA and sent as `Authorization: Bearer`.
- Refresh token: 256-bit random opaque value in an `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/api/v1/auth`. Only its SHA-256 hash is stored.
- Rotation: each refresh revokes the presented token and issues a new one in the same _family_. If a revoked token is presented again (reuse), the whole family is revoked.
- CSRF: the cookie is only read by `/auth/refresh` and `/auth/logout`, which also require the `X-TaskFlow-Client` header. That header forces a CORS preflight, which only the allowed origin passes.

## Ordering

Board ordering uses a floating-point `position` per (project, status). A move sets the position to the midpoint of its new neighbours. When the gap gets too small, the column is renumbered inside the same transaction.

## Scaling notes

- Stateless API; scale horizontally behind a load balancer.
- For more than one instance, switch on the Socket.IO Redis adapter and Redis rate-limit store, and run the reminder job on one worker (see roadmap).
