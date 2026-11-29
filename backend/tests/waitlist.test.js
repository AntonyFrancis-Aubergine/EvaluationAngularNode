import mongoose from 'mongoose';
import Appointment from '../src/models/Appointment.js';
import Doctor from '../src/models/Doctor.js';
import User from '../src/models/User.js';
import { toInstant } from '../src/services/time.js';
import { app, request, setup, teardown, reset, tokenFor, inDays, PASSWORD } from './helpers.js';

beforeAll(setup);
afterAll(teardown);

let people;
let ashaToken;
let rohanToken;
let deskToken;
let adminToken;
beforeEach(async () => {
  people = await reset();
  ashaToken = await tokenFor(people.asha);
  rohanToken = await tokenFor(people.rohan);
  deskToken = await tokenFor(people.receptionist);
  adminToken = await tokenFor(people.admin);
});

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const doctorId = () => people.doctor.id;
const join = (token, day, doctor = doctorId()) =>
  request(app).post('/api/waitlist').set(auth(token)).send({ doctorId: doctor, date: inDays(day) });
const entries = (token) => request(app).get('/api/waitlist').set(auth(token));
const leave = (token, id) => request(app).delete(`/api/waitlist/${id}`).set(auth(token));
const book = (token, day, time = '10:00', doctor = doctorId()) =>
  request(app).post('/api/appointments').set(auth(token)).send({ doctorId: doctor, date: inDays(day), time });
const cancel = (token, id) => request(app).post(`/api/appointments/${id}/cancel`).set(auth(token)).send({});
const reschedule = (token, id, day, time) =>
  request(app).post(`/api/appointments/${id}/reschedule`).set(auth(token)).send({ date: inDays(day), time });
const notes = async (token) => (await request(app).get('/api/notifications').set(auth(token))).body;
const upcomingOf = (user) => Appointment.find({ patient: user._id, status: 'booked' }).sort({ startsAt: 1 });
const statuses = (responses) => responses.map((r) => r.status).sort();
const slotAt = (day, time) => toInstant(inDays(day), time);
const bookedAt = (day, time) =>
  Appointment.find({ doctor: people.doctor._id, status: 'booked', startsAt: slotAt(day, time) });

// A patient who is not one of the two in reset(), so a waitlist can have three people on it.
async function newPatient(name) {
  const passwordHash = await User.hashPassword(PASSWORD);
  const patient = await User.create({ name, email: `${name.toLowerCase()}@test.dev`, role: 'patient', passwordHash });
  return { patient, token: await tokenFor(patient) };
}

// Makes every write to the notifications collection fail inside the database itself (as in notifications.test.js).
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

