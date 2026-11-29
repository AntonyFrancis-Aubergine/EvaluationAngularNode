import mongoose from 'mongoose';
import Appointment from '../src/models/Appointment.js';
import User from '../src/models/User.js';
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

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const book = (token, day, time = '10:00') =>
  request(app)
    .post('/api/appointments')
    .set(auth(token))
    .send({ doctorId: people.doctor.id, date: inDays(day), time });
const cancel = (token, id) => request(app).post(`/api/appointments/${id}/cancel`).set(auth(token)).send({});
const reschedule = (token, id, day, time) =>
  request(app).post(`/api/appointments/${id}/reschedule`).set(auth(token)).send({ date: inDays(day), time });
const list = (token) => request(app).get('/api/notifications').set(auth(token));
const unread = async (token) => (await request(app).get('/api/notifications/unread-count').set(auth(token))).body.count;
const markRead = (token, id) => request(app).post(`/api/notifications/${id}/read`).set(auth(token));
const markAll = (token) => request(app).post('/api/notifications/read-all').set(auth(token));
const stored = () => mongoose.connection.collection('notifications').find({}).toArray();
// An appointment that started an hour ago, written straight to the database (the API refuses to book the past).
const started = () => {
  const startsAt = new Date(Date.now() - 60 * 60 * 1000);
  return Appointment.create({
    doctor: people.doctor._id,
    patient: people.asha._id,
    createdBy: people.asha._id,
    startsAt,
    endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
  });
};

// Makes every write to the notifications collection fail inside the database itself, so a test can show that a
// cancel or move whose notification cannot be written does not happen either (D-031).
async function refuseNotificationWrites() {
  const { db } = mongoose.connection;
  if ((await db.listCollections({ name: 'notifications' }).toArray()).length === 0) await db.createCollection('notifications');
  await db.command({
    collMod: 'notifications',
    validator: { $jsonSchema: { bsonType: 'object', required: ['field_that_is_never_there'] } },
    validationLevel: 'strict',
    validationAction: 'error',
  });
}
const allowNotificationWrites = () =>
  mongoose.connection.db.command({ collMod: 'notifications', validator: {}, validationLevel: 'off' });

// B3. A patient is told when staff cancel or move their appointment; patients read and clear their own notifications.
describe('notifications are written (B3)', () => {
  test('a staff cancel gives the patient one appointment_cancelled with the documented fields', async () => {
    const created = (await book(ashaToken, 3)).body;

    expect((await cancel(deskToken, created._id)).status).toBe(200);

    const { body } = await list(ashaToken);
    expect(body).toHaveLength(1);
    const [note] = body;
    expect(Object.keys(note).sort()).toEqual(['_id', 'appointment', 'createdAt', 'message', 'read', 'type']);
    expect(note).toMatchObject({ type: 'appointment_cancelled', appointment: created._id, read: false });
    expect(Number.isNaN(Date.parse(note.createdAt))).toBe(false);
    expect(note.message).toMatch(/cancel/i);
    expect(note.message).toContain('Dr. Test');
    expect(note.message).toContain('10:00'); // the appointment's time, in the patient's time zone (Asia/Kolkata by default)
  });

  test('the cancel reason is not copied into the message', async () => {
    const created = (await book(ashaToken, 3)).body;

    await request(app).post(`/api/appointments/${created._id}/cancel`).set(auth(deskToken)).send({ reason: 'Doctor is ill' });

    expect((await list(ashaToken)).body[0].message).not.toContain('Doctor is ill');
  });

  test('a staff reschedule gives the patient one appointment_rescheduled that names the new time', async () => {
    const created = (await book(ashaToken, 3, '10:00')).body;

    expect((await reschedule(deskToken, created._id, 4, '11:30')).status).toBe(200);

    const { body } = await list(ashaToken);
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({ type: 'appointment_rescheduled', appointment: created._id, read: false });
    expect(body[0].message).toContain('Dr. Test');
    expect(body[0].message).toContain('11:30');
  });

  test('a notification goes only to the appointment’s patient', async () => {
    const created = (await book(ashaToken, 3)).body;
    await cancel(deskToken, created._id);

    expect((await list(rohanToken)).body).toEqual([]);
    expect((await list(deskToken)).body).toEqual([]);
  });

  test('the message shows the time in the patient’s profile time zone', async () => {
    await User.updateOne({ _id: people.asha._id }, { timezone: 'America/New_York' });
    const created = (await book(ashaToken, 3, '10:00')).body;
    const local = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(toInstant(inDays(3), '10:00'));

    await cancel(deskToken, created._id);

    const { message } = (await list(ashaToken)).body[0];
    expect(message).toContain(local);
    expect(message).not.toContain('10:00');
  });

  describe('no notification when there is nothing to tell', () => {
    test('a patient cancelling or moving their own appointment', async () => {
      const first = (await book(ashaToken, 3)).body;
      const second = (await book(ashaToken, 4)).body;

      await cancel(ashaToken, first._id);
      await reschedule(ashaToken, second._id, 5, '11:00');

      expect(await stored()).toEqual([]);
    });

    test('staff moving an appointment to the time it already has', async () => {
      const created = (await book(ashaToken, 3, '10:00')).body;

      const res = await reschedule(deskToken, created._id, 3, '10:00');

      expect(res.status).toBe(200);
      expect(await stored()).toEqual([]);
    });

    test('a failed cancel or move: a taken slot, an appointment already cancelled, one that has started', async () => {
      const mine = (await book(ashaToken, 3, '10:00')).body;
      await book(rohanToken, 4, '11:00');
      const gone = (await book(ashaToken, 5)).body;
      await cancel(deskToken, gone._id);
      const before = (await stored()).length; // the one cancel above
      const past = await started();

      const results = await Promise.all([
        reschedule(deskToken, mine._id, 4, '11:00'), // 409
        cancel(deskToken, gone._id), // 400 NOT_ACTIVE
        reschedule(deskToken, gone._id, 6, '10:00'), // 400 NOT_ACTIVE
        cancel(deskToken, String(past._id)), // 400 ALREADY_STARTED
      ]);

      expect(results.map((r) => r.status)).toEqual([409, 400, 400, 400]);
      expect(before).toBe(1);
      expect(await stored()).toHaveLength(1);
    });
  });

  describe('written together with the change (D-031)', () => {
    afterEach(allowNotificationWrites);

    test('a staff cancel whose notification cannot be written does not happen: the appointment stays booked', async () => {
      const created = (await book(ashaToken, 3)).body;
      await refuseNotificationWrites();

      const res = await cancel(deskToken, created._id);

      expect(res.status).toBe(500);
      const after = await Appointment.findById(created._id);
      expect(after.status).toBe('booked');
      expect(after.cancelledAt).toBeUndefined();
    });

    test('a staff reschedule whose notification cannot be written does not happen: the appointment keeps its time', async () => {
      const created = (await book(ashaToken, 3, '10:00')).body;
      await refuseNotificationWrites();

      const res = await reschedule(deskToken, created._id, 4, '11:00');

      expect(res.status).toBe(500);
      expect((await Appointment.findById(created._id)).startsAt.toISOString()).toBe(created.startsAt);
    });

    test('six staff cancels at the same moment: one wins, one notification', async () => {
      const created = (await book(ashaToken, 3)).body;

      const responses = await Promise.all(Array.from({ length: 6 }, () => cancel(deskToken, created._id)));

      expect(responses.map((r) => r.status).sort()).toEqual([200, 400, 400, 400, 400, 400]);
      expect(await stored()).toHaveLength(1);
    });
  });
});

