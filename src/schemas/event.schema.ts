import { z } from 'zod';

// Coerces a bare "YYYY-MM-DD" date into a full ISO 8601 datetime (midnight
// UTC), so a plain date string is accepted as well as a full timestamp.
function coerceToIsoDatetime(val: unknown): unknown {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
    return `${val}T00:00:00.000Z`;
  }
  return val;
}

// Accepts the assignment brief's literal field names ("name", "date") as
// aliases for this API's richer internal names ("title", "startsAt"),
// which also carry an optional description/location. Either naming works;
// if both are sent, the explicit title/startsAt value wins.
function normalizeEventAliases(val: unknown): unknown {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    const v = { ...(val as Record<string, unknown>) };
    if (v.title === undefined && typeof v.name === 'string') v.title = v.name;
    if (v.startsAt === undefined && v.date !== undefined) {
      v.startsAt = coerceToIsoDatetime(v.date);
    } else if (typeof v.startsAt === 'string') {
      v.startsAt = coerceToIsoDatetime(v.startsAt);
    }
    return v;
  }
  return val;
}

const eventFields = {
  title: z.string().trim().min(1, '"title" (or "name") is required').max(200),
  description: z.string().trim().max(5000).optional(),
  location: z.string().trim().max(200).optional(),
  startsAt: z
    .string()
    .datetime({ message: '"startsAt" (or "date") must be an ISO 8601 datetime, or a YYYY-MM-DD date' }),
  capacity: z.number().int().positive('capacity must be a positive integer'),
};

export const createEventSchema = z.preprocess(normalizeEventAliases, z.object(eventFields));
export type CreateEventInput = z.infer<typeof createEventSchema>;

export const updateEventSchema = z.preprocess(normalizeEventAliases, z.object(eventFields).partial());
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

export const listEventsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  // Default page size is intentionally small (12, not the old 20/50): with
  // many events on the board, rendering everything on one screen at once is
  // itself the performance/usability problem this paginates away — the
  // panel's home view is meant to read like a real event platform's
  // "recently added" feed, not a full database dump.
  pageSize: z.coerce.number().int().positive().max(100).default(12),
  upcomingOnly: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  // Case-insensitive substring match against title/location/description —
  // lets the panel's search bar find any event regardless of which page of
  // the "recently added" feed it would otherwise fall on.
  search: z.string().trim().max(200).optional(),
  sort: z.enum(['createdAt_desc', 'startsAt_asc', 'startsAt_desc']).default('createdAt_desc'),
});
export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;

export const eventIdParamSchema = z.object({
  id: z.string().uuid('id must be a valid UUID'),
});

export const listRegistrationsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});
export type ListRegistrationsQuery = z.infer<typeof listRegistrationsQuerySchema>;