// B2. Waitlist: a patient asks for a day; a slot that is freed goes to the earliest entry that can still take it (invariant 10).
describe('joining the waitlist (B2)', () => {
  test('returns 201 with the entry: id, the doctor, the date and when it was made, and nothing else', async () => {
    const res = await join(ashaToken, 3);

    expect(res.status).toBe(201);
    expect(Object.keys(res.body).sort()).toEqual(['_id', 'createdAt', 'date', 'doctor']);
    expect(res.body.date).toBe(inDays(3));
    expect(res.body.doctor).toEqual({ _id: doctorId(), name: 'Dr. Test', specialty: 'General medicine' });
    expect(Number.isNaN(Date.parse(res.body.createdAt))).toBe(false);
  });

  test('the same doctor and date twice is a 409 ALREADY_ON_WAITLIST, and there is still one entry', async () => {
    await join(ashaToken, 3);

    const res = await join(ashaToken, 3);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_ON_WAITLIST');
    expect((await entries(ashaToken)).body).toHaveLength(1);
  });

  test('two joins at the same moment: one 201 and one 409', async () => {
    const responses = await Promise.all([join(ashaToken, 3), join(ashaToken, 3)]);

    expect(statuses(responses)).toEqual([201, 409]);
    expect((await entries(ashaToken)).body).toHaveLength(1);
  });

  test('another day, another doctor, or another patient is a different entry', async () => {
    const other = await Doctor.create({ name: 'Dr. Other', specialty: 'ENT', workStart: '09:00', workEnd: '17:00', slotMinutes: 30 });

    const results = await Promise.all([
      join(ashaToken, 3),
      join(ashaToken, 4),
      join(ashaToken, 3, other.id),
      join(rohanToken, 3),
    ]);

    expect(statuses(results)).toEqual([201, 201, 201, 201]);
  });

  test('a day that still has free times can be joined (the screen only offers it when the day is full)', async () => {
    expect((await join(ashaToken, 3)).status).toBe(201);
  });

  test.each([
    ['no body at all', undefined],
    ['no doctorId', { date: inDays(3) }],
    ['a doctorId that is not an id', { doctorId: 'not-an-id', date: inDays(3) }],
    ['no date', { doctorId: '64b64b64b64b64b64b64b64b' }],
    ['a date that does not exist', { doctorId: '64b64b64b64b64b64b64b64b', date: '2026-02-30' }],
    ['a date that is not text', { doctorId: '64b64b64b64b64b64b64b64b', date: { $gt: '' } }],
  ])('%s is a 400 VALIDATION', async (_name, body) => {
    const res = await request(app).post('/api/waitlist').set(auth(ashaToken)).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION');
  });

  test('a day that has passed is a 400 IN_PAST', async () => {
    const past = await join(ashaToken, -1);

    expect(past.status).toBe(400);
    expect(past.body.error.code).toBe('IN_PAST');
  });

  // Today is joinable only while the doctor still has a time left to start: a slot that has started can never be freed.
  // The clock is fixed (only Date, in clinic time) so these tests do not depend on when they run. The login comes after
  // the clock is set, because a token signed at the real time would be expired or not yet valid at the fixed time.
  describe('today', () => {
    afterEach(() => vi.useRealTimers());
    const clinicNow = async (time) => {
      const day = inDays(0); // read before the clock is fixed
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(`${day}T${time}+05:30`));
      return { asha: await tokenFor(people.asha), rohan: await tokenFor(people.rohan) };
    };

    test('is allowed while the doctor has a time left (09:00 to 17:00, it is 12:00)', async () => {
      const { asha } = await clinicNow('12:00:00');

      expect((await join(asha, 0)).status).toBe(201);
    });

    test('is allowed until the last slot starts (16:30) and refused from then on', async () => {
      const before = await clinicNow('16:29:59');
      expect((await join(before.asha, 0)).status).toBe(201);

      const { rohan } = await clinicNow('16:30:00');
      const res = await join(rohan, 0);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('IN_PAST');
      expect(res.body.error.message).toBe('That day is over for this doctor.');
    });

    test('after the doctor has finished it is a 400 IN_PAST, and nothing is stored', async () => {
      const { asha } = await clinicNow('17:30:00');

      const res = await join(asha, 0);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('IN_PAST');
      expect((await entries(asha)).body).toEqual([]);
    });

    test('a later day is still open when today is over', async () => {
      const { asha } = await clinicNow('17:30:00');

      expect((await join(asha, 1)).status).toBe(201);
    });
  });

  test('more than 30 days ahead is a 400 TOO_FAR_AHEAD, exactly 30 is allowed', async () => {
    const far = await join(ashaToken, 31);

    expect(far.status).toBe(400);
    expect(far.body.error.code).toBe('TOO_FAR_AHEAD');
    expect((await join(ashaToken, 45)).body.error.code).toBe('TOO_FAR_AHEAD');
    expect((await join(ashaToken, 30)).status).toBe(201);
  });

  test('a doctor that does not exist, or is no longer active, is a 404', async () => {
    expect((await join(ashaToken, 3, '64b64b64b64b64b64b64b64b')).status).toBe(404);
    await Doctor.updateOne({ _id: people.doctor._id }, { active: false });
    expect((await join(ashaToken, 3)).status).toBe(404);
  });

  test('staff cannot join: 403 FORBIDDEN (patients only)', async () => {
    for (const token of [deskToken, adminToken]) {
      const res = await join(token, 3);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  });

  test.each([
    ['post', '/api/waitlist'],
    ['get', '/api/waitlist'],
    ['delete', '/api/waitlist/64b64b64b64b64b64b64b64b'],
  ])('%s %s without a token is a 401', async (method, url) => {
    expect((await request(app)[method](url)).status).toBe(401);
  });
});