describe('reading notifications (B3)', () => {
  // Asha has three (cancelled one after another), Rohan has one.
  let ashaNotes;
  beforeEach(async () => {
    for (const day of [3, 4, 5]) await cancel(deskToken, (await book(ashaToken, day)).body._id);
    await cancel(deskToken, (await book(rohanToken, 6)).body._id);
    ashaNotes = (await list(ashaToken)).body;
  });

  test('the list is the caller’s own, newest first', async () => {
    expect(ashaNotes).toHaveLength(3);
    const times = ashaNotes.map((n) => Date.parse(n.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const lastCancelled = await Appointment.findOne({ patient: people.asha._id }).sort({ startsAt: -1 });
    expect(ashaNotes[0].appointment).toBe(String(lastCancelled._id));
    expect((await list(rohanToken)).body).toHaveLength(1);
  });

  test('staff have none of their own, and every route still answers them', async () => {
    expect((await list(deskToken)).body).toEqual([]);
    expect(await unread(deskToken)).toBe(0);
    expect((await markAll(deskToken)).body).toEqual({ updated: 0 });
  });

  test('unread-count counts only the caller’s unread notifications', async () => {
    expect(await unread(ashaToken)).toBe(3);
    expect(await unread(rohanToken)).toBe(1);
  });

  describe('POST /:id/read', () => {
    test('marks one as read and returns it; the count drops by one', async () => {
      const res = await markRead(ashaToken, ashaNotes[0]._id);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ...ashaNotes[0], read: true });
      expect(await unread(ashaToken)).toBe(2);
    });

    test('marking it again is still a 200 and changes nothing', async () => {
      await markRead(ashaToken, ashaNotes[0]._id);

      const res = await markRead(ashaToken, ashaNotes[0]._id);

      expect(res.status).toBe(200);
      expect(res.body.read).toBe(true);
      expect(await unread(ashaToken)).toBe(2);
    });

    // The messages are the service's own answers: a missing route would give "Route not found." and must not satisfy these
    test.each([
      ['another patient’s notification', (n) => n._id, 'Notification not found.'],
      ['an id that is not a notification', () => '64b64b64b64b64b64b64b64b', 'Notification not found.'],
      ['text that is not an id', () => 'not-an-id', 'Not found.'], // the cast error handler's answer
    ])('%s is a 404, and nothing is marked', async (_name, pick, message) => {
      const res = await markRead(rohanToken, pick(ashaNotes[0]));

      expect(res.status).toBe(404);
      expect(res.body.error.message).toBe(message);
      expect(await unread(ashaToken)).toBe(3);
    });

    test('staff cannot mark a patient’s notification either', async () => {
      const res = await markRead(deskToken, ashaNotes[0]._id);

      expect(res.status).toBe(404);
      expect(res.body.error.message).toBe('Notification not found.');
      expect(await unread(ashaToken)).toBe(3);
    });
  });

  describe('POST /read-all', () => {
    test('marks all of the caller’s and says how many; the others are untouched', async () => {
      const res = await markAll(ashaToken);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ updated: 3 });
      expect(await unread(ashaToken)).toBe(0);
      expect(await unread(rohanToken)).toBe(1);
      expect((await list(ashaToken)).body.every((n) => n.read)).toBe(true);
    });

    test('a second call marks nothing', async () => {
      await markAll(ashaToken);

      expect((await markAll(ashaToken)).body).toEqual({ updated: 0 });
    });
  });

  test.each([
    ['get', '/api/notifications'],
    ['get', '/api/notifications/unread-count'],
    ['post', '/api/notifications/read-all'],
    ['post', '/api/notifications/64b64b64b64b64b64b64b64b/read'],
  ])('%s %s without a token is a 401', async (method, url) => {
    expect((await request(app)[method](url)).status).toBe(401);
  });
});
