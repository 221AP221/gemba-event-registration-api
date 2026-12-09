import request from 'supertest';
import { app } from './helpers';

describe('GET /api/v1/admin/session', () => {
  it('returns 200 {role: "admin"} for the correct admin key', async () => {
    const res = await request(app).get('/api/v1/admin/session').set('X-Admin-Key', 'test-admin-key');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ role: 'admin' });
  });

  it('returns 403 for a wrong admin key', async () => {
    const res = await request(app).get('/api/v1/admin/session').set('X-Admin-Key', 'not-the-right-key');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 403 when no admin key is presented', async () => {
    const res = await request(app).get('/api/v1/admin/session');
    expect(res.status).toBe(403);
  });
});
