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
const cancel = (token, id, reason = '') =>
  request(app).post(`/api/appointments/${id}/cancel`).set('Authorization', `Bearer ${token}`).send({ reason });
const editReason = (token, id, reason) =>
  request(app).patch(`/api/appointments/${id}`).set('Authorization', `Bearer ${token}`).send({ reason });
const upcoming = async () => (await book(ashaToken, { doctorId: people.doctor.id, date: inDays(2), time: '10:00' })).body;
// An appointment that started an hour ago, written straight to the database (the API refuses to book the past).
const started = () => {
  const startsAt = new Date(Date.now() - 60 * 60 * 1000);
  return Appointment.create({
    doctor: people.doctor._id,
    patient: people.asha._id,
    createdBy: people.asha._id,
    startsAt,
    endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
    reason: 'Original reason',
  });
};

// Appointment lifecycle: an upcoming appointment can be cancelled or edited once; one that has started cannot (A-007).
describe('cancelling and editing (lifecycle)', () => {
  test('six cancels at the same moment: exactly one succeeds, the rest get 400 NOT_ACTIVE', async () => {
    const created = await upcoming();

    const responses = await Promise.all([
      ...[1, 2, 3].map((n) => cancel(ashaToken, created._id, `patient ${n}`)),
      ...[1, 2, 3].map((n) => cancel(deskToken, created._id, `desk ${n}`)),
    ]);

    expect(responses.map((r) => r.status).sort()).toEqual([200, 400, 400, 400, 400, 400]);
    expect(responses.filter((r) => r.status === 400).every((r) => r.body.error.code === 'NOT_ACTIVE')).toBe(true);
    const stored = await Appointment.findById(created._id);
    const winner = responses.find((r) => r.status === 200);
    expect(stored.cancelReason).toBe(winner.body.cancelReason);
  });

  test('an appointment that has already started cannot be cancelled', async () => {
    const past = await started();

    const res = await cancel(ashaToken, String(past._id), 'too late');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ALREADY_STARTED');
    expect((await Appointment.findById(past._id)).status).toBe('booked');
  });

  test('the reason of an appointment that has already started cannot be edited', async () => {
    const past = await started();

    const res = await editReason(ashaToken, String(past._id), 'changed');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ALREADY_STARTED');
    expect((await Appointment.findById(past._id)).reason).toBe('Original reason');
  });

  // Guards: these passed before the fix and must keep passing.
  test('cancelling an upcoming appointment records who cancelled it and why', async () => {
    const created = await upcoming();

    const res = await cancel(ashaToken, created._id, 'Feeling better');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('cancelled');
    expect(res.body.cancelReason).toBe('Feeling better');
    expect(res.body.cancelledBy).toBe(String(people.asha._id));
  });

  test('cancelling twice one after the other: the second is 400 NOT_ACTIVE', async () => {
    const created = await upcoming();
    await cancel(ashaToken, created._id);

    const res = await cancel(ashaToken, created._id);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NOT_ACTIVE');
  });

  test('the reason of an upcoming appointment can be edited, and a cancelled one cannot', async () => {
    const created = await upcoming();

    expect((await editReason(ashaToken, created._id, 'New reason')).body.reason).toBe('New reason');
    await cancel(ashaToken, created._id);
    const res = await editReason(ashaToken, created._id, 'Too late');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NOT_ACTIVE');
  });
});
