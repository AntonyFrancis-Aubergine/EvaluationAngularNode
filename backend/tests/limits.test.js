import Appointment from '../src/models/Appointment.js';
import { app, request, setup, teardown, reset, tokenFor, inDays } from './helpers.js';

beforeAll(setup);
afterAll(teardown);

let people;
let ashaToken;
let deskToken;
beforeEach(async () => {
  people = await reset();
  ashaToken = await tokenFor(people.asha);
  deskToken = await tokenFor(people.receptionist);
});

const book = (token, body) =>
  request(app).post('/api/appointments').set('Authorization', `Bearer ${token}`).send(body);
const slot = (day, time = '10:00') => ({ doctorId: people.doctor.id, date: inDays(day), time });

// An appointment written straight to the database, so it can be in the past (the API refuses those).
const insert = (patient, { startsAt, status = 'booked' }) =>
  Appointment.create({
    doctor: people.doctor._id,
    patient: patient._id,
    createdBy: patient._id,
    startsAt,
    endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
    status,
  });
const hoursFromNow = (h) => new Date(Date.now() + h * 60 * 60 * 1000);

// Business rule 5: a patient holds at most 3 upcoming appointments. Upcoming means booked and not started yet;
// cancelled and past appointments do not count.
describe('upcoming appointment limit (rule 5)', () => {
  test('a cancelled appointment does not count toward the limit', async () => {
    const created = [];
    for (const day of [4, 5, 6]) created.push(await book(ashaToken, slot(day)));
    await request(app)
      .post(`/api/appointments/${created[0].body._id}/cancel`)
      .set('Authorization', `Bearer ${ashaToken}`)
      .send({});

    const res = await book(ashaToken, slot(7));

    expect(res.status).toBe(201);
  });

  test('past appointments do not count toward the limit', async () => {
    for (const h of [-72, -48, -24]) await insert(people.asha, { startsAt: hoursFromNow(h) });

    const res = await book(ashaToken, slot(4));

    expect(res.status).toBe(201);
  });

  test('three upcoming appointments still block a fourth, even next to old ones', async () => {
    await insert(people.asha, { startsAt: hoursFromNow(-24) });
    await insert(people.asha, { startsAt: hoursFromNow(-48), status: 'cancelled' });
    for (const day of [4, 5, 6]) expect((await book(ashaToken, slot(day))).status).toBe(201);

    const res = await book(ashaToken, slot(7));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('LIMIT_REACHED');
  });

  // Guard: this passed before the fix and must keep passing.
  test('staff booking for a patient is held to the same limit', async () => {
    for (const day of [4, 5, 6]) {
      const ok = await book(deskToken, { ...slot(day), patientId: people.rohan.id });
      expect(ok.status).toBe(201);
    }

    const res = await book(deskToken, { ...slot(7), patientId: people.rohan.id });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('LIMIT_REACHED');
  });
});
