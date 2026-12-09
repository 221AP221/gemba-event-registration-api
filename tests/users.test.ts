import request from 'supertest';
import { env } from '../src/config/env';
import { app } from './helpers';
import { validEventPayload, validRegistrationPayload } from './helpers';

// Session gating (403 for unknown e-mails) applies in allowlist-enforcing mode.
beforeAll(() => { env.enforceEmailAllowlist = true; });
afterAll(() => { env.enforceEmailAllowlist = false; });

describe('GET /api/v1/users/session', () => {
  it('returns 200 {role: "user", email} when the email has an existing registration', async () => {
    const eventRes = await request(app).post('/api/v1/events').send(validEventPayload());
    const registrationPayload = validRegistrationPayload();
    await request(app)
      .post(`/api/v1/events/${eventRes.body.id}/registrations`)
      .send(registrationPayload);

    const res = await request(app)
      .get('/api/v1/users/session')
      .set('X-Participant-Email', registrationPayload.participantEmail);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ role: 'user', email: registrationPayload.participantEmail });
  });

  it('matches case-insensitively and ignores surrounding whitespace', async () => {
    const eventRes = await request(app).post('/api/v1/events').send(validEventPayload());
    const registrationPayload = validRegistrationPayload({ participantEmail: 'Mixed.Case@Example.com' });
    await request(app)
      .post(`/api/v1/events/${eventRes.body.id}/registrations`)
      .send(registrationPayload);

    const res = await request(app)
      .get('/api/v1/users/session')
      .set('X-Participant-Email', '  mixed.case@example.com  ');
    expect(res.status).toBe(200);
  });

  it('returns 403 for an email neither allowlisted nor ever registered', async () => {
    // Deliberately NOT @example.com — that domain is covered by the
    // seeded "*@example.com" wildcard allowlist entry (see
    // migration 20260101000004 / tests/users-allowlist.test.ts), so an
    // @example.com address is now a "known" login even with zero prior
    // registrations. This test needs a domain outside that wildcard.
    const res = await request(app)
      .get('/api/v1/users/session')
      .set('X-Participant-Email', 'nobody-registered-with-this@not-on-any-list.test');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 403 when no email is presented', async () => {
    const res = await request(app).get('/api/v1/users/session');
    expect(res.status).toBe(403);
  });
});

describe('GET /api/v1/users/registrations', () => {
  it('returns every event this email registered for, newest first', async () => {
    const event1 = await request(app).post('/api/v1/events').send(validEventPayload({ title: 'Event One' }));
    const event2 = await request(app).post('/api/v1/events').send(validEventPayload({ title: 'Event Two' }));
    const payload = validRegistrationPayload();
    await request(app).post(`/api/v1/events/${event1.body.id}/registrations`).send(payload);
    await request(app).post(`/api/v1/events/${event2.body.id}/registrations`).send(payload);

    const res = await request(app)
      .get('/api/v1/users/registrations')
      .set('X-Participant-Email', payload.participantEmail);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0].eventTitle).toBe('Event Two');
    expect(res.body.items[1].eventTitle).toBe('Event One');
    expect(res.body.items[0]).toHaveProperty('registrationId');
    expect(res.body.items[0]).toHaveProperty('startsAt');
  });

  it('returns an empty list for an email with no registrations', async () => {
    const res = await request(app)
      .get('/api/v1/users/registrations')
      .set('X-Participant-Email', 'nobody-registered-with-this@example.com');
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
  });

  it('returns 403 when no email is presented', async () => {
    const res = await request(app).get('/api/v1/users/registrations');
    expect(res.status).toBe(403);
  });
});
