process.env.NODE_ENV = 'test';

import { db, closeDb } from '../src/db/knex';

// Truncate between tests instead of per-file migrate, for speed; the schema
// itself is prepared once in globalSetup.
export async function resetDb(): Promise<void> {
  await db.raw('TRUNCATE TABLE registrations, events RESTART IDENTITY CASCADE');
}

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await closeDb();
});
