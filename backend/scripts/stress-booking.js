// Stress check for rules 5 and 8: many users book at the same moment through two separate API processes
// that share one database, then the database itself is checked for the two invariants.
//
//   npm run stress                 exits 1 if an invariant is broken
//   npm run stress -- --self-test  skips the servers and writes a double booking and an over-limit patient straight
//                                  into the database, to show the check can fail (exit 0 when it finds both, 1 if not)
//
// It only ever touches its own database, `clinicslot_stress`, and drops it at the end (D-022).
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The app needs a signing secret to load, and the two servers below get one too. Set it before the app is imported.
process.env.JWT_SECRET ||= 'stress-secret';
const { default: mongoose } = await import('mongoose');
const db = await import('../src/db.ts');
const { default: User } = await import('../src/models/User.ts');
const { default: Doctor } = await import('../src/models/Doctor.ts');
const { default: Appointment } = await import('../src/models/Appointment.ts');
const { addDays, todayInClinic } = await import('../src/services/time.ts');
const SERVER = fileURLToPath(new URL('../src/server.ts', import.meta.url));

const DB_NAME = 'clinicslot_stress';
const MONGO_URL = `mongodb://127.0.0.1:27017/${DB_NAME}?replicaSet=rs0&directConnection=true`;
const PORTS = [4101, 4102];
const USERS = 40;
const selfTest = process.argv.includes('--self-test');

await db.connect(MONGO_URL);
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
  for (const port of selfTest ? [] : PORTS) {
    servers.push(
      spawn(process.execPath, [SERVER], {
        env: { ...process.env, PORT: String(port), MONGO_URL, NODE_ENV: 'test' },
        stdio: 'ignore',
      }),
    );
  }
  for (const port of selfTest ? [] : PORTS) {
    let ready = false;
    for (let i = 0; i < 100 && !ready; i += 1) {
      ready = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok, () => false);
      if (!ready) await new Promise((r) => setTimeout(r, 100));
    }
    if (!ready) throw new Error(`the API did not start on port ${port} (is it already in use?)`);
  }

  const json = { 'content-type': 'application/json' };
  const tokens = selfTest ? [] : await Promise.all(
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

  if (selfTest) {
    // Break both rules directly in the database (the unique index would refuse the duplicate, so drop it first).
    await Appointment.collection.dropIndex('one_booked_per_doctor_and_start');
    const make = (patient, doctor, startsAt) => ({
      doctor: doctor._id,
      patient: patient._id,
      createdBy: patient._id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
    });
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const at = (hours) => new Date(tomorrow.getTime() + hours * 60 * 60 * 1000);
    await Appointment.collection.insertMany([
      make(patients[0], doctors[0], at(1)),
      make(patients[1], doctors[0], at(1)),
      ...[2, 3, 4, 5].map((h) => make(patients[2], doctors[1], at(h))),
    ].map((doc) => ({ ...doc, status: 'booked', reason: '' })));
    console.log('Wrote one double-booked slot and one patient with 4 upcoming appointments directly.');
    await checkInvariants('self-test');
  } else {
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
  }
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
// In a normal run nothing may be broken. In the self-test both broken states must be found (2 problems: 1 slot, 1 patient).
const ok = selfTest ? violations === 2 : violations === 0;
console.log(
  ok
    ? selfTest
      ? 'OK: the check found the double booking and the patient over the limit, so it can fail.'
      : 'PASS: no slot was booked twice and no patient went over 3 upcoming appointments.'
    : selfTest
      ? `UNEXPECTED: the self-test expected 2 problems and found ${violations}, so the check may not work.`
      : 'FAIL: an invariant is broken (see above).',
);
process.exit(ok ? 0 : 1);
