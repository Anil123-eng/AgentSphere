import { closeDatabase } from './client.js';
import { logger } from '../lib/logger.js';
import { runMigrations } from './migrate.js';

try {
  const applied = await runMigrations();
  logger.info(
    { appliedCount: applied.length, migrations: applied },
    applied.length === 0 ? 'Database is up to date' : 'Database migrations complete',
  );
} catch (error) {
  logger.error({ err: error }, 'Database migration failed');
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
