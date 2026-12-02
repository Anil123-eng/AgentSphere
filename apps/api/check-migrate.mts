import { runMigrations } from './src/db/migrate.js';

try {
  const applied = await runMigrations();
  console.log('MIGRATIONS APPLIED:', JSON.stringify(applied));
  console.log('SUCCESS: runMigrations completed without error');
} catch (error) {
  console.error('FAILED:', (error as Error).message);
  process.exit(1);
}
