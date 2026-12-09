import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export default async function setup() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  process.loadEnvFile(path.resolve(here, '../.env.test'));
  const { runMigrations } = await import('../src/db/migrate.js');
  await runMigrations(process.env.DATABASE_URL);
  // Start every run from a clean database.
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const { rows } = await client.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  if (rows.length)
    await client.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`);
  await client.end();
}
