import request from 'supertest';
import { db } from '../src/db/knex';
import { app, validEventPayload } from './helpers';

const BASE = '/api/v1/events';

/**
 * These tests exist to prove the one requirement that matters most for this
 * assignment: under real concurrent load, the event can never be
 * over-booked and a participant can never register twice, even when many
 * requests race for the same last spot at the same instant.
 *
 * Correctness is checked three ways for each scenario:
 *   1. The HTTP response count (exactly `capacity` succeed with 201).
 *   2. The row count in `registrations` (ground truth, independent of what
 *      the API claims).
 *   3. `events.registered_count` (the counter the capacity check relies on)
 *      matches both of the above — i.e. no drift between the counter and
 *      the Registration rows it's supposed to track.
 */
describe('Concurrent registration (capacity + duplicate safety)', () => {
  it('never overbooks: exactly `capacity` of N simultaneous requests succeed', async () => {
    const capacity = 5;
    const concurrentRequests = 30;
    const event = await request(app).post(BASE).send(validEventPayload({ capacity }));
    const eventId = event.body.id as string;

    const requests = Array.from({ length: concurrentRequests }, (_, i) =>
      request(app)
        .post(`${BASE}/${eventId}/registrations`)
        .send({ participantName: `Participant ${i}`, participantEmail: `p${i}@example.com` }),
    );

    const results = await Promise.all(requests);

    const succeeded = results.filter((r) => r.status === 201);
    const full = results.filter((r) => r.status === 409 && r.body.error.code === 'EVENT_FULL');

    expect(succeeded).toHaveLength(capacity);
    expect(full).toHaveLength(concurrentRequests - capacity);

    const { rows } = await db.raw('SELECT COUNT(*)::int AS count FROM registrations WHERE event_id = ?', [eventId]);
    expect(rows[0].count).toBe(capacity);

    const eventRow = await db('events').where({ id: eventId }).first();
    expect(eventRow.registered_count).toBe(capacity);
    expect(eventRow.registered_count).toBeLessThanOrEqual(eventRow.capacity);
  });

  it('never double-registers: concurrent requests with the same email only create one registration', async () => {
    const event = await request(app).post(BASE).send(validEventPayload({ capacity: 20 }));
    const eventId = event.body.id as string;
    const sameEmail = 'race-condition@example.com';

    const requests = Array.from({ length: 15 }, (_, i) =>
      request(app)
        .post(`${BASE}/${eventId}/registrations`)
        .send({ participantName: `Attempt ${i}`, participantEmail: sameEmail }),
    );

    const results = await Promise.all(requests);
    const succeeded = results.filter((r) => r.status === 201);
    const duplicates = results.filter((r) => r.status === 409 && r.body.error.code === 'DUPLICATE_REGISTRATION');

    expect(succeeded).toHaveLength(1);
    expect(duplicates).toHaveLength(14);

    const { rows } = await db.raw(
      'SELECT COUNT(*)::int AS count FROM registrations WHERE event_id = ? AND participant_email = ?',
      [eventId, sameEmail],
    );
    expect(rows[0].count).toBe(1);

    // A duplicate attempt must not have consumed a capacity slot even though
    // it shares a transaction with the (rolled-back) increment.
    const eventRow = await db('events').where({ id: eventId }).first();
    expect(eventRow.registered_count).toBe(1);
  });

  it('holds under mixed concurrent load: multiple events, multiple participants, some duplicates', async () => {
    const eventA = await request(app).post(BASE).send(validEventPayload({ capacity: 3 }));
    const eventB = await request(app).post(BASE).send(validEventPayload({ capacity: 3 }));
    const idA = eventA.body.id as string;
    const idB = eventB.body.id as string;

    const requests = [
      ...Array.from({ length: 10 }, (_, i) =>
        request(app)
          .post(`${BASE}/${idA}/registrations`)
          .send({ participantName: `A${i}`, participantEmail: `a${i}@example.com` }),
      ),
      ...Array.from({ length: 10 }, (_, i) =>
        request(app)
          .post(`${BASE}/${idB}/registrations`)
          .send({ participantName: `B${i}`, participantEmail: `b${i % 7}@example.com` }), // some repeats
      ),
    ];

    const results = await Promise.all(requests);
    const resultsA = results.slice(0, 10);
    const resultsB = results.slice(10);

    expect(resultsA.filter((r) => r.status === 201)).toHaveLength(3);

    const eventARow = await db('events').where({ id: idA }).first();
    const eventBRow = await db('events').where({ id: idB }).first();
    expect(eventARow.registered_count).toBeLessThanOrEqual(eventARow.capacity);
    expect(eventBRow.registered_count).toBeLessThanOrEqual(eventBRow.capacity);

    const { rows: regsA } = await db.raw('SELECT COUNT(*)::int AS count FROM registrations WHERE event_id = ?', [idA]);
    const { rows: regsB } = await db.raw('SELECT COUNT(*)::int AS count FROM registrations WHERE event_id = ?', [idB]);
    expect(regsA[0].count).toBe(eventARow.registered_count);
    expect(regsB[0].count).toBe(eventBRow.registered_count);
    expect(resultsB.filter((r) => r.status === 201).length).toBeGreaterThan(0);
  });
});
