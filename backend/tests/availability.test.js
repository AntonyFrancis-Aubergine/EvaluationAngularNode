import Appointment from '../src/models/Appointment.js';
import Doctor from '../src/models/Doctor.js';
import { toInstant } from '../src/services/time.js';
import { app, request, setup, teardown, reset, tokenFor, inDays } from './helpers.js';

beforeAll(setup);
afterAll(teardown);

let people;
let ashaToken;
beforeEach(async () => {
  people = await reset();
  ashaToken = await tokenFor(people.asha);
});

const slotsOn = async (date) => {
  const res = await request(app)
    .get(`/api/doctors/${people.doctor.id}/availability`)
    .query({ date })
    .set('Authorization', `Bearer ${ashaToken}`);
  return Object.fromEntries(res.body[0].slots.map((s) => [s.time, s.available]));
};

// A slot is available only when no booked appointment overlaps it, not only when one starts at exactly the same time.
describe('free slots and overlapping appointments', () => {
  test('a slot that overlaps a longer appointment is not available', async () => {
    // 10:00-10:30 was booked while slots were 30 minutes; the doctor now sees patients every 20 minutes.
    const date = inDays(2);
    const startsAt = toInstant(date, '10:00');
    await Appointment.create({
      doctor: people.doctor._id,
      patient: people.asha._id,
      createdBy: people.asha._id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
    });
    await Doctor.updateOne({ _id: people.doctor._id }, { slotMinutes: 20 });

    const slots = await slotsOn(date);

    expect(slots['10:00']).toBe(false);
    expect(slots['10:20']).toBe(false);
    expect(slots['10:40']).toBe(true);
  });

  // Guard: a neighbouring slot stays free (rule 4).
  test('the slot right after a booked one is still available', async () => {
    const date = inDays(2);
    await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${ashaToken}`)
      .send({ doctorId: people.doctor.id, date, time: '10:00' });

    const slots = await slotsOn(date);

    expect(slots['10:00']).toBe(false);
    expect(slots['10:30']).toBe(true);
    expect(slots['09:30']).toBe(true);
  });
});
