import crypto from 'crypto';
import { Knex } from 'knex';
import { db } from '../db/knex';
import { env } from '../config/env';
import { EventRow, RegistrationRow } from '../db/types';
import {
  DuplicateRegistrationError,
  EmailNotAllowedError,
  EventFullError,
  EventInPastError,
  ForbiddenError,
  NotFoundError,
} from '../errors/AppError';
import { CreateRegistrationInput } from '../schemas/registration.schema';
import { userService } from './user.service';

const POSTGRES_UNIQUE_VIOLATION = '23505';

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === POSTGRES_UNIQUE_VIOLATION;
}

export class RegistrationService {
  constructor(private readonly conn: Knex = db) {}

  /**
   * Whether `email` matches at least one existing registration, anywhere
   * (any event), case-insensitively/trimmed. Used only by the test panel's
   * login screen (see routes/users.routes.ts) to verify a visitor typed an
   * email that actually registered for something before treating them as
   * logged in — rather than silently accepting any string as an "identity".
   * This is NOT an authorization check (cancel/list still enforce ownership
   * per-registration via `emailsMatch`/`isValidAdminKey` as before); it only
   * gates the login screen's UX.
   */
  async emailHasAnyRegistration(email: string): Promise<boolean> {
    const row = await this.conn('registrations')
      .whereRaw('LOWER(TRIM(participant_email)) = LOWER(TRIM(?))', [email])
      .first('id');
    return !!row;
  }

  /**
   * Cross-event view of everything a given email is registered for — backs
   * the test panel's "Mənim qeydiyyatlarım" (My Registrations) list for a
   * logged-in İstifadəçi. A join rather than N separate per-event lookups:
   * one query regardless of how many events the person has registered for.
   * Ordered newest-registration-first so a just-made registration appears
   * at the top.
   */
  async listByEmail(email: string): Promise<
    Array<{
      registrationId: string;
      eventId: string;
      eventTitle: string;
      startsAt: string;
      location: string | null;
    }>
  > {
    const rows = await this.conn('registrations as r')
      .join('events as e', 'e.id', 'r.event_id')
      .whereRaw('LOWER(TRIM(r.participant_email)) = LOWER(TRIM(?))', [email])
      .orderBy('r.created_at', 'desc')
      .select(
        'r.id as registrationId',
        'e.id as eventId',
        'e.title as eventTitle',
        'e.starts_at as startsAt',
        'e.location as location',
      );
    return rows as Array<{
      registrationId: string;
      eventId: string;
      eventTitle: string;
      startsAt: string;
      location: string | null;
    }>;
  }

  /**
   * Registers a participant for an event.
   *
   * Concurrency design: capacity is enforced with a single conditional
   * UPDATE — `registered_count = registered_count + 1 WHERE registered_count
   * < capacity` — executed inside a transaction. Postgres takes a row lock
   * on the target event for the duration of the UPDATE; a second concurrent
   * transaction targeting the same event blocks until the first commits or
   * rolls back, then re-evaluates the WHERE clause against the now-current
   * row. This makes "claim a spot" atomic without needing an explicit
   * SELECT ... FOR UPDATE, and it naturally serializes only the requests
   * that target the *same* event — registrations for different events are
   * never blocked by each other.
   *
   * Duplicate-registration prevention is a separate concern, enforced by the
   * DB unique index on (event_id, participant_email); a violation there
   * rolls back the whole transaction, including the capacity increment, so
   * a duplicate attempt never consumes a spot.
   */
  async register(eventId: string, input: CreateRegistrationInput): Promise<RegistrationRow> {
    // Optional allowlist gate (ENFORCE_EMAIL_ALLOWLIST=true; off by default).
    // When enabled it applies to EVERY caller, admin included (see
    // migration 20260101000004 / UserService): an email that isn't a
    // pre-approved system user can't register for anything, full stop.
    // Checked before the transaction below (no point taking a row lock on
    // the event just to reject the request a moment later).
    if (env.enforceEmailAllowlist && !(await userService.isEmailAllowed(input.participantEmail))) {
      throw new EmailNotAllowedError();
    }

    return this.conn.transaction(async (trx) => {
      const [claimedEvent] = (await trx('events')
        .where({ id: eventId })
        .andWhere('registered_count', '<', trx.raw('capacity'))
        .update({ registered_count: trx.raw('registered_count + 1'), updated_at: trx.fn.now() })
        .returning('*')) as EventRow[];

      if (!claimedEvent) {
        const exists = (await trx('events').where({ id: eventId }).first()) as EventRow | undefined;
        if (!exists) throw new NotFoundError('Event');
        throw new EventFullError();
      }

      if (new Date(claimedEvent.starts_at).getTime() <= Date.now()) {
        throw new EventInPastError();
      }

      try {
        const [registration] = (await trx('registrations')
          .insert({
            event_id: eventId,
            participant_name: input.participantName,
            participant_email: input.participantEmail,
            cancellation_token: crypto.randomUUID(),
          })
          .returning('*')) as RegistrationRow[];
        return registration;
      } catch (err) {
        if (isUniqueViolation(err)) throw new DuplicateRegistrationError();
        throw err;
      }
    });
  }

