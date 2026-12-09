import { execSync } from 'child_process';

// Ensures the test database schema is up to date before any test file runs.
// Safe to run repeatedly — knex no-ops when there's nothing new to migrate.
export default async function globalSetup(): Promise<void> {
  process.env.NODE_ENV = 'test';
  execSync('npx knex migrate:latest', {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'test' },
  });
}
