import Appointment from '../src/models/Appointment.js';
import { bookSlot } from '../src/services/appointments.ts';
import { toInstant } from '../src/services/time.js';
import { app, request, setup, teardown, reset, tokenFor, inDays } from './helpers.js';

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
const slot = (day, time = '10:00') => ({ doctorId: people.doctor.id, date: inDays(day), time });
// Sends every request at once and waits for all the answers.
const together = (calls) => Promise.all(calls.map((call) => call()));
const statuses = (responses) => responses.map((r) => r.status).sort();

// Business rules 5 and 8 hold when requests arrive at the same moment, not only one after another.
describe('simultaneous bookings (rules 5 and 8)', () => {
  test('eight people booking the same slot at once: exactly one gets it, the rest get 409', async () => {
    const calls = [];
    for (let i = 0; i < 4; i += 1) {
      calls.push(() => book(ashaToken, slot(3)));
      calls.push(() => book(rohanToken, slot(3)));
    }

    const responses = await together(calls);

    expect(statuses(responses)).toEqual([201, 409, 409, 409, 409, 409, 409, 409]);
    expect(await Appointment.countDocuments({ doctor: people.doctor._id, status: 'booked' })).toBe(1);
  });

  test('six simultaneous bookings by one patient: exactly three succeed, three hit the limit', async () => {
    const times = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00'];

    const responses = await together(times.map((t) => () => book(ashaToken, slot(3, t))));

    expect(statuses(responses)).toEqual([201, 201, 201, 400, 400, 400]);
    expect(responses.filter((r) => r.status === 400).every((r) => r.body.error.code === 'LIMIT_REACHED')).toBe(true);
    expect(await Appointment.countDocuments({ patient: people.asha._id })).toBe(3);
  });

  test('a patient and the front desk booking for the same patient at once cannot pass the limit together', async () => {
    await book(ashaToken, slot(4));
    await book(ashaToken, slot(5));

    const responses = await together([
      () => book(ashaToken, slot(6)),
      () => book(deskToken, { ...slot(7), patientId: people.asha.id }),
    ]);

    expect(statuses(responses)).toEqual([201, 400]);
    expect(await Appointment.countDocuments({ patient: people.asha._id })).toBe(3);
  });

  // The unique index only knows the same start time. Two overlapping bookings with different start times can only
  // arise if a doctor's slot length changed, so this calls bookSlot with explicit times (D-022).
  test('overlapping bookings with different start times cannot both succeed', async () => {
    const overlap = (day, startsAt, endsAt, patient) =>
      bookSlot({ doctorId: people.doctor._id, patientId: patient._id, createdBy: patient._id, startsAt, endsAt, reason: '' });
    const at = (day, time, minutes) => [toInstant(inDays(day), time), new Date(toInstant(inDays(day), time).getTime() + minutes * 60000)];

    for (const day of [3, 4, 5]) {
      const [firstStart, firstEnd] = at(day, '10:00', 30);
      const [secondStart, secondEnd] = at(day, '10:15', 30);

      const results = await Promise.allSettled([
        overlap(day, firstStart, firstEnd, people.asha),
        overlap(day, secondStart, secondEnd, people.rohan),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(results.find((r) => r.status === 'rejected').reason.code).toBe('SLOT_TAKEN');
    }
    expect(await Appointment.countDocuments({ doctor: people.doctor._id, status: 'booked' })).toBe(3);
  });
});
