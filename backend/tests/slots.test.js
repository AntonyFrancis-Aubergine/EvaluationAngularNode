import Doctor from '../src/models/Doctor.js';
import { app, request, setup, teardown, reset, tokenFor, inDays } from './helpers.js';

beforeAll(setup);
afterAll(teardown);

let people;
let ashaToken;
let rohanToken;
beforeEach(async () => {
  people = await reset();
  ashaToken = await tokenFor(people.asha);
  rohanToken = await tokenFor(people.rohan);
});

const book = (token, body) =>
  request(app).post('/api/appointments').set('Authorization', `Bearer ${token}`).send(body);
const freeSlots = (token, doctorId, date) =>
  request(app)
    .get(`/api/doctors/${doctorId}/availability`)
    .query({ date })
    .set('Authorization', `Bearer ${token}`);

// Business rule 2: appointments start on the doctor's slot grid, inside working hours.
describe('working hours and slots (rule 2)', () => {
  test('the first slot of the day (09:00) can be booked', async () => {
    const res = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(2), time: '09:00' });

    expect(res.status).toBe(201);
  });

  test('15-minute slots that end before 10:00 can be booked (09:00 and 09:30)', async () => {
    const doctor = await Doctor.create({
      name: 'Dr. Quick',
      specialty: 'Paediatrics',
      workStart: '09:00',
      workEnd: '13:00',
      slotMinutes: 15,
    });
    const date = inDays(2);

    // Not back to back (that is rule 4), so each one only exercises the working hours check.
    const first = await book(ashaToken, { doctorId: doctor.id, date, time: '09:00' });
    const second = await book(rohanToken, { doctorId: doctor.id, date, time: '09:30' });

    expect([first.status, second.status]).toEqual([201, 201]);
  });

  test('a slot that the free-slots list offers can be booked', async () => {
    const date = inDays(2);
    const listed = await freeSlots(ashaToken, people.doctor.id, date);
    const earliest = listed.body[0].slots.find((s) => s.available);

    const res = await book(ashaToken, { doctorId: people.doctor.id, date, time: earliest.time });

    expect(earliest.time).toBe('09:00');
    expect(res.status).toBe(201);
  });

  test('a time just before the doctor opens is refused', async () => {
    const doctor = await Doctor.create({
      name: 'Dr. Late',
      specialty: 'Dermatology',
      workStart: '10:00',
      workEnd: '16:00',
      slotMinutes: 20,
    });

    const res = await book(ashaToken, { doctorId: doctor.id, date: inDays(2), time: '09:40' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('OUTSIDE_HOURS');
  });

  // Guards: these passed before the fix and must keep passing.
  test('a time before opening is refused for a doctor who opens at 09:00', async () => {
    const res = await book(ashaToken, { doctorId: people.doctor.id, date: inDays(2), time: '08:30' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('OUTSIDE_HOURS');
  });

  test('the last slot (16:30) can be booked and a start at closing time (17:00) cannot', async () => {
    const date = inDays(2);

    const last = await book(ashaToken, { doctorId: people.doctor.id, date, time: '16:30' });
    const atClosing = await book(rohanToken, { doctorId: people.doctor.id, date, time: '17:00' });

    expect(last.status).toBe(201);
    expect(atClosing.status).toBe(400);
    expect(atClosing.body.error.code).toBe('OUTSIDE_HOURS');
  });
});
