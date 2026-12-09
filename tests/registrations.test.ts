import request from 'supertest';
import { app, pastDate, validEventPayload, validRegistrationPayload } from './helpers';

const BASE = '/api/v1/events';

async function createEvent(overrides: Record<string, unknown> = {}) {
  const res = await request(app).post(BASE).send(validEventPayload(overrides));
  return res.body as { id: string; capacity: number };
}

describe('Registrations API', () => {
  it('registers a participant and increments registeredCount', async () => {
    const event = await createEvent({ capacity: 5 });

    const res = await request(app)
      .post(`${BASE}/${event.id}/registrations`)
      .send(validRegistrationPayload({ participantEmail: 'jane@example.com' }));

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ eventId: event.id, participantEmail: 'jane@example.com' });

    const eventAfter = await request(app).get(`${BASE}/${event.id}`);
    expect(eventAfter.body.registeredCount).toBe(1);
    expect(eventAfter.body.remainingSpots).toBe(4);
  });

  it('rejects a duplicate email for the same event with 409', async () => {
    const event = await createEvent({ capacity: 5 });
    const payload = validRegistrationPayload({ participantEmail: 'dup@example.com' });

    const first = await request(app).post(`${BASE}/${event.id}/registrations`).send(payload);
    expect(first.status).toBe(201);

    const second = await request(app).post(`${BASE}/${event.id}/registrations`).send(payload);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('DUPLICATE_REGISTRATION');

    const eventAfter = await request(app).get(`${BASE}/${event.id}`);
    expect(eventAfter.body.registeredCount).toBe(1);
  });

  it('treats emails as case-insensitive for duplicate detection', async () => {
    const event = await createEvent({ capacity: 5 });
    await request(app)
      .post(`${BASE}/${event.id}/registrations`)
      .send(validRegistrationPayload({ participantEmail: 'Case@Example.com' }));

    const res = await request(app)
      .post(`${BASE}/${event.id}/registrations`)
      .send(validRegistrationPayload({ participantEmail: 'case@example.com' }));

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_REGISTRATION');
  });

  it('allows the same email to register for different events', async () => {
    const eventA = await createEvent({ capacity: 5 });
    const eventB = await createEvent({ capacity: 5 });
    const payload = validRegistrationPayload({ participantEmail: 'multi@example.com' });

    const resA = await request(app).post(`${BASE}/${eventA.id}/registrations`).send(payload);
    const resB = await request(app).post(`${BASE}/${eventB.id}/registrations`).send(payload);

    expect(resA.status).toBe(201);
    expect(resB.status).toBe(201);
  });

  it('rejects registration once the event is full with 409 EVENT_FULL', async () => {
    const event = await createEvent({ capacity: 1 });
    await request(app)
      .post(`${BASE}/${event.id}/registrations`)
      .send(validRegistrationPayload({ participantEmail: 'first@example.com' }));

    const res = await request(app)
      .post(`${BASE}/${event.id}/registrations`)
      .send(validRegistrationPayload({ participantEmail: 'second@example.com' }));

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_FULL');
  });

  it('rejects registration for an event that already started', async () => {
    const event = await createEvent({ capacity: 5, startsAt: pastDate(2) });

    const res = await request(app)
      .post(`${BASE}/${event.id}/registrations`)
      .send(validRegistrationPayload());

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_IN_PAST');
  });

  it('404s when registering for a non-existent event', async () => {
    const res = await request(app)
      .post(`${BASE}/00000000-0000-0000-0000-000000000000/registrations`)
      .send(validRegistrationPayload());
    expect(res.status).toBe(404);
  });

  it('rejects an invalid email', async () => {
    const event = await createEvent({ capacity: 5 });
    const res = await request(app)
      .post(`${BASE}/${event.id}/registrations`)
      .send(validRegistrationPayload({ participantEmail: 'not-an-email' }));
    expect(res.status).toBe(400);
  });

  it('lists registrations for an event', async () => {
    const event = await createEvent({ capacity: 5 });
    await request(app)
      .post(`${BASE}/${event.id}/registrations`)
      .send(validRegistrationPayload({ participantEmail: 'one@example.com' }));
    await request(app)
      .post(`${BASE}/${event.id}/registrations`)
      .send(validRegistrationPayload({ participantEmail: 'two@example.com' }));

    const res = await request(app).get(`${BASE}/${event.id}/registrations`);
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
  });

  describe('GET /events/:id/registrations — email privacy', () => {
    it('hides participant emails from an anonymous viewer, but keeps names visible', async () => {
      const event = await createEvent({ capacity: 5 });
      await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantName: 'Private Person', participantEmail: 'private@example.com' }));

      const res = await request(app).get(`${BASE}/${event.id}/registrations`);
      expect(res.status).toBe(200);
      expect(res.body.items[0].participantName).toBe('Private Person');
      expect(res.body.items[0].participantEmail).not.toBe('private@example.com');
      expect(res.body.items[0].email).not.toBe('private@example.com');
    });

    it('reveals the real email to an admin (X-Admin-Key)', async () => {
      const event = await createEvent({ capacity: 5 });
      await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'admin-sees-me@example.com' }));

      const res = await request(app)
        .get(`${BASE}/${event.id}/registrations`)
        .set('X-Admin-Key', 'test-admin-key');
      expect(res.body.items[0].participantEmail).toBe('admin-sees-me@example.com');
    });

    it('reveals only the matching row to its own registrant (X-My-Email), masking the rest', async () => {
      const event = await createEvent({ capacity: 5 });
      await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'me@example.com' }));
      await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'someone-else@example.com' }));

      const res = await request(app)
        .get(`${BASE}/${event.id}/registrations`)
        .set('X-My-Email', 'ME@EXAMPLE.COM'); // case-insensitive on purpose
      const mine = res.body.items.find((r: { participantEmail: string }) => r.participantEmail === 'me@example.com');
      const other = res.body.items.find((r: { participantEmail: string }) => r.participantEmail !== 'me@example.com');
      expect(mine).toBeDefined();
      expect(other.participantEmail).not.toBe('someone-else@example.com');
    });
  });

  describe('GET /events/:id/registrations pagination', () => {
    async function createRegistrations(eventId: string, count: number) {
      for (let i = 0; i < count; i += 1) {
        await request(app)
          .post(`${BASE}/${eventId}/registrations`)
          .send(validRegistrationPayload({ participantEmail: `page-${i}@example.com` }));
      }
    }

    it('defaults to pageSize 20 and reports the pagination envelope', async () => {
      const event = await createEvent({ capacity: 25 });
      await createRegistrations(event.id, 22);

      const res = await request(app).get(`${BASE}/${event.id}/registrations`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(20);
      expect(res.body.pagination).toMatchObject({ page: 1, pageSize: 20, total: 22, totalPages: 2 });
    });

    it('honors page and pageSize query params', async () => {
      const event = await createEvent({ capacity: 25 });
      await createRegistrations(event.id, 22);

      const res = await request(app).get(`${BASE}/${event.id}/registrations?page=2&pageSize=20`);
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(2);
      expect(res.body.pagination).toMatchObject({ page: 2, pageSize: 20, total: 22, totalPages: 2 });
    });

    it('rejects a pageSize above the max of 100', async () => {
      const event = await createEvent({ capacity: 5 });
      const res = await request(app).get(`${BASE}/${event.id}/registrations?pageSize=101`);
      expect(res.status).toBe(400);
    });
  });

  describe('DELETE /events/:id/registrations/:registrationId (cancel) — ownership', () => {
    it('returns a one-time cancellationToken from the create response', async () => {
      const event = await createEvent({ capacity: 5 });
      const res = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'token-check@example.com' }));

      expect(res.status).toBe(201);
      expect(typeof res.body.cancellationToken).toBe('string');
      expect(res.body.cancellationToken.length).toBeGreaterThan(0);
    });

    it('cancels successfully when the correct X-Cancellation-Token is presented', async () => {
      const event = await createEvent({ capacity: 1 });
      const reg = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'solo@example.com' }));

      const cancel = await request(app)
        .delete(`${BASE}/${event.id}/registrations/${reg.body.id}`)
        .set('X-Cancellation-Token', reg.body.cancellationToken);
      expect(cancel.status).toBe(204);

      const eventAfter = await request(app).get(`${BASE}/${event.id}`);
      expect(eventAfter.body.registeredCount).toBe(0);
      expect(eventAfter.body.remainingSpots).toBe(1);

      // The freed slot can be claimed by someone else.
      const res = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'new@example.com' }));
      expect(res.status).toBe(201);
    });

    it('rejects cancellation with 403 when no credentials are presented', async () => {
      const event = await createEvent({ capacity: 1 });
      const reg = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'noauth@example.com' }));

      const cancel = await request(app).delete(`${BASE}/${event.id}/registrations/${reg.body.id}`);
      expect(cancel.status).toBe(403);
      expect(cancel.body.error.code).toBe('FORBIDDEN');

      // Registration must still be intact — nothing was cancelled.
      const eventAfter = await request(app).get(`${BASE}/${event.id}`);
      expect(eventAfter.body.registeredCount).toBe(1);
    });

    it('rejects cancellation with 403 when the wrong token is presented', async () => {
      const event = await createEvent({ capacity: 1 });
      const reg = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'wrongtoken@example.com' }));

      const cancel = await request(app)
        .delete(`${BASE}/${event.id}/registrations/${reg.body.id}`)
        .set('X-Cancellation-Token', '00000000-0000-0000-0000-000000000000');
      expect(cancel.status).toBe(403);
    });

    it("rejects cancellation with someone else's valid token for a different registration", async () => {
      const event = await createEvent({ capacity: 5 });
      const regA = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'person-a@example.com' }));
      const regB = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'person-b@example.com' }));

      // A's token must not cancel B's registration.
      const cancel = await request(app)
        .delete(`${BASE}/${event.id}/registrations/${regB.body.id}`)
        .set('X-Cancellation-Token', regA.body.cancellationToken);
      expect(cancel.status).toBe(403);
    });

    it('allows an admin (X-Admin-Key) to cancel without the registrant token', async () => {
      const event = await createEvent({ capacity: 1 });
      const reg = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'admin-cancel@example.com' }));

      const cancel = await request(app)
        .delete(`${BASE}/${event.id}/registrations/${reg.body.id}`)
        .set('X-Admin-Key', 'test-admin-key');
      expect(cancel.status).toBe(204);
    });

    it('rejects an incorrect X-Admin-Key the same as having no credentials', async () => {
      const event = await createEvent({ capacity: 1 });
      const reg = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'bad-admin-key@example.com' }));

      const cancel = await request(app)
        .delete(`${BASE}/${event.id}/registrations/${reg.body.id}`)
        .set('X-Admin-Key', 'not-the-right-key');
      expect(cancel.status).toBe(403);
    });

    it('allows self-service cancellation with the matching X-Participant-Email (no token needed)', async () => {
      const event = await createEvent({ capacity: 1 });
      const reg = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'login-by-email@example.com' }));

      const cancel = await request(app)
        .delete(`${BASE}/${event.id}/registrations/${reg.body.id}`)
        .set('X-Participant-Email', 'LOGIN-BY-EMAIL@example.com'); // case-insensitive on purpose
      expect(cancel.status).toBe(204);
    });

    it('rejects cancellation with a non-matching X-Participant-Email', async () => {
      const event = await createEvent({ capacity: 1 });
      const reg = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send(validRegistrationPayload({ participantEmail: 'real-owner@example.com' }));

      const cancel = await request(app)
        .delete(`${BASE}/${event.id}/registrations/${reg.body.id}`)
        .set('X-Participant-Email', 'impostor@example.com');
      expect(cancel.status).toBe(403);
    });

    it('404s when cancelling a non-existent registration on a real event', async () => {
      const event = await createEvent({ capacity: 1 });
      const res = await request(app).delete(
        `${BASE}/${event.id}/registrations/00000000-0000-0000-0000-000000000000`,
      );
      expect(res.status).toBe(404);
      expect(res.body.error.message).toMatch(/registration/i);
    });

    it('404s with an event-specific message when the event itself does not exist', async () => {
      const res = await request(app).delete(
        `${BASE}/00000000-0000-0000-0000-000000000000/registrations/11111111-2222-4333-8444-555555555555`,
      );
      expect(res.status).toBe(404);
      expect(res.body.error.message).toMatch(/event/i);
    });
  });

  // The task brief's literal field names (name/email) must work as aliases
  // for this API's richer names (participantName/participantEmail).
  describe('name/email field aliases', () => {
    it('registers a participant from {name, email} alone', async () => {
      const event = await createEvent({ capacity: 5 });
      const res = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send({ name: 'Alias Person', email: 'alias-reg@example.com' });

      expect(res.status).toBe(201);
      expect(res.body.participantName).toBe('Alias Person');
      expect(res.body.name).toBe('Alias Person');
      expect(res.body.participantEmail).toBe('alias-reg@example.com');
      expect(res.body.email).toBe('alias-reg@example.com');
    });

    it('still enforces duplicate-email prevention across the two namings', async () => {
      const event = await createEvent({ capacity: 5 });
      await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send({ participantName: 'A', participantEmail: 'same@example.com' });

      const res = await request(app)
        .post(`${BASE}/${event.id}/registrations`)
        .send({ name: 'B', email: 'same@example.com' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('DUPLICATE_REGISTRATION');
    });
  });
});
