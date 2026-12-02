import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { PoolClient } from 'pg';
import { config } from '../config.js';
import { logger } from '../lib/logger.js';
import { pool } from './client.js';

interface AppliedMigration {
  version: string;
  checksum: string;
}

function migrationsDirectory(): string {
  const candidates = [
    config.migrationsDir,
    resolve(process.cwd(), 'migrations'),
    resolve(process.cwd(), 'apps/api/migrations'),
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }

  throw new Error(`Could not locate database migrations. Tried: ${candidates.join(', ')}`);
}

async function applyMigrations(client: PoolClient): Promise<string[]> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const directory = migrationsDirectory();
  const files = (await readdir(directory))
    .filter((file) => file.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  const appliedResult = await client.query<AppliedMigration>(
    'SELECT version, checksum FROM schema_migrations',
  );
  const applied = new Map(appliedResult.rows.map((row) => [row.version, row.checksum]));
  const newlyApplied: string[] = [];

  for (const file of files) {
    const sql = await readFile(resolve(directory, file), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const priorChecksum = applied.get(file);

    if (priorChecksum !== undefined) {
      if (priorChecksum !== checksum) {
        throw new Error(
          `Migration ${file} was modified after being applied. Create a new migration instead.`,
        );
      }
      continue;
    }

    logger.info({ migration: file }, 'Applying database migration');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [
        file,
        checksum,
      ]);
      await client.query('COMMIT');
      newlyApplied.push(file);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }

  return newlyApplied;
}

export async function runMigrations(): Promise<string[]> {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('agentsphere_schema_migrations'))");
    return await applyMigrations(client);
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock(hashtext('agentsphere_schema_migrations'))");
    } finally {
      client.release();
    }
  }
}
