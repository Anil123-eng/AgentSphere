import { createServer } from 'node:http';
import { createApp } from './app.js';
import { config } from './config.js';
import { closeDatabase } from './db/client.js';
import { closeRedis } from './lib/redis.js';
import { logger } from './lib/logger.js';

const app = createApp();
const server = createServer(app);

server.listen(config.port, () => {
  logger.info({ port: config.port, environment: config.nodeEnv }, 'AgentSphere API listening');
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Graceful shutdown started');

  const forceTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 15_000);
  forceTimer.unref();

  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'HTTP server failed to close cleanly');
      process.exitCode = 1;
    }
    try {
      await Promise.allSettled([closeRedis(), closeDatabase()]);
      logger.info('Graceful shutdown complete');
    } catch (closeError) {
      logger.error({ err: closeError }, 'Dependency shutdown failed');
      process.exitCode = 1;
    } finally {
      clearTimeout(forceTimer);
      process.exit();
    }
  });

  server.closeIdleConnections();
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
});
process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Uncaught exception; shutting down');
  void shutdown('uncaughtException');
});
