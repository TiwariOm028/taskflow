import { createServer } from 'node:http';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { createSocketServer } from './realtime/socket.js';
import { startReminderJob } from './jobs/reminders.js';
import { logger } from './lib/logger.js';
import { pool } from './db/client.js';

const app = createApp();
const http = createServer(app);
const io = createSocketServer(http);
const stopJob = startReminderJob(env.REMINDER_INTERVAL_MS);

http.listen(env.PORT, () =>
  logger.info(`TaskFlow API listening on :${env.PORT} (${env.NODE_ENV})`),
);

async function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down');
  stopJob();
  await io.close();
  http.close();
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
