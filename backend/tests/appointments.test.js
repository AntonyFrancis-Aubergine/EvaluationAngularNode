import { app, request, setup, teardown, reset, tokenFor, inDays } from './helpers.js';

beforeAll(setup);
afterAll(teardown);

let people;
let ashaToken;
beforeEach(async () => {
  people = await reset();
  ashaToken = await tokenFor(people.asha);
});

const book = (token, body) =>
  request(app).post('/api/appointments').set('Authorization', `Bearer ${token}`).send(body);

describe('booking', () => {
  test('a patient books a free slot', async () => {
    const res = await book(ashaToken, {
      doctorId: people.doctor.id,
      date: inDays(2),
      time: '10:00',
      reason: 'Follow-up',
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('booked');
  });

  test('rejects a time in the past', async () => {
    const res = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(-1), time: '10:00' });
    expect(res.status).toBe(400);
  });

  test('rejects a time outside working hours', async () => {
    const res = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(2), time: '18:00' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('OUTSIDE_HOURS');
  });

  test('rejects a time off the slot grid', async () => {
    const res = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(2), time: '10:10' });
    expect(res.status).toBe(400);
  });

  test('rejects a slot that is already booked', async () => {
    await book(ashaToken, { doctorId: people.doctor.id, date: inDays(2), time: '11:00' });
    const rohanToken = await tokenFor(people.rohan);
    const res = await book(rohanToken, { doctorId: people.doctor.id, date: inDays(2), time: '11:00' });
    expect(res.status).toBe(409);
  });

  test('allows a booking that starts right when another ends', async () => {
    // Business rule 4: back-to-back appointments with the same doctor do not conflict
    await book(ashaToken, { doctorId: people.doctor.id, date: inDays(3), time: '10:00' });
    const rohanToken = await tokenFor(people.rohan);
    const res = await book(rohanToken, { doctorId: people.doctor.id, date: inDays(3), time: '10:30' });
    expect(res.status).toBe(201);
  });

  test('a patient can hold at most 3 upcoming appointments', async () => {
    for (const day of [4, 5, 6]) {
      const ok = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(day), time: '10:00' });
      expect(ok.status).toBe(201);
    }
    const res = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(7), time: '10:00' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('LIMIT_REACHED');
  });

  test('a receptionist books on behalf of a patient', async () => {
    const deskToken = await tokenFor(people.receptionist);
    const res = await book(deskToken, {
      doctorId: people.doctor.id,
      date: inDays(5),
      time: '11:00',
      patientId: people.rohan.id,
    });
    expect(res.status).toBe(201);
    expect(res.body.patient).toBe(people.rohan.id);
  });
});

describe('managing', () => {
  test('a patient only sees their own appointments', async () => {
    await book(ashaToken, { doctorId: people.doctor.id, date: inDays(2), time: '10:00' });
    const rohanToken = await tokenFor(people.rohan);
    await book(rohanToken, { doctorId: people.doctor.id, date: inDays(2), time: '11:00' });

    const res = await request(app).get('/api/appointments').set('Authorization', `Bearer ${ashaToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  test('a patient cancels their own appointment', async () => {
    const created = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(6), time: '10:00' });
    const res = await request(app)
      .post(`/api/appointments/${created.body._id}/cancel`)
      .set('Authorization', `Bearer ${ashaToken}`)
      .send({});
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('cancelled');
  });

  test("a patient cannot cancel someone else's appointment", async () => {
    const created = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(6), time: '10:00' });
    const rohanToken = await tokenFor(people.rohan);
    const res = await request(app)
      .post(`/api/appointments/${created.body._id}/cancel`)
      .set('Authorization', `Bearer ${rohanToken}`)
      .send({});
    expect(res.status).toBe(404);
  });
});
