import Doctor from '../src/models/Doctor.js';
import { app, request, setup, teardown, reset, tokenFor, inDays } from './helpers.js';

beforeAll(setup);
afterAll(teardown);

let people;
let ashaToken;
let deskToken;
let lateDoctor;
beforeEach(async () => {
  people = await reset();
  ashaToken = await tokenFor(people.asha);
  deskToken = await tokenFor(people.receptionist);
  // The last slot of the day is 23:00, so it is later than the time of day any test runs at: a window measured in hours
  // from now refuses it on day 30, a window measured in calendar days does not.
  lateDoctor = await Doctor.create({
    name: 'Dr. Night',
    specialty: 'General medicine',
    workStart: '22:00',
    workEnd: '23:30',
    slotMinutes: 30,
  });
});

const book = (token, body) =>
  request(app).post('/api/appointments').set('Authorization', `Bearer ${token}`).send(body);
const freeSlots = (token, doctor, date) =>
  request(app)
    .get(`/api/doctors/${doctor.id}/availability`)
    .query({ date })
    .set('Authorization', `Bearer ${token}`);

// Business rule 6: patients can book up to 30 days ahead (A-004: clinic calendar days, today + 30 included). Staff have no limit.
describe('booking window (rule 6)', () => {
  test('a patient can book any time on day 30, even the last slot of the day', async () => {
    const res = await book(ashaToken, { doctorId: lateDoctor.id, date: inDays(30), time: '23:00' });

    expect(res.status).toBe(201);
  });

  test('free slots for a patient are not available beyond day 30', async () => {
    const res = await freeSlots(ashaToken, people.doctor, inDays(31));

    expect(res.status).toBe(200);
    expect(res.body[0].slots.length).toBeGreaterThan(0);
    expect(res.body[0].slots.every((s) => s.available === false)).toBe(true);
  });

  // Guards: these passed before the fix and must keep passing.
  test('a patient cannot book on day 31', async () => {
    const res = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(31), time: '09:00' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TOO_FAR_AHEAD');
  });

  test('staff can book far beyond 30 days for a patient', async () => {
    const res = await book(deskToken, {
      doctorId: people.doctor.id,
      date: inDays(90),
      time: '10:00',
      patientId: people.asha.id,
    });

    expect(res.status).toBe(201);
  });

  test('free slots for staff stay available beyond day 30, and for a patient on day 30', async () => {
    const staff = await freeSlots(deskToken, people.doctor, inDays(31));
    const patient = await freeSlots(ashaToken, people.doctor, inDays(30));

    expect(staff.body[0].slots.every((s) => s.available === true)).toBe(true);
    expect(patient.body[0].slots.every((s) => s.available === true)).toBe(true);
  });
});
