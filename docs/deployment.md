# Deployment & Operations

## Topology

- **web**: static SPA (nginx image, or any CDN/static host).
- **api**: stateless Node container (`apps/api/Dockerfile`), with `/health` (liveness) and `/ready` (DB check).
- **PostgreSQL 16**: managed (RDS, Cloud SQL, Neon, Supabase…), TLS required.
- **Redis**: optional in v1. Needed once you run more than one API instance (see below).
- **Object storage**: v1 writes uploads to `STORAGE_DIR`. Mount a persistent volume, or implement the S3 adapter (roadmap 5) before scaling out.

Serve web and API from the **same site** (for example `app.example.com` and `app.example.com/api` through a reverse proxy, like `apps/web/nginx.conf`). The refresh cookie is `SameSite=Strict`. If the API must live on another origin, set `VITE_API_URL` at build time and `WEB_ORIGIN` on the API, and keep both under one registrable domain.

## Environment variables (API)

| Variable                                              | Required | Notes                                                                                     |
| ----------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------- |
| `NODE_ENV`                                            | yes      | `production`                                                                              |
| `DATABASE_URL`                                        | yes      | Postgres URL; add `sslmode=require` for managed DBs                                       |
| `JWT_ACCESS_SECRET`                                   | yes      | ≥ 32 random chars, from your secret manager; rotating it signs everyone out within 15 min |
| `WEB_ORIGIN`                                          | yes      | Exact browser origin allowed by CORS (e.g. `https://app.example.com`)                     |
| `APP_URL`                                             | yes      | Base URL used in email links                                                              |
| `PORT`                                                | no       | Default 4000                                                                              |
| `COOKIE_SECURE`                                       | no       | Defaults to `true` in production. Never disable it behind HTTPS                           |
| `ACCESS_TOKEN_TTL_SECONDS` / `REFRESH_TOKEN_TTL_DAYS` | no       | 900 / 30                                                                                  |
| `STORAGE_DIR` / `MAX_UPLOAD_MB`                       | no       | `/app/uploads` in the image / 10                                                          |
| `LOG_LEVEL`                                           | no       | `info`                                                                                    |
| `REMINDER_INTERVAL_MS`                                | no       | Due-soon job interval (default 5 min)                                                     |
| `MAIL_DRIVER` / `MAIL_FROM`                           | no       | Only `log` exists today. Add a provider adapter before launch (roadmap 4)                 |
| `MIGRATIONS_DIR`                                      | no       | Override the migrations path                                                              |

Web build: `VITE_API_URL` (empty when served same-origin).

## Release procedure

1. CI must be green: format, lint, typecheck, unit/integration tests, build, Playwright.
2. Build images: `docker build -f apps/api/Dockerfile -t taskflow-api:$SHA .` and `docker build -f apps/web/Dockerfile -t taskflow-web:$SHA .`
3. **Staging first.** Run migrations as a one-off job: `docker run --rm -e DATABASE_URL=… taskflow-api:$SHA node dist/migrate.js`
4. Deploy staging, then smoke-test: `/ready` returns 200; sign up, verify (staging mail), create workspace, project and task, drag on the board, comment.
5. Promote the same image tags to production: run the migration job, then roll out the API (rolling update; health check `/health`), then the web build.

**Never** run `pnpm db:seed` or truncate commands against production. The seed script refuses when `NODE_ENV=production`.

## Migrations & rollback

- Migrations are plain SQL in `apps/api/drizzle/`, applied in order inside a transaction and tracked in `drizzle.__drizzle_migrations`.
- Write **expand/contract** changes: add nullable columns or new tables first, deploy code that uses them, then remove old columns in a later release. This keeps the previous image compatible, so an app rollback is just redeploying the previous tag.
- Drizzle has no automatic "down" migrations. For a bad migration, write a forward-fixing migration. In an emergency, restore from backup (below).

## Backups & restore

- Turn on the managed provider's automated daily snapshots plus point-in-time recovery (7–30 days).
- Weekly logical backup to separate storage: `pg_dump --format=custom "$DATABASE_URL" > taskflow-$(date +%F).dump`
- Restore drill (quarterly): `pg_restore --clean --no-owner -d "$RESTORE_URL" taskflow-YYYY-MM-DD.dump`, run `/ready` against it, and spot-check a workspace.
- Back up the uploads volume or bucket on the same schedule, or use bucket versioning.

## Monitoring

- **Uptime:** external check on `https://app.example.com/health` every minute, and alert on `/ready` failures.
- **Logs:** the API writes structured JSON (pino) to stdout, with `x-request-id` correlation. Ship to your log platform. Secrets, cookies and authorization headers are redacted.
- **Errors:** the integration point is `middleware/error.ts` (unhandled errors are logged there). Add Sentry or similar by calling its `captureException` in that handler and initializing it in `server.ts`.
- **Metrics to alert on:** 5xx rate, p95 latency, DB connections, 429 rate (abuse), failed logins.

## Scaling out (more than one API instance)

1. Add `@socket.io/redis-adapter` so broadcasts reach clients on every instance.
2. Swap the rate-limit store for `rate-limit-redis`.
3. Run the due-soon reminder on one worker only (or move it to BullMQ). It is idempotent, so a brief overlap is harmless.
4. Move uploads to S3-compatible storage.

## Security checklist before go-live

- [ ] HTTPS everywhere, HSTS on the proxy
- [ ] `WEB_ORIGIN`, `APP_URL` set to production origins; `COOKIE_SECURE` not disabled
- [ ] `JWT_ACCESS_SECRET` from a secret manager, not committed
- [ ] Real email provider configured (verification and reset links must arrive)
- [ ] DB user has least privilege; backups verified by a restore drill
- [ ] Legal pages replaced with reviewed text; sample testimonial removed
