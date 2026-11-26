import { createServer } from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { closeDatabase } from './database/index.js';
import { startEmailReminders } from './features/instruction-emails/index.js';
import { startAlertSweep } from './features/alerts/index.js';
import { startWeeklyRequestSweep } from './features/progress/index.js';
import { startPurgeSweep } from './features/attachments/index.js';
import { provideEmailLink } from './features/access-links/index.js';
import { startDeliveryWorker } from './features/notifications/index.js';

const app = createApp({ trustProxy: env.NODE_ENV === 'production' ? 1 : false });
const server = createServer(app);

server.listen(env.PORT, () => logger.info({ port: env.PORT }, 'PCPC API listening'));
const stopDelivery = startDeliveryWorker(undefined, { linkProvider: provideEmailLink });
const stopReminders = startEmailReminders();
const stopAlerts = startAlertSweep();
const stopPurge = startPurgeSweep();
const stopWeeklyRequests = startWeeklyRequestSweep();

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Graceful shutdown started');
  stopDelivery();
  stopReminders();
  stopAlerts();
  stopPurge();
  stopWeeklyRequests();
  server.close(async (error) => {
    if (error) logger.error({ err: error }, 'HTTP server close failed');
    try {
      await closeDatabase();
      logger.info('Database pool closed');
      process.exitCode = error ? 1 : 0;
    } catch (closeError) {
      logger.error({ err: closeError }, 'Database pool close failed');
      process.exitCode = 1;
    }
  });
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