describe('seeing and leaving the waitlist (B2)', () => {
  test('the list is the caller’s own, earliest date first, with no patient in it', async () => {
    await join(ashaToken, 5);
    await join(ashaToken, 3);
    await join(rohanToken, 4);

    const { body } = await entries(ashaToken);

    expect(body.map((e) => e.date)).toEqual([inDays(3), inDays(5)]);
    expect(body.every((e) => !('patient' in e) && e.doctor.name === 'Dr. Test')).toBe(true);
    expect((await entries(rohanToken)).body).toHaveLength(1);
  });

  test('two entries for the same day come in the order they were made', async () => {
    const other = await Doctor.create({ name: 'Dr. Other', specialty: 'ENT', workStart: '09:00', workEnd: '17:00', slotMinutes: 30 });
    await join(ashaToken, 3, other.id);
    await join(ashaToken, 3);

    expect((await entries(ashaToken)).body.map((e) => e.doctor.name)).toEqual(['Dr. Other', 'Dr. Test']);
  });

  test('an entry for a day that has already passed is not listed', async () => {
    await mongoose.connection.collection('waitlists').insertOne({
      patient: people.asha._id,
      doctor: people.doctor._id,
      date: inDays(-2),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await join(ashaToken, 3);

    expect((await entries(ashaToken)).body.map((e) => e.date)).toEqual([inDays(3)]);
  });

  test('staff get a 403 on the list', async () => {
    expect((await entries(deskToken)).status).toBe(403);
  });

  describe('DELETE /:id', () => {
    test('removes your own entry with a 204, and it is gone from the list', async () => {
      const entry = (await join(ashaToken, 3)).body;

      const res = await leave(ashaToken, entry._id);

      expect(res.status).toBe(204);
      expect(res.text).toBe('');
      expect((await entries(ashaToken)).body).toEqual([]);
    });

    test('removing it again is a 404', async () => {
      const entry = (await join(ashaToken, 3)).body;
      await leave(ashaToken, entry._id);

      const res = await leave(ashaToken, entry._id);

      expect(res.status).toBe(404);
      // the service's own answer: a missing route would give "Route not found." and must not satisfy this test
      expect(res.body.error.message).toBe('Waitlist entry not found.');
    });

    test.each([
      ['another patient’s entry', (entry) => entry._id, 'Waitlist entry not found.'],
      ['an id that is not an entry', () => '64b64b64b64b64b64b64b64b', 'Waitlist entry not found.'],
      ['text that is not an id', () => 'not-an-id', 'Not found.'], // the cast error handler's answer
    ])('%s is a 404, and nothing is removed', async (_name, pick, message) => {
      const entry = (await join(ashaToken, 3)).body;

      const res = await leave(rohanToken, pick(entry));

      expect(res.status).toBe(404);
      expect(res.body.error.message).toBe(message);
      expect((await entries(ashaToken)).body).toHaveLength(1);
    });

    test('staff get a 403', async () => {
      const entry = (await join(ashaToken, 3)).body;

      expect((await leave(deskToken, entry._id)).status).toBe(403);
      expect((await entries(ashaToken)).body).toHaveLength(1);
    });
  });
});

describe('a freed slot goes to the waitlist (invariant 10)', () => {
  // Asha holds 10:00 on day 3; Rohan, then Meera, are waiting for that day.
  let asha10;
  let meera;
  beforeEach(async () => {
    meera = await newPatient('Meera');
    asha10 = (await book(ashaToken, 3, '10:00')).body;
    await join(rohanToken, 3);
    await join(meera.token, 3);
  });

  test('a patient cancelling gives the slot to the earliest entry, with everything the server owns', async () => {
    expect((await cancel(ashaToken, asha10._id)).status).toBe(200);

    const [promoted, ...rest] = await bookedAt(3, '10:00');
    expect(rest).toEqual([]);
    expect(String(promoted.patient)).toBe(String(people.rohan._id));
    expect(String(promoted.createdBy)).toBe(String(people.rohan._id));
    expect(String(promoted.doctor)).toBe(String(people.doctor._id));
    expect(promoted.endsAt.getTime()).toBe(slotAt(3, '10:00').getTime() + 30 * 60 * 1000);
    expect(promoted.status).toBe('booked');
    expect(promoted.reason).toBe('');
    // Rohan's entry is used up; Meera keeps hers, and gets nothing yet
    expect((await entries(rohanToken)).body).toEqual([]);
    expect((await entries(meera.token)).body).toHaveLength(1);
    expect(await upcomingOf(meera.patient)).toHaveLength(0);
  });

  test('the promoted patient gets one waitlist_promoted notification that names the doctor and the time', async () => {
    await cancel(ashaToken, asha10._id);

    const rohanNotes = await notes(rohanToken);
    expect(rohanNotes).toHaveLength(1);
    expect(rohanNotes[0]).toMatchObject({ type: 'waitlist_promoted', read: false });
    expect(rohanNotes[0].appointment).toBe(String((await bookedAt(3, '10:00'))[0]._id));
    expect(rohanNotes[0].message).toMatch(/waitlist/i);
    expect(rohanNotes[0].message).toContain('Dr. Test');
    expect(rohanNotes[0].message).toContain('10:00');
    expect(await notes(meera.token)).toEqual([]);
  });

  test('the front desk cancelling does the same, and the patient who lost the slot is told too', async () => {
    await cancel(deskToken, asha10._id);

    expect((await bookedAt(3, '10:00')).map((a) => String(a.patient))).toEqual([String(people.rohan._id)]);
    expect((await notes(ashaToken)).map((n) => n.type)).toEqual(['appointment_cancelled']);
    expect((await notes(rohanToken)).map((n) => n.type)).toEqual(['waitlist_promoted']);
  });

  test('moving an appointment away frees the old slot for the waitlist', async () => {
    const res = await reschedule(ashaToken, asha10._id, 4, '11:00');

    expect(res.status).toBe(200);
    expect((await bookedAt(3, '10:00')).map((a) => String(a.patient))).toEqual([String(people.rohan._id)]);
    expect((await Appointment.findById(asha10._id)).startsAt.toISOString()).toBe(slotAt(4, '11:00').toISOString());
    expect((await entries(rohanToken)).body).toEqual([]);
  });

  test('moving to a later time on the same day also frees the old slot', async () => {
    await reschedule(deskToken, asha10._id, 3, '14:00');

    expect((await bookedAt(3, '10:00')).map((a) => String(a.patient))).toEqual([String(people.rohan._id)]);
    expect(await bookedAt(3, '14:00')).toHaveLength(1);
  });

  test('a move to the time it already has frees nothing, so nobody is promoted', async () => {
    const res = await reschedule(ashaToken, asha10._id, 3, '10:00');

    expect(res.status).toBe(200);
    expect(String((await bookedAt(3, '10:00'))[0].patient)).toBe(String(people.asha._id));
    expect((await entries(rohanToken)).body).toHaveLength(1);
    expect(await upcomingOf(people.rohan)).toHaveLength(0);
    expect(await notes(rohanToken)).toEqual([]);
  });

  test('a failed move or cancel promotes nobody', async () => {
    await cancel(ashaToken, asha10._id); // Rohan is promoted into 10:00
    const again = await cancel(ashaToken, asha10._id); // already cancelled

    expect(again.status).toBe(400);
    expect((await entries(meera.token)).body).toHaveLength(1);
    expect(await upcomingOf(meera.patient)).toHaveLength(0);
  });

  test('entries for another day or another doctor are not promoted', async () => {
    const other = await Doctor.create({ name: 'Dr. Other', specialty: 'ENT', workStart: '09:00', workEnd: '17:00', slotMinutes: 30 });
    const lonely = await newPatient('Lonely');
    await join(lonely.token, 4);
    await join(lonely.token, 3, other.id);

    await cancel(ashaToken, asha10._id);

    expect(await upcomingOf(lonely.patient)).toHaveLength(0);
    expect((await entries(lonely.token)).body).toHaveLength(2);
  });

  test('a slot nobody is waiting for simply stays free', async () => {
    const free = (await book(ashaToken, 6, '10:00')).body;

    expect((await cancel(ashaToken, free._id)).status).toBe(200);

    expect(await bookedAt(6, '10:00')).toEqual([]);
  });

  describe('who can still take it', () => {
    test('a patient who already holds 3 upcoming appointments is skipped and keeps their place', async () => {
      for (const day of [10, 11, 12]) await book(rohanToken, day);

      await cancel(ashaToken, asha10._id);

      expect((await bookedAt(3, '10:00')).map((a) => String(a.patient))).toEqual([String(meera.patient._id)]);
      expect((await entries(rohanToken)).body).toHaveLength(1);
      expect(await upcomingOf(people.rohan)).toHaveLength(3);
      expect(await notes(rohanToken)).toEqual([]);
    });

    test('a patient with 2 appointments takes it and ends at exactly 3', async () => {
      for (const day of [10, 11]) await book(rohanToken, day);

      await cancel(ashaToken, asha10._id);

      expect(await upcomingOf(people.rohan)).toHaveLength(3);
    });

    test('the patient who frees the slot is not given it back, even if they are first in line', async () => {
      const ashaFirst = (await book(ashaToken, 7, '10:00')).body;
      await join(ashaToken, 7);
      await join(rohanToken, 7);

      await cancel(ashaToken, ashaFirst._id);

      expect((await bookedAt(7, '10:00')).map((a) => String(a.patient))).toEqual([String(people.rohan._id)]);
      expect((await entries(ashaToken)).body.map((e) => e.date)).toContain(inDays(7)); // her entry is not used up
    });

    test('a patient who already holds another slot with the same doctor that day can still be promoted', async () => {
      await book(rohanToken, 3, '11:00');

      await cancel(ashaToken, asha10._id);

      expect((await upcomingOf(people.rohan)).map((a) => a.startsAt.toISOString())).toEqual([
        slotAt(3, '10:00').toISOString(),
        slotAt(3, '11:00').toISOString(),
      ]);
    });

    test('if nobody on the list can take it, the slot stays free and the cancel still works', async () => {
      for (const [token, time] of [[rohanToken, '10:00'], [meera.token, '11:00']]) {
        for (const day of [10, 11, 12]) await book(token, day, time); // different times: one doctor cannot see two at once
      }

      const res = await cancel(ashaToken, asha10._id);

      expect(res.status).toBe(200);
      expect(await bookedAt(3, '10:00')).toEqual([]);
      expect((await entries(rohanToken)).body).toHaveLength(1);
      expect((await entries(meera.token)).body).toHaveLength(1);
    });
  });

  describe('all or nothing, and at the same moment (rules 5 and 8)', () => {
    afterEach(allowNotificationWrites);

    test('if the promotion cannot be written, the cancel does not happen either', async () => {
      await refuseNotificationWrites();

      const res = await cancel(ashaToken, asha10._id);

      expect(res.status).toBe(500);
      expect((await Appointment.findById(asha10._id)).status).toBe('booked');
      expect(await upcomingOf(people.rohan)).toHaveLength(0);
      expect((await entries(rohanToken)).body).toHaveLength(1);
    });

    test('two slots freed at the same moment: each waiting patient gets exactly one, and no slot is booked twice', async () => {
      const asha1030 = (await book(ashaToken, 3, '10:30')).body;

      const responses = await Promise.all([cancel(ashaToken, asha10._id), cancel(ashaToken, asha1030._id)]);

      expect(statuses(responses)).toEqual([200, 200]);
      expect((await bookedAt(3, '10:00')).length + (await bookedAt(3, '10:30')).length).toBe(2);
      expect(await upcomingOf(people.rohan)).toHaveLength(1);
      expect(await upcomingOf(meera.patient)).toHaveLength(1);
      expect((await entries(rohanToken)).body).toEqual([]);
      expect((await entries(meera.token)).body).toEqual([]);
    });

    test('one waiting patient and two slots freed at once: they get one, never two for one entry', async () => {
      await leave(meera.token, (await entries(meera.token)).body[0]._id);
      const asha1030 = (await book(ashaToken, 3, '10:30')).body;

      await Promise.all([cancel(ashaToken, asha10._id), cancel(ashaToken, asha1030._id)]);

      expect(await upcomingOf(people.rohan)).toHaveLength(1);
      expect((await bookedAt(3, '10:00')).length + (await bookedAt(3, '10:30')).length).toBe(1);
    });

    test('a promotion and an ordinary booking of the same slot at once: the waitlist always wins it', async () => {
      const [cancelled, booking] = await Promise.all([cancel(ashaToken, asha10._id), book(meera.token, 3, '10:00')]);

      expect(cancelled.status).toBe(200);
      const holders = (await bookedAt(3, '10:00')).map((a) => String(a.patient));
      expect(holders).toHaveLength(1);
      // either the booking came while the slot was still Asha's (409), or after Rohan was promoted (409)
      expect(booking.status).toBe(409);
      expect(holders).toEqual([String(people.rohan._id)]);
    });
  });
});

// A patient who books a slot they already hold is told so, instead of "just been taken by someone else".
describe('booking a slot you already hold', () => {
  test('is still a 409 SLOT_TAKEN, with a message that says it is your own', async () => {
    await book(ashaToken, 3, '10:00');

    const res = await book(ashaToken, 3, '10:00');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SLOT_TAKEN');
    expect(res.body.error.message).toBe('You already have an appointment at this time.');
  });

  test('someone else’s slot keeps the old message', async () => {
    await book(ashaToken, 3, '10:00');

    const res = await book(rohanToken, 3, '10:00');

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('That slot has just been taken.');
  });

  // The receptionist reads the answer, so it must not say "You".
  test('when staff book it for the patient, the message speaks about the patient', async () => {
    await book(ashaToken, 3, '10:00');

    const res = await request(app)
      .post('/api/appointments')
      .set(auth(deskToken))
      .send({ doctorId: doctorId(), patientId: people.asha.id, date: inDays(3), time: '10:00' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SLOT_TAKEN');
    expect(res.body.error.message).toBe('That patient already has an appointment at this time.');
  });
});
