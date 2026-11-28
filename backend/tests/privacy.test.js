import mongoose from 'mongoose';
import { app, request, setup, teardown, reset, tokenFor, inDays, PASSWORD } from './helpers.js';

beforeAll(setup);
afterAll(teardown);

let people;
let ashaToken;
let rohanToken;
let deskToken;
beforeEach(async () => {
  people = await reset();
  ashaToken = await tokenFor(people.asha);
  rohanToken = await tokenFor(people.rohan);
  deskToken = await tokenFor(people.receptionist);
});

const book = (token, body) =>
  request(app).post('/api/appointments').set('Authorization', `Bearer ${token}`).send(body);
const open = (token, id) =>
  request(app).get(`/api/appointments/${id}`).set('Authorization', `Bearer ${token}`);

// Business rule 7: patients see and manage only their own appointments, staff see all of them.
describe('privacy (rule 7): appointments', () => {
  test("a patient cannot open another patient's appointment by id", async () => {
    const created = await book(ashaToken, {
      doctorId: people.doctor.id,
      date: inDays(2),
      time: '10:00',
      reason: 'Private worry',
    });
    expect(created.status).toBe(201);

    const res = await open(rohanToken, created.body._id);

    expect(res.status).toBe(404);
  });

  test('the owner and staff can open an appointment by id', async () => {
    const created = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(2), time: '10:00' });

    const asOwner = await open(ashaToken, created.body._id);
    const asStaff = await open(deskToken, created.body._id);

    expect(asOwner.status).toBe(200);
    expect(asOwner.body._id).toBe(created.body._id);
    expect(asStaff.status).toBe(200);
    expect(asStaff.body._id).toBe(created.body._id);
  });

  test("a patient cannot change another patient's visit reason", async () => {
    const created = await book(ashaToken, {
      doctorId: people.doctor.id,
      date: inDays(2),
      time: '10:00',
      reason: 'Follow-up',
    });

    const res = await request(app)
      .patch(`/api/appointments/${created.body._id}`)
      .set('Authorization', `Bearer ${rohanToken}`)
      .send({ reason: 'Changed by someone else' });

    expect(res.status).toBe(404);
    const after = await open(ashaToken, created.body._id);
    expect(after.body.reason).toBe('Follow-up');
  });

  test('a patient cannot book for someone else by sending a patientId', async () => {
    const res = await book(rohanToken, {
      doctorId: people.doctor.id,
      date: inDays(2),
      time: '10:00',
      patientId: people.asha.id,
    });

    expect(res.status).toBe(201);
    expect(res.body.patient).toBe(people.rohan.id);
  });

  test('staff see all appointments', async () => {
    await book(ashaToken, { doctorId: people.doctor.id, date: inDays(2), time: '10:00' });
    await book(rohanToken, { doctorId: people.doctor.id, date: inDays(2), time: '11:00' });

    const res = await request(app).get('/api/appointments').set('Authorization', `Bearer ${deskToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });
});

const freeSlots = (token, doctorId, date) =>
  request(app)
    .get(`/api/doctors/${doctorId}/availability?date=${date}`)
    .set('Authorization', `Bearer ${token}`);

// Business rule 7: a visit reason is private to the patient and clinic staff.
describe('privacy (rule 7): visit reasons', () => {
  test('the free-slots response carries no names or reasons', async () => {
    const date = inDays(2);
    await book(ashaToken, { doctorId: people.doctor.id, date, time: '10:00', reason: 'Private worry' });

    const res = await freeSlots(rohanToken, people.doctor.id, date);

    expect(res.status).toBe(200);
    const taken = res.body[0].slots.find((slot) => slot.time === '10:00');
    expect(taken.available).toBe(false);
    expect(taken).not.toHaveProperty('bookedBy');
    expect(taken).not.toHaveProperty('reason');
    expect(JSON.stringify(res.body)).not.toContain('Asha');
    expect(JSON.stringify(res.body)).not.toContain('Private worry');
  });

  test('another patient never sees a visit reason through any endpoint', async () => {
    const date = inDays(2);
    const created = await book(ashaToken, {
      doctorId: people.doctor.id,
      date,
      time: '10:00',
      reason: 'Private worry',
    });
    const asRohan = (path) => request(app).get(path).set('Authorization', `Bearer ${rohanToken}`);

    const responses = [
      await asRohan('/api/appointments'),
      await asRohan(`/api/appointments/${created.body._id}`),
      await freeSlots(rohanToken, people.doctor.id, date),
    ];

    for (const res of responses) {
      expect(JSON.stringify(res.body)).not.toContain('Private worry');
    }
  });
});

// Business rule 7 again: a list of appointments may carry a patient's name and email, never anything private to the user.
describe('privacy (rule 7): users inside responses', () => {
  const listAs = (token) => request(app).get('/api/appointments').set('Authorization', `Bearer ${token}`);

  test('the appointment lists carry no passwordHash', async () => {
    await book(ashaToken, { doctorId: people.doctor.id, date: inDays(2), time: '10:00' });
    await book(rohanToken, { doctorId: people.doctor.id, date: inDays(2), time: '11:00' });

    for (const token of [ashaToken, deskToken]) {
      const res = await listAs(token);

      expect(res.status).toBe(200);
      for (const appointment of res.body) {
        expect(Object.keys(appointment.patient).sort()).toEqual(['_id', 'email', 'name']);
        expect(appointment.doctor.name).toBe('Dr. Test');
      }
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    }
  });

  test('the appointment list does not run a query per appointment', async () => {
    for (const day of [2, 3, 4]) {
      await book(ashaToken, { doctorId: people.doctor.id, date: inDays(day), time: '10:00' });
    }
    const lookups = [];
    mongoose.set('debug', (collection, method) => {
      if (collection === 'users' || collection === 'doctors') lookups.push(`${collection}.${method}`);
    });

    try {
      const res = await listAs(ashaToken);
      expect(res.body).toHaveLength(3);
    } finally {
      mongoose.set('debug', false);
    }

    // one lookup for the logged-in user, one for the doctors and one for the patients, however many appointments there are
    expect(lookups.length).toBeLessThanOrEqual(3);
  });

  test('login, /me and PATCH /users/me carry no passwordHash', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: people.asha.email, password: PASSWORD });
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${ashaToken}`);
    const patched = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${ashaToken}`)
      .send({ name: 'Asha Mehta' });

    expect(login.status).toBe(200);
    expect(login.body.token).toBeTruthy();
    expect(login.body.user).toMatchObject({ email: people.asha.email, role: 'patient' });
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ email: people.asha.email, role: 'patient' });
    expect(patched.status).toBe(200);
    expect(patched.body.name).toBe('Asha Mehta');
    for (const res of [login, me, patched]) {
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    }
  });
});
