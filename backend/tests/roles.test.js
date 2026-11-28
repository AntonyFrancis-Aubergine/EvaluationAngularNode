import jwt from 'jsonwebtoken';
import config from '../src/config.ts';
import User from '../src/models/User.js';
import { app, request, setup, teardown, reset, tokenFor } from './helpers.js';

beforeAll(setup);
afterAll(teardown);

let people;
beforeEach(async () => {
  people = await reset();
});

const get = (token, path) => request(app).get(path).set('Authorization', `Bearer ${token}`);

// Business rule 1: there are three roles (patient, receptionist, admin), and receptionists and admins are staff.
describe('roles (rule 1)', () => {
  test('there are exactly three roles, and a user cannot be saved with another one', async () => {
    expect(User.ROLES).toEqual(['patient', 'receptionist', 'admin']);

    await expect(
      User.create({ name: 'Dr X', email: 'x@test.dev', role: 'doctor', passwordHash: 'x' }),
    ).rejects.toThrow();
  });

  test('receptionists and admins are both staff: they can list patients and see everyone\'s appointments', async () => {
    for (const staff of [people.receptionist, people.admin]) {
      const token = await tokenFor(staff);

      expect((await get(token, '/api/users/patients')).status).toBe(200);
      expect((await get(token, '/api/appointments')).status).toBe(200);
    }
  });

  test('a patient is not staff: the patients list is refused with 403', async () => {
    const res = await get(await tokenFor(people.asha), '/api/users/patients');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  test('the role comes from the database, not from the token', async () => {
    const forged = jwt.sign({ sub: String(people.asha._id), role: 'admin' }, config.jwtSecret, { expiresIn: '2h' });

    const res = await get(forged, '/api/users/patients');

    expect(res.status).toBe(403);
  });
});
