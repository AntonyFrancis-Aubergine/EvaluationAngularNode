import { toInstant } from '../src/services/time.js';
import { app, request, setup, teardown, reset, tokenFor, inDays } from './helpers.js';

beforeAll(setup);
afterAll(teardown);

// Business rule 3: API dates and times are clinic time (Asia/Kolkata), whatever zone the server runs in.
// The machine running the tests may already be on clinic time, which hides the defect, so each test
// sets the server's zone itself and restores it afterwards.
const originalTz = process.env.TZ;
afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

let people;
let ashaToken;
beforeEach(async () => {
  people = await reset();
  ashaToken = await tokenFor(people.asha);
});

const book = (token, body) =>
  request(app).post('/api/appointments').set('Authorization', `Bearer ${token}`).send(body);

describe('clinic time (rule 3): the server time zone does not matter', () => {
  test('toInstant reads 10:00 as clinic time when the server runs in UTC', () => {
    process.env.TZ = 'UTC';

    expect(toInstant('2026-12-01', '10:00').toISOString()).toBe('2026-12-01T04:30:00.000Z');
  });

  test('a booking at 10:00 clinic time is stored as 04:30 UTC on a UTC server', async () => {
    process.env.TZ = 'UTC';
    const date = inDays(2);

    const res = await book(ashaToken, { doctorId: people.doctor.id, date, time: '10:00' });

    expect(res.status).toBe(201);
    expect(res.body.startsAt).toBe(`${date}T04:30:00.000Z`);
    expect(res.body.endsAt).toBe(`${date}T05:00:00.000Z`);
  });

  test('the last slot of the day (16:30) can be booked on a UTC server', async () => {
    process.env.TZ = 'UTC';

    const res = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(2), time: '16:30' });

    expect(res.status).toBe(201);
  });

  test('free slots carry clinic-time instants and mark a booked slot taken on a UTC server', async () => {
    process.env.TZ = 'UTC';
    const date = inDays(2);
    await book(ashaToken, { doctorId: people.doctor.id, date, time: '10:00' });

    const res = await request(app)
      .get(`/api/doctors/${people.doctor.id}/availability`)
      .query({ date })
      .set('Authorization', `Bearer ${ashaToken}`);

    expect(res.status).toBe(200);
    const slots = res.body[0].slots;
    expect(slots.find((s) => s.time === '09:00').startsAt).toBe(`${date}T03:30:00.000Z`);
    expect(slots.find((s) => s.time === '10:00').available).toBe(false);
    expect(slots.find((s) => s.time === '10:30').available).toBe(true);
  });
});
