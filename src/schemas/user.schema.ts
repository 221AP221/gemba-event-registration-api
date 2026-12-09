import { z } from 'zod';

// Accepts either a literal email ("jane@acme.test") or a "*@domain.tld"
// wildcard — see UserService/migration 20260101000004 for what each means.
const EMAIL_OR_WILDCARD = /^(?:[A-Za-z0-9._%+-]+|\*)@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export const createUserSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .regex(EMAIL_OR_WILDCARD, '"email" must be a valid email address, or a "*@domain.tld" wildcard'),
  name: z.string().trim().max(200).optional(),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
