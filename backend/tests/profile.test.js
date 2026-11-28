import User from '../src/models/User.js';
import { app, request, setup, teardown, reset, tokenFor, PASSWORD } from './helpers.js';

beforeAll(setup);
afterAll(teardown);

let people;
let ashaToken;
beforeEach(async () => {
  people = await reset();
  ashaToken = await tokenFor(people.asha);
});

const patch = (token, body) =>
  request(app).patch('/api/users/me').set('Authorization', `Bearer ${token}`).send(body);

// Rule 1 (roles): only the server decides a user's role. A user may change only their own name, email and time zone.
describe('updating your own profile (rule 1)', () => {
  test('a patient cannot make themselves an admin by sending a role', async () => {
    const res = await patch(ashaToken, { role: 'admin' });

    expect(res.status).toBe(200);
    expect(res.body.role).toBe('patient');
    expect((await User.findById(people.asha._id)).role).toBe('patient');
    const staffOnly = await request(app).get('/api/users/patients').set('Authorization', `Bearer ${ashaToken}`);
    expect(staffOnly.status).toBe(403);
  });

  test('a user cannot overwrite their password hash or their id', async () => {
    const res = await patch(ashaToken, { passwordHash: 'not-a-real-hash', _id: String(people.rohan._id) });

    expect(res.status).toBe(200);
    expect(res.body._id).toBe(String(people.asha._id));
    const login = await request(app).post('/api/auth/login').send({ email: people.asha.email, password: PASSWORD });
    expect(login.status).toBe(200);
  });

  test('an email that another user already has is refused with 409', async () => {
    const res = await patch(ashaToken, { email: people.rohan.email });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  test('an unknown time zone is refused with 400', async () => {
    const res = await patch(ashaToken, { timezone: 'Mars/Phobos' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION');
    expect((await User.findById(people.asha._id)).timezone).toBe('Asia/Kolkata');
  });

  // Guards: these passed before the fix and must keep passing.
  test('a patient can change their own name and time zone', async () => {
    const res = await patch(ashaToken, { name: 'Asha M', timezone: 'Europe/London' });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Asha M');
    expect(res.body.timezone).toBe('Europe/London');
  });

  test('an empty name is refused with 400', async () => {
    const res = await patch(ashaToken, { name: '' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION');
  });
});
