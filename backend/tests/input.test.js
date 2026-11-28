import Doctor from '../src/models/Doctor.js';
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

const get = (token, path, query = {}) => request(app).get(path).query(query).set('Authorization', `Bearer ${token}`);
const book = (token, body) =>
  request(app).post('/api/appointments').set('Authorization', `Bearer ${token}`).send(body);
const slotsPath = () => `/api/doctors/${people.doctor.id}/availability`;
const expectValidation = (res) => {
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION');
};

// Input checks at the edge: a value the client sends is checked before it is used, and a bad one is a 400.
describe('doctor search', () => {
  test('a search text that is not a valid pattern does not break the search', async () => {
    const res = await get(ashaToken, '/api/doctors', { q: '(' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  test('characters like "." are plain text, not a pattern', async () => {
    const res = await get(ashaToken, '/api/doctors', { q: 'T.st' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  test('a search with two values is refused with 400', async () => {
    const res = await request(app).get('/api/doctors?q=a&q=b').set('Authorization', `Bearer ${ashaToken}`);

    expectValidation(res);
  });

  test('a very long search text is refused with 400', async () => {
    expectValidation(await get(ashaToken, '/api/doctors', { q: 'a'.repeat(101) }));
  });

  // Guards: these passed before the fix and must keep passing.
  test('part of a name finds the doctor, ignoring case, and no search lists every active doctor', async () => {
    const found = await get(ashaToken, '/api/doctors', { q: 'dr. t' });
    const all = await get(ashaToken, '/api/doctors');

    expect(found.body.map((d) => d.name)).toEqual(['Dr. Test']);
    expect(all.body).toHaveLength(1);
  });
});

describe('free slots: days and date', () => {
  test.each(['0', '-1', '1.5', 'abc', '32', '400'])('days=%s is refused with 400', async (days) => {
    expectValidation(await get(ashaToken, slotsPath(), { days }));
  });

  test('a date that does not exist is refused with 400', async () => {
    expectValidation(await get(ashaToken, slotsPath(), { date: '2027-02-30' }));
  });

  // Guards
  test('no days gives one day, and days=7 and days=31 give that many', async () => {
    const one = await get(ashaToken, slotsPath(), { date: inDays(1) });
    const seven = await get(ashaToken, slotsPath(), { date: inDays(1), days: '7' });
    const monthly = await get(ashaToken, slotsPath(), { date: inDays(1), days: '31' });

    expect([one.body.length, seven.body.length, monthly.body.length]).toEqual([1, 7, 31]);
  });
});

describe('ids in a booking request', () => {
  const when = () => ({ date: inDays(2), time: '10:00' });

  test('a missing doctorId is a 400, not a 404', async () => {
    expectValidation(await book(ashaToken, when()));
  });

  test('a doctorId that is not an id is a 400', async () => {
    expectValidation(await book(ashaToken, { ...when(), doctorId: 'not-an-id' }));
  });

  test('a doctorId that is an object is a 400', async () => {
    expectValidation(await book(ashaToken, { ...when(), doctorId: { $gt: '' } }));
  });

  test.each(['not-an-id', { $gt: '' }])('staff booking with patientId %j is a 400', async (patientId) => {
    expectValidation(await book(deskToken, { ...when(), doctorId: people.doctor.id, patientId }));
  });

  // Guards: an unknown but valid id is still a 404, and so is a bad id in the URL path.
  test('an id that looks right but does not exist is a 404', async () => {
    const res = await book(ashaToken, { ...when(), doctorId: '64b64b64b64b64b64b64b64b' });

    expect(res.status).toBe(404);
  });

  test('a bad id in the URL path is still a 404', async () => {
    expect((await get(ashaToken, '/api/appointments/not-an-id')).status).toBe(404);
  });
});

describe('dates that do not exist', () => {
  const staffBook = (date) =>
    book(deskToken, { doctorId: people.doctor.id, patientId: people.asha.id, date, time: '10:00' });

  test('booking 2099-02-30 is refused with 400, not booked on 2 March', async () => {
    expectValidation(await staffBook('2099-02-30'));
  });

  // Guards: a month that does not exist was already a 400, and a real leap day is accepted.
  test('booking 2099-13-01 is refused with 400', async () => {
    expect((await staffBook('2099-13-01')).status).toBe(400);
  });

  test('2096-02-29 (a leap day) can be booked', async () => {
    expect((await staffBook('2096-02-29')).status).toBe(201);
  });
});

describe('a doctor\'s working hours', () => {
  const doctor = (workStart, workEnd) => ({ name: 'Dr. Hours', specialty: 'General', workStart, workEnd, slotMinutes: 30 });

  test('workEnd before workStart is refused', async () => {
    await expect(Doctor.create(doctor('17:00', '09:00'))).rejects.toThrow();
  });

  test('workEnd equal to workStart is refused', async () => {
    await expect(Doctor.create(doctor('09:00', '09:00'))).rejects.toThrow();
  });

  // Guard
  test('ordinary working hours are accepted', async () => {
    await expect(Doctor.create(doctor('09:00', '17:00'))).resolves.toBeTruthy();
  });
});
