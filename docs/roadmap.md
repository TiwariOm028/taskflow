# Roadmap

| Phase           | Scope                                                                                           | Status                                                            |
| --------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 0 Discovery     | PRD, architecture, ERD, API plan, security, decisions                                           | Done                                                              |
| 1 Foundation    | pnpm monorepo, TS, ESLint/Prettier, Drizzle + SQL migrations, health checks, Docker Compose, CI | Done                                                              |
| 2 Auth          | register/verify/login/refresh rotation/logout/forgot/reset, sessions                            | Done                                                              |
| 3 Workspace     | workspaces, members, invitations, roles                                                         | Done                                                              |
| 4 Projects      | CRUD, archive/restore, members, overview                                                        | Done                                                              |
| 5 Tasks         | CRUD, board drag/drop, list view + filters, subtasks, labels, comments, attachments             | Done                                                              |
| 6 Collaboration | Socket.IO rooms, activity feed, notifications, due-soon job                                     | Done                                                              |
| 7 Reports       | project analytics, workload, calendar                                                           | Done; timeline/Gantt + milestones UI next                         |
| 8 Advanced      | AI assistant, billing                                                                           | Designed, not built                                               |
| 9 Production    | Dockerfiles, CI, deploy docs                                                                    | Docs/configs done; first staging deploy needs your hosting choice |

## Next steps (ordered)

1. **Timeline & milestones**: the `Milestone` model already exists. Add CRUD endpoints and a horizontal timeline view.
2. **Custom statuses per project**: replace the `TaskStatus` enum with a `ProjectStatus` table, keeping five default rows.
3. **Scale-out**: `@socket.io/redis-adapter`, `rate-limit-redis`, and move the reminder job into BullMQ with a repeatable job.
4. **Email provider**: implement `Mailer` for Resend/SES/Postmark. The interface is already in `lib/mailer.ts`.
5. **Object storage**: implement `Storage` for S3 with signed URLs. Local disk is the default adapter.
6. **AI assistant** (feature-flagged `AI_ENABLED`): a server-side `AiProvider` adapter; endpoints for draft description, activity summary and risk flags. Untrusted task text goes in a delimited user block, never the system prompt. Output is returned as a suggestion the user must accept. Per-workspace daily quota.
7. **Billing**: `Workspace.plan` (FREE/PRO) is already stored. Add Stripe Checkout and a signed-webhook handler that is idempotent on `event.id`.
8. Expand Playwright coverage (the journey and mobile specs run in CI today) to settings, account and error flows.
