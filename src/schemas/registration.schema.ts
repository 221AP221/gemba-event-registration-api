import { z } from 'zod';

// Accepts the assignment brief's literal field names ("name", "email") as
// aliases for this API's richer internal names ("participantName",
// "participantEmail"). Either naming works; if both are sent, the explicit
// participantName/participantEmail value wins.
function normalizeRegistrationAliases(val: unknown): unknown {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    const v = { ...(val as Record<string, unknown>) };
    if (v.participantName === undefined && typeof v.name === 'string') v.participantName = v.name;
    if (v.participantEmail === undefined && typeof v.email === 'string') v.participantEmail = v.email;
    return v;
  }
  return val;
}

export const createRegistrationSchema = z.preprocess(
  normalizeRegistrationAliases,
  z.object({
    participantName: z.string().trim().min(1, '"participantName" (or "name") is required').max(200),
    participantEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email('"participantEmail" (or "email") must be a valid email'),
  }),
);

export type CreateRegistrationInput = z.infer<typeof createRegistrationSchema>;

export const registrationIdParamSchema = z.object({
  id: z.string().uuid('id must be a valid UUID'),
  registrationId: z.string().uuid('registrationId must be a valid UUID'),
});
