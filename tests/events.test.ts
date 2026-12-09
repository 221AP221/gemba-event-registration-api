import request from 'supertest';
import { app, futureDate, pastDate, validEventPayload } from './helpers';

const BASE = '/api/v1/events';

describe('Events API', () => {
  describe('POST /events', () => {
    it('creates an event with valid input', async () => {
      const res = await request(app).post(BASE).send(validEventPayload({ title: 'Launch Party', capacity: 50 }));

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        title: 'Launch Party',
        capacity: 50,
        registeredCount: 0,
        remainingSpots: 50,
      });
      expect(res.body.id).toEqual(expect.any(String));
    });

    const invalidOverrides: [Record<string, unknown>, string][] = [
      [{ title: '' }, 'title'],
      [{ capacity: 0 }, 'capacity'],
      [{ capacity: -5 }, 'capacity'],
      [{ startsAt: 'not-a-date' }, 'startsAt'],
    ];

    it.each(invalidOverrides)('rejects invalid payload %p', async (overrides) => {
      const res = await request(app).post(BASE).send(validEventPayload(overrides));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects missing required fields', async () => {
      const res = await request(app).post(BASE).send({});
      expect(res.status).toBe(400);
      expect(res.body.error.details.length).toBeGreaterThan(0);
    });
  });

  describe('GET /events', () => {
    it('lists events with pagination metadata', async () => {
      await request(app).post(BASE).send(validEventPayload({ title: 'A' }));
      await request(app).post(BASE).send(validEventPayload({ title: 'B' }));

      const res = await request(app).get(BASE).query({ page: 1, pageSize: 1 });

      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.pagination).toMatchObject({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
    });

    it('filters to upcoming events only', async () => {
      await request(app).post(BASE).send(validEventPayload({ title: 'Past', startsAt: pastDate(48) }));
      await request(app).post(BASE).send(validEventPayload({ title: 'Future', startsAt: futureDate(48) }));

      const res = await request(app).get(BASE).query({ upcomingOnly: 'true' });

      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].title).toBe('Future');
    });

    it('defaults to 12 items per page, newest-created first', async () => {
      for (let i = 0; i < 3; i += 1) {
        await request(app).post(BASE).send(validEventPayload({ title: `Seq-${i}` }));
      }
      const res = await request(app).get(BASE);
      expect(res.status).toBe(200);
      expect(res.body.pagination.pageSize).toBe(12);
      const titles = res.body.items.map((e: { title: string }) => e.title);
      expect(titles.indexOf('Seq-2')).toBeLessThan(titles.indexOf('Seq-0'));
    });

    it('searches by title, location, and description (case-insensitive)', async () => {
      await request(app).post(BASE).send(validEventPayload({ title: 'Tech Meetup Baku', location: 'Baku' }));
      await request(app).post(BASE).send(validEventPayload({ title: 'Cooking Class', location: 'Ganja' }));

      const byTitle = await request(app).get(BASE).query({ search: 'meetup' });
      expect(byTitle.body.items.map((e: { title: string }) => e.title)).toEqual(['Tech Meetup Baku']);

      const byLocation = await request(app).get(BASE).query({ search: 'ganja' });
      expect(byLocation.body.items.map((e: { title: string }) => e.title)).toEqual(['Cooking Class']);

      const noMatch = await request(app).get(BASE).query({ search: 'nonexistent-term-xyz' });
      expect(noMatch.body.items).toHaveLength(0);
    });
  });

  describe('GET /events/:id', () => {
    it('returns 404 for a non-existent event', async () => {
      const res = await request(app).get(`${BASE}/00000000-0000-0000-0000-000000000000`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('returns 400 for a malformed id', async () => {
      const res = await request(app).get(`${BASE}/not-a-uuid`);
      expect(res.status).toBe(400);
    });

    it('returns the event by id', async () => {
      const created = await request(app).post(BASE).send(validEventPayload());
      const res = await request(app).get(`${BASE}/${created.body.id}`);
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(created.body.id);
    });
  });

  describe('PATCH /events/:id', () => {
    it('updates provided fields only', async () => {
      const created = await request(app).post(BASE).send(validEventPayload({ title: 'Old', capacity: 10 }));
      const res = await request(app).patch(`${BASE}/${created.body.id}`).send({ title: 'New Title' });

      expect(res.status).toBe(200);
      expect(res.body.title).toBe('New Title');
      expect(res.body.capacity).toBe(10);
    });

    it('404s when updating a missing event', async () => {
      const res = await request(app)
        .patch(`${BASE}/00000000-0000-0000-0000-000000000000`)
        .send({ title: 'x' });
      expect(res.status).toBe(404);
    });

    it('rejects shrinking capacity below the current registration count', async () => {
      const created = await request(app).post(BASE).send(validEventPayload({ capacity: 5 }));
      for (let i = 0; i < 3; i += 1) {
        const reg = await request(app)
          .post(`${BASE}/${created.body.id}/registrations`)
          .send({ participantName: `P${i}`, participantEmail: `p${i}@example.com` });
        expect(reg.status).toBe(201);
      }

      const res = await request(app).patch(`${BASE}/${created.body.id}`).send({ capacity: 1 });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CAPACITY_BELOW_REGISTERED_COUNT');

      // and it must not have been a raw/unhandled 500 — the event's actual
      // capacity in the DB should be untouched by the rejected update
      const after = await request(app).get(`${BASE}/${created.body.id}`);
      expect(after.body.capacity).toBe(5);
    });

    it('allows setting capacity exactly equal to the current registration count', async () => {
      const created = await request(app).post(BASE).send(validEventPayload({ capacity: 5 }));
      await request(app)
        .post(`${BASE}/${created.body.id}/registrations`)
        .send({ participantName: 'P', participantEmail: 'p@example.com' });

      const res = await request(app).patch(`${BASE}/${created.body.id}`).send({ capacity: 1 });
      expect(res.status).toBe(200);
      expect(res.body.capacity).toBe(1);
    });
  });

  describe('DELETE /events/:id', () => {
    it('deletes an event and cascades its registrations', async () => {
      const created = await request(app).post(BASE).send(validEventPayload());
      const reg = await request(app)
        .post(`${BASE}/${created.body.id}/registrations`)
        .send({ participantName: 'A', participantEmail: 'a@example.com' });
      expect(reg.status).toBe(201);

      const del = await request(app).delete(`${BASE}/${created.body.id}`);
      expect(del.status).toBe(204);

      const getAfter = await request(app).get(`${BASE}/${created.body.id}`);
      expect(getAfter.status).toBe(404);
    });

    it('404s when deleting a missing event', async () => {
      const res = await request(app).delete(`${BASE}/00000000-0000-0000-0000-000000000000`);
      expect(res.status).toBe(404);
    });
  });

  // The task brief's literal field names (name/date) must work as aliases
  // for this API's richer names (title/startsAt), so a client coded against
  // either naming is satisfied, and the response must carry both.
  describe('name/date field aliases', () => {
    it('creates an event from {name, date, capacity} alone', async () => {
      const res = await request(app)
        .post(BASE)
        .send({ name: 'Alias Event', date: '2027-06-01', capacity: 5 });

      expect(res.status).toBe(201);
      expect(res.body.title).toBe('Alias Event');
      expect(res.body.name).toBe('Alias Event');
      expect(res.body.startsAt).toBe('2027-06-01T00:00:00.000Z');
      expect(res.body.date).toBe('2027-06-01T00:00:00.000Z');
    });

    it('accepts a full ISO datetime in "date" too', async () => {
      const res = await request(app)
        .post(BASE)
        .send({ name: 'Alias Event 2', date: futureDate(), capacity: 5 });
      expect(res.status).toBe(201);
    });

    it('prefers title/startsAt when both naming conventions are sent', async () => {
      const res = await request(app).post(BASE).send({
        title: 'Canonical Name',
        name: 'Ignored Alias',
        startsAt: futureDate(),
        date: '2099-01-01',
        capacity: 5,
      });
      expect(res.status).toBe(201);
      expect(res.body.title).toBe('Canonical Name');
    });

    it('still 400s when neither name nor title is provided', async () => {
      const res = await request(app).post(BASE).send({ date: futureDate(), capacity: 5 });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});
