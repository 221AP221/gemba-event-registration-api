import Knex from 'knex';
import { env } from '../config/env';

/**
 * Single shared connection pool for the whole process. Pool size is driven
 * by the DATABASE_URL's `connection_limit` query param when present,
 * otherwise falls back to a sane default.
 */
export const db = Knex({
  client: 'pg',
  connection: env.databaseUrl,
  pool: { min: 2, max: readPoolMaxFromUrl(env.databaseUrl) ?? 10 },
});

function readPoolMaxFromUrl(url: string): number | undefined {
  try {
    const parsed = new URL(url);
    const limit = parsed.searchParams.get('connection_limit');
    return limit ? Number(limit) : undefined;
  } catch {
    return undefined;
  }
}

export async function closeDb(): Promise<void> {
  await db.destroy();
}
