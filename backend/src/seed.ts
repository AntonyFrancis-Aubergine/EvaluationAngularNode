import * as db from './db.ts';
import User from './models/User.ts';
import Doctor from './models/Doctor.ts';
import Appointment from './models/Appointment.ts';
import Notification from './models/Notification.ts';
import Waitlist from './models/Waitlist.ts';

const PASSWORD = 'password123';

async function seed() {
  const connection = await db.connect();
  // Say which database is about to be emptied (its name and host, never a password), so a wrong MONGO_URL is seen at once
  console.log(`Seeding the database "${connection.name}" on ${connection.host}: its users, doctors, appointments, notifications and waitlist entries are deleted first.`);
  await Promise.all([
    User.deleteMany({}),
    Doctor.deleteMany({}),
    Appointment.deleteMany({}),
    Notification.deleteMany({}),
    Waitlist.deleteMany({}),
  ]);

  const passwordHash = await User.hashPassword(PASSWORD);
  await User.create([
    { name: 'Clinic Admin', email: 'admin@clinic.test', role: 'admin', passwordHash },
    { name: 'Riya Desk', email: 'reception@clinic.test', role: 'receptionist', passwordHash },
    { name: 'Asha Mehta', email: 'asha@clinic.test', role: 'patient', passwordHash },
    { name: 'Rohan Shah', email: 'rohan@clinic.test', role: 'patient', passwordHash },
    {
      name: 'Meera Iyer',
      email: 'meera@clinic.test',
      role: 'patient',
      passwordHash,
      timezone: 'Europe/London',
    },
  ]);

  await Doctor.create([
    { name: 'Dr. Kavita Rao', specialty: 'General medicine', workStart: '09:00', workEnd: '17:00', slotMinutes: 30 },
    { name: 'Dr. Imran Khan', specialty: 'Dermatology', workStart: '10:00', workEnd: '16:00', slotMinutes: 20 },
    { name: 'Dr. Neha Joshi', specialty: 'Paediatrics', workStart: '09:00', workEnd: '13:00', slotMinutes: 15 },
    { name: 'Dr. Arjun Patel', specialty: 'Orthopaedics', workStart: '14:00', workEnd: '19:00', slotMinutes: 30 },
  ]);

  console.log(`Seeded. Every account uses the password "${PASSWORD}".`);
  await db.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
