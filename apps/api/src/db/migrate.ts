import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

/** Applies SQL migrations in ./drizzle. Safe to run on every deploy (idempotent, transactional). */
export async function runMigrations(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('DATABASE_URL is not set');
  const here = path.dirname(fileURLToPath(import.meta.url));
  // Works from src/db (tsx) and from dist/ (bundled): first candidate that exists wins.
  const folder =
    process.env.MIGRATIONS_DIR ??
    [path.resolve(here, '../../drizzle'), path.resolve(here, '../drizzle')].find((p) =>
      existsSync(path.join(p, 'meta')),
    );
  if (!folder) throw new Error('Migrations folder not found; set MIGRATIONS_DIR');
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: folder });
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  runMigrations()
    .then(() => console.warn('Migrations applied'))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
