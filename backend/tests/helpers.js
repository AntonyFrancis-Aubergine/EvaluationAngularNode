import request from 'supertest';
import mongoose from 'mongoose';
import * as db from '../src/db.js';
import { createApp } from '../src/app.js';
import User from '../src/models/User.js';
import Doctor from '../src/models/Doctor.js';
import Appointment from '../src/models/Appointment.js';
import { addDays, todayInClinic } from '../src/services/time.js';

const TEST_URL =
  process.env.MONGO_URL_TEST ||
  'mongodb://127.0.0.1:27017/clinicslot_test?replicaSet=rs0&directConnection=true';

const app = createApp();
const PASSWORD = 'password123';

async function setup() {
  await db.connect(TEST_URL);
}

async function teardown() {
  await mongoose.connection.dropDatabase();
  await db.disconnect();
}

async function reset() {
  await Promise.all([
    User.deleteMany({}),
    Doctor.deleteMany({}),
    Appointment.deleteMany({}),
    mongoose.connection.collection('notifications').deleteMany({}), // by name: the collection may not exist yet
    mongoose.connection.collection('waitlists').deleteMany({}),
  ]);
  const passwordHash = await User.hashPassword(PASSWORD);
  const [admin, receptionist, asha, rohan] = await User.create([
    { name: 'Admin', email: 'admin@test.dev', role: 'admin', passwordHash },
    { name: 'Desk', email: 'desk@test.dev', role: 'receptionist', passwordHash },
    { name: 'Asha', email: 'asha@test.dev', role: 'patient', passwordHash },
    { name: 'Rohan', email: 'rohan@test.dev', role: 'patient', passwordHash },
  ]);
  const doctor = await Doctor.create({
    name: 'Dr. Test',
    specialty: 'General medicine',
    workStart: '09:00',
    workEnd: '17:00',
    slotMinutes: 30,
  });
  return { admin, receptionist, asha, rohan, doctor };
}

async function tokenFor(user) {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: user.email, password: PASSWORD });
  return res.body.token;
}

const inDays = (n) => addDays(todayInClinic(), n);

export { app, request, setup, teardown, reset, tokenFor, inDays, PASSWORD };
