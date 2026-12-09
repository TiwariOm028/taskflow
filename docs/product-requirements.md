# TaskFlow — Product Requirements

TaskFlow is a multi-tenant project-management SaaS for individuals, startups and teams: one place to plan work, coordinate people, track execution and understand project health.

## Users and roles

| Role                                    | Scope                                                                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Platform administrator                  | Operational access only (DB/infra). No in-app super-admin account exists; tenant controls are never bypassed by the app. |
| Workspace **Owner**                     | Everything in the workspace: settings, archive, members, invitations, roles, all projects.                               |
| Workspace **Manager** (project manager) | Create projects; fully manage projects they own or are a project `MANAGER` of.                                           |
| Workspace **Member** (team member)      | Access projects that are workspace-visible or that they belong to; create and update tasks, comment, attach files.       |

See the permission matrix in [security.md](security.md).

## Key journey (Definition of Done)

sign up → verify email (dev mail log) → create workspace → invite teammate → teammate accepts → create project → create and assign a task → drag the task across the board → comment with @mention → assignee sees a real-time notification → open project analytics.

## Functional scope

| Module                                                                                                | Status in this release                                  |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| A. Auth & account: register, verify, login, logout, refresh rotation, forgot/reset, profile, sessions | **Built**                                               |
| B. Workspaces, members, invitations, roles                                                            | **Built**                                               |
| C. Projects, project members, overview                                                                | **Built**                                               |
| D. Tasks: statuses, priorities, assignees, subtasks, labels, comments, attachments, board + list      | **Built**                                               |
| E. Real-time (Socket.IO), activity feed, notifications, due-soon reminders                            | **Built**                                               |
| F. Analytics, calendar                                                                                | **Built** (timeline/Gantt and milestones UI deferred)   |
| G. AI assistant                                                                                       | Deferred: adapter design in roadmap                     |
| H. Billing                                                                                            | Deferred: `plan` field + feature-flag design in roadmap |

## Non-functional

- Tenant isolation enforced server-side on every HTTP route and socket room, with automated cross-tenant tests.
- Responsive, keyboard-accessible UI with loading, empty, error and confirmation states; light/dark theme.
- Structured logs, health/readiness endpoints, OpenAPI docs generated from the implemented routes.
