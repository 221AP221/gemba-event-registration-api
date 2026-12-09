/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: '.',
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  globalSetup: '<rootDir>/tests/globalSetup.ts',
  globalTeardown: '<rootDir>/tests/globalTeardown.ts',
  testTimeout: 20000,
  // Integration tests share one Postgres instance; running test files in
  // parallel workers would race on truncation. `npm test` already passes
  // --runInBand, this is a safety net if jest is invoked directly.
  maxWorkers: 1,
};
