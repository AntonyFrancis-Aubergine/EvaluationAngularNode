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

// Business rule 4: an appointment ending at 11:00 and another starting at 11:00 with the same doctor do not conflict.
// (Rule 8, two people booking at the same moment, is a separate test file.)
describe('back-to-back appointments (rule 4)', () => {
  test('a booking that ends right when another starts is allowed', async () => {
    const date = inDays(2);
    await book(ashaToken, { doctorId: people.doctor.id, date, time: '10:30' });

    const res = await book(rohanToken, { doctorId: people.doctor.id, date, time: '10:00' });

    expect(res.status).toBe(201);
  });

  test('three consecutive slots with the same doctor can all be booked', async () => {
    const date = inDays(2);

    const first = await book(ashaToken, { doctorId: people.doctor.id, date, time: '10:00' });
    const second = await book(rohanToken, { doctorId: people.doctor.id, date, time: '10:30' });
    const third = await book(ashaToken, { doctorId: people.doctor.id, date, time: '11:00' });

    expect([first.status, second.status, third.status]).toEqual([201, 201, 201]);
  });

  // Guards: these passed before the fix and must keep passing.
  test('the same slot cannot be booked twice with the same doctor', async () => {
    const date = inDays(2);
    await book(ashaToken, { doctorId: people.doctor.id, date, time: '10:00' });

    const res = await book(rohanToken, { doctorId: people.doctor.id, date, time: '10:00' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SLOT_TAKEN');
  });

  test('two different doctors can be booked at the same time', async () => {
    const other = await Doctor.create({
      name: 'Dr. Other',
      specialty: 'Dermatology',
      workStart: '09:00',
      workEnd: '17:00',
      slotMinutes: 30,
    });
    const date = inDays(2);
    await book(ashaToken, { doctorId: people.doctor.id, date, time: '10:00' });

    const res = await book(rohanToken, { doctorId: other.id, date, time: '10:00' });

    expect(res.status).toBe(201);
  });

  test('a cancelled slot can be booked again', async () => {
    const date = inDays(2);
    const first = await book(ashaToken, { doctorId: people.doctor.id, date, time: '10:00' });
    await request(app)
      .post(`/api/appointments/${first.body._id}/cancel`)
      .set('Authorization', `Bearer ${ashaToken}`)
      .send({});

    const res = await book(rohanToken, { doctorId: people.doctor.id, date, time: '10:00' });

    expect(res.status).toBe(201);
  });
});
