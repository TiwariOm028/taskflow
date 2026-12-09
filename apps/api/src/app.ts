import express, { Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { sql } from 'drizzle-orm';
import { db } from './db/client.js';
import { buildOpenApi } from './lib/openapi.js';
import { devMailer } from './lib/mailer.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { globalLimiter } from './middleware/rate-limit.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { workspacesRouter } from './modules/workspaces/workspaces.routes.js';
import { invitationsRouter } from './modules/invitations/invitations.routes.js';
import { projectsRouter } from './modules/projects/projects.routes.js';
import { tasksRouter } from './modules/tasks/tasks.routes.js';
import { labelsRouter } from './modules/labels/labels.routes.js';
import { commentsRouter } from './modules/comments/comments.routes.js';
import { attachmentsRouter } from './modules/attachments/attachments.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = (req.headers['x-request-id'] as string) || randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/ready' },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-TaskFlow-Client', 'X-Request-Id'],
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Liveness and readiness
  app.get('/health', (_req, res) => void res.json({ status: 'ok', uptime: process.uptime() }));
  app.get('/ready', async (_req, res) => {
    try {
      await db.execute(sql`SELECT 1`);
      res.json({ status: 'ready', db: 'ok' });
    } catch {
      res.status(503).json({ status: 'not-ready', db: 'unreachable' });
    }
  });

  const api = Router();
  api.use(globalLimiter);
  for (const r of [
    authRouter,
    usersRouter,
    workspacesRouter,
    invitationsRouter,
    projectsRouter,
    tasksRouter,
    labelsRouter,
    commentsRouter,
    attachmentsRouter,
    notificationsRouter,
  ]) {
    api.use(r);
  }
  const spec = buildOpenApi();
  api.get('/openapi.json', (_req, res) => void res.json(spec));
  api.use(
    '/docs',
    helmet({ contentSecurityPolicy: false }),
    swaggerUi.serve,
    swaggerUi.setup(spec),
  );
  if (!env.isProd) {
    api.get('/dev/mail', (_req, res) => void res.json({ data: devMailer.outbox }));
  }
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