  /**
   * Cancels a registration and releases its capacity slot atomically.
   *
   * Ownership model (see README "Ownership model for cancellation" for the
   * full rationale — this is deliberately lightweight, not a session/auth
   * system): the caller must present ONE of —
   *   - `cancellationToken` matching the secret handed back, once, in the
   *     create-registration response (self-service, device-bound: the
   *     browser that registered cancels it), or
   *   - `participantEmail` matching the email this registration was made
   *     with, case-insensitively (self-service "login": works from any
   *     device, since the registrant already knows their own email — no
   *     password, no session, just "prove you know what you registered
   *     with"), or
   *   - `isAdmin: true`, set by the controller only after it has verified
   *     an `X-Admin-Key` header against ADMIN_API_KEY (organizer override:
   *     cancel anyone's registration).
   * None present/matching -> 403.
   */
  async cancel(
    eventId: string,
    registrationId: string,
    auth: { cancellationToken?: string; participantEmail?: string; isAdmin: boolean },
  ): Promise<void> {
    await this.conn.transaction(async (trx) => {
      const registration = (await trx('registrations')
        .where({ id: registrationId, event_id: eventId })
        .first()) as RegistrationRow | undefined;

      if (!registration) {
        // Distinguish *why* nothing was found: the event itself may not
        // exist (most common real mistake — a stale/deleted event id), vs.
        // the event exists but this registration id/event-id pair doesn't.
        const eventExists = await trx('events').where({ id: eventId }).first('id');
        if (!eventExists) throw new NotFoundError('Event');
        throw new NotFoundError('Registration');
      }

      const authorized =
        auth.isAdmin ||
        tokensMatch(auth.cancellationToken, registration.cancellation_token) ||
        emailsMatch(auth.participantEmail, registration.participant_email);

      if (!authorized) {
        throw new ForbiddenError(
          'You can only cancel your own registration. Provide the X-Cancellation-Token you received when you ' +
            "registered, or the X-Participant-Email you registered with, or an organizer's X-Admin-Key.",
        );
      }

      await trx('registrations').where({ id: registrationId }).del();
      await trx('events')
        .where({ id: eventId })
        .update({ registered_count: trx.raw('registered_count - 1'), updated_at: trx.fn.now() });
    });
  }
}

/**
 * Constant-time comparison so a cancellation attempt can't be used to brute
 * force a token one character at a time via response-time differences.
 * Both inputs must be the same length for `timingSafeEqual`, so a length
 * mismatch (including a missing supplied token) is rejected up front.
 */
function tokensMatch(supplied: string | undefined, actual: string): boolean {
  if (!supplied || supplied.length !== actual.length) return false;
  return crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(actual));
}

/**
 * Email isn't a secret (it's shown back in duplicate-check errors, and was
 * already visible to whoever the registrant may have told), so this is NOT
 * timing-safe-compared like a token — a simple case-insensitive, trimmed
 * equality is the right tool here, matching how "log in with the email you
 * used" is understood everywhere else.
 */
export function emailsMatch(supplied: string | undefined, actual: string): boolean {
  if (!supplied) return false;
  return supplied.trim().toLowerCase() === actual.trim().toLowerCase();
}

/**
 * Constant-time check of the supplied X-Admin-Key against ADMIN_API_KEY.
 * Both sides are trimmed before comparing: a `.env` file saved on Windows
 * (or pasted with a trailing newline) can carry a stray trailing `\r` or
 * space that would otherwise make an otherwise-correct key silently fail
 * to match — trimming is the defensive, expected behavior here, not a
 * security weakening (the key space isn't reduced in any meaningful way).
 */
export function isValidAdminKey(supplied: string | undefined): boolean {
  const expected = env.adminApiKey?.trim();
  const given = supplied?.trim();
  if (!expected || !given || given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export const registrationService = new RegistrationService();
