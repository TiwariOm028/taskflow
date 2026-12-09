import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { env } from '../config/env.js';
import * as schema from './schema.js';

export const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: env.isTest ? 5 : 20 });
export const db = drizzle(pool, { schema, casing: undefined });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;

/** Postgres unique_violation (23505), unwrapping Drizzle's query error wrapper. */
export function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === '23505' || e?.cause?.code === '23505';
}

/** Columns safe to expose for other users. */
export const userSummaryColumns = { id: true, name: true, email: true, avatarUrl: true } as const;
