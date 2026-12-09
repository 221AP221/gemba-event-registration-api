import dotenv from 'dotenv';
import path from 'path';

// Allow overriding which env file to load (used by tests: NODE_ENV=test
// loads .env.test automatically before anything else imports this module).
const envFile = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
dotenv.config({ path: path.resolve(process.cwd(), envFile) });

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: required('DATABASE_URL'),
  logLevel: process.env.LOG_LEVEL ?? 'info',
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX ?? 120),
  // Lightweight admin override for cancelling any registration (see
  // RegistrationService.cancel). Optional by design: if unset, the
  // X-Admin-Key path is simply never satisfiable, so only a registrant's
  // own cancellation token works. This is intentionally not a full
  // auth/session system — see README "Known Limitations" for the trade-off.
  adminApiKey: process.env.ADMIN_API_KEY,
  // Optional registrant allowlist (the `users` table). OFF by default, so by
  // default ANY syntactically valid e-mail can register — as the assignment
  // describes. Set ENFORCE_EMAIL_ALLOWLIST=true to restrict registration to
  // allowlisted e-mails / *@domain wildcards (see README "Registrant allowlist").
  enforceEmailAllowlist: (process.env.ENFORCE_EMAIL_ALLOWLIST ?? 'false').trim().toLowerCase() === 'true',
};

export const isTest = env.nodeEnv === 'test';
