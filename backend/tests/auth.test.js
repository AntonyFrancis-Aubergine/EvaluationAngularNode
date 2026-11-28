import jwt from 'jsonwebtoken';
import config from '../src/config.ts';
import { app, request, setup, teardown, reset, PASSWORD } from './helpers.js';

beforeAll(setup);
afterAll(teardown);

let people;
beforeEach(async () => {
  people = await reset();
});

test('logs in with the right password', async () => {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: people.asha.email, password: PASSWORD });
  expect(res.status).toBe(200);
  expect(res.body.token).toBeTruthy();
  expect(res.body.user.email).toBe(people.asha.email);
});

test('rejects a wrong password', async () => {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: people.asha.email, password: 'nope' });
  expect(res.status).toBe(401);
});

test('needs a token for /me', async () => {
  const res = await request(app).get('/api/auth/me');
  expect(res.status).toBe(401);
});

// Rule 1 (sessions): a login token lasts two hours, and a token that has expired or was not signed by us is refused.
describe('login tokens', () => {
  const me = (token) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

  test('an expired token is refused with 401', async () => {
    const expired = jwt.sign({ sub: String(people.asha._id), role: 'patient' }, config.jwtSecret, { expiresIn: -60 });

    const res = await me(expired);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  // Guards: these passed before the fix and must keep passing.
  test('a fresh token is accepted', async () => {
    const fresh = jwt.sign({ sub: String(people.asha._id), role: 'patient' }, config.jwtSecret, { expiresIn: '2h' });

    expect((await me(fresh)).status).toBe(200);
  });

  test('a token signed with another secret is refused with 401', async () => {
    const foreign = jwt.sign({ sub: String(people.asha._id), role: 'patient' }, 'not-our-secret', { expiresIn: '2h' });

    expect((await me(foreign)).status).toBe(401);
  });
});
