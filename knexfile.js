const envFile = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
require('dotenv').config({ path: envFile });

/**
 * Knex configuration, keyed by NODE_ENV. Migrations are plain JS (no ts-node
 * needed for the CLI); the running app talks to the same database through a
 * typed knex instance in src/db/knex.ts.
 */
const base = {
  client: 'pg',
  pool: { min: 2, max: 10 },
  migrations: {
    directory: './migrations',
    tableName: 'knex_migrations',
  },
};

module.exports = {
  development: {
    ...base,
    connection: process.env.DATABASE_URL,
  },
  test: {
    ...base,
    connection: process.env.DATABASE_URL,
    pool: { min: 1, max: 25 },
  },
  production: {
    ...base,
    connection: process.env.DATABASE_URL,
    pool: { min: 2, max: Number(process.env.DB_POOL_MAX) || 20 },
  },
};
