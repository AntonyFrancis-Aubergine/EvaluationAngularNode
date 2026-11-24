const { app, request, setup, teardown, reset, PASSWORD } = require('./helpers');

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
