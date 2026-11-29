import Appointment from '../src/models/Appointment.js';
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
const reschedule = (token, id, body) =>
  request(app).post(`/api/appointments/${id}/reschedule`).set(auth(token)).send(body);
const cancel = (token, id) => request(app).post(`/api/appointments/${id}/cancel`).set(auth(token)).send({});
const to = (day, time) => ({ date: inDays(day), time });
const statuses = (responses) => responses.map((r) => r.status).sort();
// What is stored for an appointment, as the two times it occupies.
const timesOf = async (id) => {
  const { startsAt, endsAt } = await Appointment.findById(id);
  return { startsAt, endsAt };
};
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

// B1. Reschedule: the appointment keeps its id and moves; every rule applies to the new time; a failed move changes nothing (invariant 9).
describe('rescheduling (B1)', () => {
  describe('a successful move', () => {
    test('returns 200 with the same id at the new time, and nothing else about it changes', async () => {
      const created = (await book(ashaToken, 2, '10:00')).body;

      const res = await reschedule(ashaToken, created._id, to(3, '11:00'));

      expect(res.status).toBe(200);
      expect(res.body._id).toBe(created._id);
      const startsAt = toInstant(inDays(3), '11:00');
      expect(res.body.startsAt).toBe(startsAt.toISOString());
      expect(res.body.endsAt).toBe(new Date(startsAt.getTime() + 30 * 60 * 1000).toISOString());
      expect(res.body).toMatchObject({ status: 'booked', doctor: created.doctor, patient: created.patient });
      expect(await Appointment.countDocuments({})).toBe(1);
      const stored = await Appointment.findById(created._id);
      expect(stored.startsAt.toISOString()).toBe(startsAt.toISOString());
      expect(stored.reason).toBe(created.reason);
      expect(String(stored.createdBy)).toBe(String(people.asha._id));
    });

    test('frees the old slot: someone else can book it afterwards', async () => {
      const created = (await book(ashaToken, 2, '10:00')).body;
      await reschedule(ashaToken, created._id, to(3, '11:00'));

      const res = await book(rohanToken, 2, '10:00');

      expect(res.status).toBe(201);
    });

    test('moving to its own current time works (it does not clash with itself)', async () => {
      const created = (await book(ashaToken, 2, '10:00')).body;

      const res = await reschedule(ashaToken, created._id, to(2, '10:00'));

      expect(res.status).toBe(200);
      expect(res.body.startsAt).toBe(created.startsAt);
    });

    test('a patient who holds 3 upcoming appointments can still move one (it is a move, not a new booking)', async () => {
      const first = (await book(ashaToken, 2)).body;
      await book(ashaToken, 3);
      await book(ashaToken, 4);

      const res = await reschedule(ashaToken, first._id, to(5, '10:00'));

      expect(res.status).toBe(200);
      expect(await Appointment.countDocuments({ patient: people.asha._id, status: 'booked' })).toBe(3);
    });

    // Rule 4: back-to-back is not a clash
    test.each(['09:30', '10:30'])('moving next to another appointment (%s, back to back) is allowed', async (time) => {
      await book(rohanToken, 3, '10:00');
      const created = (await book(ashaToken, 2, '14:00')).body;

      const res = await reschedule(ashaToken, created._id, to(3, time));

      expect(res.status).toBe(200);
    });

    test('the front desk can move a patient’s appointment, beyond the 30 days a patient is limited to', async () => {
      const created = (await book(ashaToken, 2)).body;

      const res = await reschedule(deskToken, created._id, to(45, '10:00'));

      expect(res.status).toBe(200);
      expect((await Appointment.findById(created._id)).startsAt.toISOString()).toBe(
        toInstant(inDays(45), '10:00').toISOString(),
      );
    });
  });

  describe('a failed move changes nothing (invariant 9)', () => {
    test('a taken slot is a 409 SLOT_TAKEN, and neither appointment moves', async () => {
      const mine = (await book(ashaToken, 2, '10:00')).body;
      const theirs = (await book(rohanToken, 3, '11:00')).body;
      const before = { mine: await timesOf(mine._id), theirs: await timesOf(theirs._id) };

      const res = await reschedule(ashaToken, mine._id, to(3, '11:00'));

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('SLOT_TAKEN');
      expect(await timesOf(mine._id)).toEqual(before.mine);
      expect(await timesOf(theirs._id)).toEqual(before.theirs);
      expect((await Appointment.findById(mine._id)).status).toBe('booked');
    });

    // Moving onto another slot the same patient already holds with that doctor: the 409 speaks to whoever is moving it
    // ("You" for the patient, "That patient" for staff), whoever originally created the appointment.
    describe('onto a slot the patient already holds', () => {
      const ownClash = async (creatorToken, patientOfCreator) => {
        const moved = (
          await request(app)
            .post('/api/appointments')
            .set(auth(creatorToken))
            .send({ doctorId: people.doctor.id, date: inDays(3), time: '10:00', ...patientOfCreator })
        ).body;
        await book(ashaToken, 3, '11:00');
        return moved;
      };

      test('a patient moving their own appointment is told "You"', async () => {
        const moved = await ownClash(ashaToken, {});

        const res = await reschedule(ashaToken, moved._id, to(3, '11:00'));

        expect(res.status).toBe(409);
        expect(res.body.error.message).toBe('You already have an appointment at this time.');
      });

      test('a patient moving an appointment the front desk made for them is also told "You"', async () => {
        const moved = await ownClash(deskToken, { patientId: people.asha.id });

        const res = await reschedule(ashaToken, moved._id, to(3, '11:00'));

        expect(res.status).toBe(409);
        expect(res.body.error.message).toBe('You already have an appointment at this time.');
      });

      test('staff moving an appointment the patient made are told "That patient"', async () => {
        const moved = await ownClash(ashaToken, {});

        const res = await reschedule(deskToken, moved._id, to(3, '11:00'));

        expect(res.status).toBe(409);
        expect(res.body.error.message).toBe('That patient already has an appointment at this time.');
      });
    });

    // Rules 2 and 6, and the past. Each is refused with its usual code and the appointment stays where it was.
    test.each([
      ['a time that has passed', 'IN_PAST', to(-1, '10:00')],
      ['a time off the slot grid', 'OFF_GRID', to(3, '10:15')],
      ['a time before opening', 'OUTSIDE_HOURS', to(3, '08:30')],
      ['a time at closing (the last slot is 16:30)', 'OUTSIDE_HOURS', to(3, '17:00')],
      ['a date more than 30 days ahead', 'TOO_FAR_AHEAD', to(31, '10:00')],
    ])('%s is a 400 %s', async (_name, code, body) => {
      const created = (await book(ashaToken, 2, '10:00')).body;
      const before = await timesOf(created._id);

      const res = await reschedule(ashaToken, created._id, body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(code);
      expect(await timesOf(created._id)).toEqual(before);
    });

    test('exactly 30 days ahead is still allowed for a patient', async () => {
      const created = (await book(ashaToken, 2, '10:00')).body;

      expect((await reschedule(ashaToken, created._id, to(30, '10:00'))).status).toBe(200);
    });

    test('a cancelled appointment cannot be moved: 400 NOT_ACTIVE', async () => {
      const created = (await book(ashaToken, 2)).body;
      await cancel(ashaToken, created._id);

      const res = await reschedule(ashaToken, created._id, to(3, '10:00'));

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('NOT_ACTIVE');
      expect((await Appointment.findById(created._id)).status).toBe('cancelled');
    });

    test('an appointment that has already started cannot be moved: 400 ALREADY_STARTED', async () => {
      const past = await started();
      const before = await timesOf(past._id);

      const res = await reschedule(ashaToken, String(past._id), to(3, '10:00'));

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ALREADY_STARTED');
      expect(await timesOf(past._id)).toEqual(before);
    });
  });

  describe('who may reschedule (rule 7)', () => {
    test('another patient gets a 404, and the appointment stays where it was', async () => {
      const created = (await book(ashaToken, 2)).body;
      const before = await timesOf(created._id);

      const res = await reschedule(rohanToken, created._id, to(3, '10:00'));

      expect(res.status).toBe(404);
      // the service's own answer: a missing route would give "Route not found." and must not satisfy this test
      expect(res.body.error.message).toBe('Appointment not found.');
      expect(await timesOf(created._id)).toEqual(before);
    });

    test.each([
      ['not-an-id', 'Not found.'], // the cast error handler's answer
      ['64b64b64b64b64b64b64b64b', 'Appointment not found.'],
    ])('an id that is not an appointment (%s) is a 404', async (id, message) => {
      const res = await reschedule(ashaToken, id, to(3, '10:00'));

      expect(res.status).toBe(404);
      expect(res.body.error.message).toBe(message);
    });

    test('without a token it is a 401', async () => {
      const created = (await book(ashaToken, 2)).body;

      const res = await request(app).post(`/api/appointments/${created._id}/reschedule`).send(to(3, '10:00'));

      expect(res.status).toBe(401);
    });
  });

  describe('the request body', () => {
    test.each([
      ['no body at all', undefined],
      ['no time', { date: inDays(3) }],
      ['no date', { time: '10:00' }],
      ['a date that is not a date', { date: '2026-02-30', time: '10:00' }],
      ['a time that is not a time', { date: inDays(3), time: '10am' }],
      ['a date that is not text', { date: { $gt: '' }, time: '10:00' }],
    ])('%s is a 400 VALIDATION', async (_name, body) => {
      const created = (await book(ashaToken, 2)).body;
      const before = await timesOf(created._id);

      const res = await reschedule(ashaToken, created._id, body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION');
      expect(await timesOf(created._id)).toEqual(before);
    });

    test('a doctor, patient or status in the body is ignored: only the time moves', async () => {
      const created = (await book(ashaToken, 2)).body;

      const res = await reschedule(ashaToken, created._id, {
        ...to(3, '10:00'),
        patient: String(people.rohan._id),
        status: 'cancelled',
      });

      expect(res.status).toBe(200);
      const stored = await Appointment.findById(created._id);
      expect(String(stored.patient)).toBe(String(people.asha._id));
      expect(stored.status).toBe('booked');
    });
  });

  // Rule 8 holds for moves too, and a patient loses nothing when they lose the race (invariant 9).
  describe('simultaneous moves', () => {
    test('two patients moving into the same slot at once: exactly one gets it, the other keeps their old slot', async () => {
      const asha = (await book(ashaToken, 2, '10:00')).body;
      const rohan = (await book(rohanToken, 3, '10:00')).body;
      const before = { asha: await timesOf(asha._id), rohan: await timesOf(rohan._id) };

      const responses = await Promise.all([
        reschedule(ashaToken, asha._id, to(4, '11:00')),
        reschedule(rohanToken, rohan._id, to(4, '11:00')),
      ]);

      expect(statuses(responses)).toEqual([200, 409]);
      const target = toInstant(inDays(4), '11:00');
      expect(await Appointment.countDocuments({ doctor: people.doctor._id, status: 'booked', startsAt: target })).toBe(1);
      // whoever lost is still exactly where they were
      const [winner, loser] = responses[0].status === 200 ? [asha, rohan] : [rohan, asha];
      expect((await timesOf(winner._id)).startsAt.toISOString()).toBe(target.toISOString());
      expect(await timesOf(loser._id)).toEqual(before[loser === asha ? 'asha' : 'rohan']);
    });

    test('a move and a booking of the same slot at once: exactly one gets it', async () => {
      const asha = (await book(ashaToken, 2, '10:00')).body;

      const responses = await Promise.all([
        reschedule(ashaToken, asha._id, to(4, '11:00')),
        book(rohanToken, 4, '11:00'),
      ]);

      expect(statuses(responses)).toContain(409);
      expect(statuses(responses).filter((s) => s === 409)).toHaveLength(1);
      expect(await Appointment.countDocuments({ doctor: people.doctor._id, status: 'booked', startsAt: toInstant(inDays(4), '11:00') })).toBe(1);
    });

    test('a patient at the limit who moves one appointment while booking another at once: the move works, the booking is refused', async () => {
      const first = (await book(ashaToken, 2)).body;
      await book(ashaToken, 3);
      await book(ashaToken, 4);

      const [moved, booked] = await Promise.all([
        reschedule(ashaToken, first._id, to(5, '10:00')),
        book(ashaToken, 6),
      ]);

      expect(moved.status).toBe(200);
      expect(booked.status).toBe(400);
      expect(booked.body.error.code).toBe('LIMIT_REACHED');
      expect(await Appointment.countDocuments({ patient: people.asha._id, status: 'booked' })).toBe(3);
    });

    test('six moves of one appointment at once to different times: all succeed one after the other, and one appointment remains', async () => {
      const created = (await book(ashaToken, 2)).body;
      const times = ['09:00', '10:30', '11:00', '12:00', '13:00', '14:00'];

      const responses = await Promise.all(times.map((t) => reschedule(ashaToken, created._id, to(3, t))));

      expect(statuses(responses)).toEqual([200, 200, 200, 200, 200, 200]);
      expect(await Appointment.countDocuments({})).toBe(1);
      expect(await Appointment.countDocuments({ status: 'booked' })).toBe(1);
    });
  });
});
