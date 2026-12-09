import { createApp } from './app';
import { env } from './config/env';
import { closeDb, db } from './db/knex';
import { logger } from './utils/logger';

async function main() {
  // Fail fast if the database is unreachable instead of starting and
  // serving 500s for every request.
  await db.raw('SELECT 1');

  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info(`GEMBA API listening on port ${env.port} (${env.nodeEnv})`);
    logger.info(`Swagger docs: http://localhost:${env.port}/docs`);
  });

  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down gracefully`);
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
    // Force-exit if graceful shutdown hangs.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error({ err }, 'Failed to start server');
  process.exit(1);
});
