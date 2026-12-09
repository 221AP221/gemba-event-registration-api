import rateLimit from 'express-rate-limit';
import { env, isTest } from '../config/env';

// Disabled during tests (including the deliberate concurrency-burst test)
// so it never masquerades as the capacity logic under test.
export const rateLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  limit: env.rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTest,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later' } },
});
