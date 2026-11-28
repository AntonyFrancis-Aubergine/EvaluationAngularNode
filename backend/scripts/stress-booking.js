// Stress check for rules 5 and 8: many users book at the same moment through two separate API processes
// that share one database, then the database itself is checked for the two invariants.
//
//   npm run stress                    both guards on; exits 1 if an invariant is broken
//   npm run stress -- --without-index drops the unique index first, to show the check can fail
//                                     (exits 0 when the broken state is detected, 1 if it is not)
//
// It only ever touches its own database, `clinicslot_stress`, and drops it at the end (D-022).
import { spawn } from 'node:child_process';
import mongoose from 'mongoose';
import * as db from '../src/db.ts';
import User from '../src/models/User.ts';
import Doctor from '../src/models/Doctor.ts';
import Appointment from '../src/models/Appointment.ts';
import { addDays, todayInClinic } from '../src/services/time.ts';

const DB_NAME = 'clinicslot_stress';
const URL = `mongodb://127.0.0.1:27017/${DB_NAME}?replicaSet=rs0&directConnection=true`;
const PORTS = [4101, 4102];
const USERS = 40;
const withoutIndex = process.argv.includes('--without-index');

await db.connect(URL);
if (mongoose.connection.name !== DB_NAME) throw new Error(`refusing to run on database "${mongoose.connection.name}"`);

const servers = [];
let violations = 0;
let failure = null;
try {
  await Promise.all([User.deleteMany({}), Doctor.deleteMany({}), Appointment.deleteMany({})]);
  const passwordHash = await User.hashPassword('stress-pw');
  const patients = await User.create(
    Array.from({ length: USERS }, (_, i) => ({ name: `Patient ${i}`, email: `p${i}@stress.dev`, role: 'patient', passwordHash })),
  );
  const doctors = await Doctor.create([
    { name: 'Dr. One', specialty: 'General', workStart: '09:00', workEnd: '17:00', slotMinutes: 30 },
    { name: 'Dr. Two', specialty: 'General', workStart: '10:00', workEnd: '16:00', slotMinutes: 20 },
  ]);

  // Two API processes on the same database, like two instances behind a load balancer.
  for (const port of PORTS) {
    servers.push(
      spawn(process.execPath, ['src/server.ts'], {
        env: { ...process.env, PORT: String(port), MONGO_URL: URL, NODE_ENV: 'test', JWT_SECRET: 'stress-secret' },
        stdio: 'ignore',
      }),
    );
  }
  for (const port of PORTS) {
    let ready = false;
    for (let i = 0; i < 100 && !ready; i += 1) {
      ready = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok, () => false);
      if (!ready) await new Promise((r) => setTimeout(r, 100));
    }
    if (!ready) throw new Error(`the API did not start on port ${port} (is it already in use?)`);
  }

  const json = { 'content-type': 'application/json' };
  const tokens = await Promise.all(
    patients.map(async (p) => {
      const res = await fetch(`http://127.0.0.1:${PORTS[0]}/api/auth/login`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ email: p.email, password: 'stress-pw' }),
      });
      return (await res.json()).token;
    }),
  );

  let next = 0;
  const book = (user, doctor, date, time) =>
    fetch(`http://127.0.0.1:${PORTS[next++ % PORTS.length]}/api/appointments`, {
      method: 'POST',
      headers: { ...json, authorization: `Bearer ${tokens[user]}` },
      body: JSON.stringify({ doctorId: doctor.id, date, time }),
    }).then((r) => r.status);
  const tally = (statuses) => JSON.stringify(statuses.reduce((t, s) => ({ ...t, [s]: (t[s] ?? 0) + 1 }), {}));
  const day = (n) => addDays(todayInClinic(), n);

  async function checkInvariants(label) {
    const doubleBooked = await Appointment.aggregate([
      { $match: { status: 'booked' } },
      { $group: { _id: { doctor: '$doctor', startsAt: '$startsAt' }, n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
    ]);
    const overLimit = await Appointment.aggregate([
      { $match: { status: 'booked', startsAt: { $gt: new Date() } } },
      { $group: { _id: '$patient', n: { $sum: 1 } } },
      { $match: { n: { $gt: 3 } } },
    ]);
    violations += doubleBooked.length + overLimit.length;
    console.log(`   ${label}: slots booked twice = ${doubleBooked.length}, patients over 3 upcoming = ${overLimit.length}`);
  }

  if (withoutIndex) {
    await Appointment.collection.dropIndex('one_booked_per_doctor_and_start');
    console.log('The unique index was dropped; the check below should find a double booking.');
  }

  const sameSlot = await Promise.all(patients.map((_, i) => book(i, doctors[0], day(3), '10:00')));
  console.log(`1. ${USERS} users book the same slot at once -> ${tally(sameSlot)}`);
  await checkInvariants('after 1');

  // Every user fires six requests at once. Some times fall outside Dr. Two's hours on purpose (they must be refused),
  // and every valid slot is wanted by all users, so exactly one user may win each.
  const wanted = [['09:00', 0, 4], ['09:30', 1, 5], ['10:00', 0, 6], ['10:20', 1, 4], ['11:00', 0, 5], ['11:20', 1, 6]];
  const mixed = await Promise.all(
    patients.flatMap((_, i) => wanted.map(([time, doctor, d]) => book(i, doctors[doctor], day(d), time))),
  );
  console.log(`2. ${USERS * wanted.length} mixed requests from ${USERS} users -> ${tally(mixed)}`);
  await checkInvariants('after 2');
} catch (err) {
  failure = err;
} finally {
  servers.forEach((s) => s.kill());
  await mongoose.connection.dropDatabase();
  await db.disconnect();
}

if (failure) {
  console.error(`The stress run could not finish: ${failure.message}`);
  process.exit(1);
}
const ok = withoutIndex ? violations > 0 : violations === 0;
console.log(
  ok
    ? withoutIndex
      ? 'OK: without the index the check found a double booking, so it can fail.'
      : 'PASS: no slot was booked twice and no patient went over 3 upcoming appointments.'
    : withoutIndex
      ? 'UNEXPECTED: without the index the check found nothing, so it may not be able to fail.'
      : 'FAIL: an invariant is broken (see above).',
);
process.exit(ok ? 0 : 1);
