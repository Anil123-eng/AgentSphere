import { Pool } from 'pg';
const pool = new Pool({ connectionString: 'postgresql://agentsphere:agentsphere_dev_password@localhost:55432/agentsphere_test' });
try {
  const tables = await pool.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename");
  console.log('TABLES:', tables.rows.map(r => r.tablename).join('\n'));
  const mig = await pool.query("SELECT * FROM schema_migrations ORDER BY version").catch(e => ({ rows: [], error: e.message }));
  console.log('MIGRATIONS:', JSON.stringify(mig.rows));
} catch (e) { console.error('ERROR:', e.message); } finally { await pool.end(); }
