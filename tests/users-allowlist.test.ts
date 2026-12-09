import request from 'supertest';
import { env } from '../src/config/env';
import { app, validEventPayload } from './helpers';

const ADMIN_KEY = 'test-admin-key';

// Enforcement is off by default; these suites test the enforcing mode.
beforeAll(() => { env.enforceEmailAllowlist = true; });
afterAll(() => { env.enforceEmailAllowlist = false; });

describe('POST /api/v1/admin/users (registrant allowlist)', () => {
  it('requires a valid X-Admin-Key', async () => {
    const res = await request(app).post('/api/v1/admin/users').send({ email: 'someone@acme.test' });
    expect(res.status).toBe(403);
  });

  it('adds a literal email, visible via GET /api/v1/admin/users', async () => {
    const email = `allow-${Date.now()}@acme.test`;
    const createRes = await request(app)
      .post('/api/v1/admin/users')
      .set('X-Admin-Key', ADMIN_KEY)
      .send({ email, name: 'Acme Employee' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.email).toBe(email);

    const listRes = await request(app).get('/api/v1/admin/users').set('X-Admin-Key', ADMIN_KEY);
    expect(listRes.status).toBe(200);
    expect(listRes.body.items.some((u: { email: string }) => u.email === email)).toBe(true);
  });

  it('rejects an invalid email/wildcard format with 400', async () => {
    const res = await request(app)
      .post('/api/v1/admin/users')
      .set('X-Admin-Key', ADMIN_KEY)
      .send({ email: 'not-an-email-or-wildcard' });
    expect(res.status).toBe(400);
  });

  it('rejects adding the same email twice with 409', async () => {
    const email = `dup-allow-${Date.now()}@acme.test`;
    await request(app).post('/api/v1/admin/users').set('X-Admin-Key', ADMIN_KEY).send({ email });
    const res = await request(app).post('/api/v1/admin/users').set('X-Admin-Key', ADMIN_KEY).send({ email });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_USER');
  });
});

describe('Registration allowlist enforcement (POST /api/v1/events/:id/registrations)', () => {
  it('rejects a participantEmail that is on no allowlist entry (literal or domain)', async () => {
    const eventRes = await request(app).post('/api/v1/events').send(validEventPayload());
    const res = await request(app)
      .post(`/api/v1/events/${eventRes.body.id}/registrations`)
      .send({ participantName: 'Nobody', participantEmail: `stranger-${Date.now()}@not-on-any-list.test` });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_ALLOWED');
  });

  it('rejects an unknown email even when the caller presents a valid admin key', async () => {
    const eventRes = await request(app).post('/api/v1/events').send(validEventPayload());
    const res = await request(app)
      .post(`/api/v1/events/${eventRes.body.id}/registrations`)
      .set('X-Admin-Key', ADMIN_KEY)
      .send({ participantName: 'Nobody', participantEmail: `stranger-${Date.now()}@not-on-any-list.test` });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_ALLOWED');
  });

  it('allows a participantEmail covered by the seeded "*@example.com" wildcard', async () => {
    const eventRes = await request(app).post('/api/v1/events').send(validEventPayload());
    const res = await request(app)
      .post(`/api/v1/events/${eventRes.body.id}/registrations`)
      .send({ participantName: 'Wildcard Person', participantEmail: `wildcard-${Date.now()}@example.com` });
    expect(res.status).toBe(201);
  });

  it('allows a participantEmail explicitly added via POST /api/v1/admin/users', async () => {
    const email = `explicit-${Date.now()}@acme.test`;
    await request(app).post('/api/v1/admin/users').set('X-Admin-Key', ADMIN_KEY).send({ email });

    const eventRes = await request(app).post('/api/v1/events').send(validEventPayload());
    const res = await request(app)
      .post(`/api/v1/events/${eventRes.body.id}/registrations`)
      .send({ participantName: 'Acme Person', participantEmail: email });
    expect(res.status).toBe(201);
  });
});

describe('ENFORCE_EMAIL_ALLOWLIST=false (default mode)', () => {
  beforeEach(() => { env.enforceEmailAllowlist = false; });
  afterEach(() => { env.enforceEmailAllowlist = true; });

  it('accepts any valid e-mail (e.g. a gmail.com address) with 201', async () => {
    const ev = await request(app).post('/api/v1/events').send(validEventPayload());
    const res = await request(app)
      .post(`/api/v1/events/${ev.body.id}/registrations`)
      .send({ participantName: 'Any Person', participantEmail: `anyone-${Date.now()}@gmail.com` });
    expect(res.status).toBe(201);
  });
});

describe('unversioned /events alias', () => {
  it('POST /events, GET /events/:id and POST /events/:id/registrations work', async () => {
    const created = await request(app).post('/events').send(validEventPayload());
    expect(created.status).toBe(201);
    const got = await request(app).get(`/events/${created.body.id}`);
    expect(got.status).toBe(200);
    const reg = await request(app)
      .post(`/events/${created.body.id}/registrations`)
      .send({ participantName: 'Alias', participantEmail: `alias-${Date.now()}@example.com` });
    expect(reg.status).toBe(201);
  });
});
