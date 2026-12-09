export default async function globalTeardown(): Promise<void> {
  // Nothing to tear down globally; each test file closes its own db handle
  // in setup.ts's afterAll hook.
}
