import type { Types } from 'mongoose';
import Appointment from '../models/Appointment.ts';
import type { IDoctor } from '../models/Doctor.ts';
import type { IUser } from '../models/User.ts';
import { HttpError } from '../errors.ts';
import { isWithinBookingWindow } from './appointments.ts';
import { DATE_RE, toInstant, minutesOf, formatMinutes, addDays, todayInClinic } from './time.ts';

type DoctorHours = Pick<IDoctor, 'workStart' | 'workEnd' | 'slotMinutes'> & { _id: Types.ObjectId };

interface DaySlot {
  time: string;
  startsAt: string;
  available: boolean;
}

async function dayAvailability(doctor: DoctorHours, date: string, actor: Pick<IUser, 'role'>) {
  const opening = minutesOf(doctor.workStart);
  const closing = minutesOf(doctor.workEnd);
  const dayStart = toInstant(date, '00:00');
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  const booked = await Appointment.find({
    doctor: doctor._id,
    status: 'booked',
    startsAt: { $gte: dayStart, $lt: dayEnd },
  });

  const now = new Date();
  const slots: DaySlot[] = [];
  for (let m = opening; m + doctor.slotMinutes <= closing; m += doctor.slotMinutes) {
    const time = formatMinutes(m);
    const startsAt = toInstant(date, time);
    const taken = booked.find((a) => a.startsAt.getTime() === startsAt.getTime());
    slots.push({
      time,
      startsAt: startsAt.toISOString(),
      // A slot is available to this caller: free, not in the past, and inside their booking window (rule 6)
      available: !taken && startsAt > now && isWithinBookingWindow(actor, startsAt),
    });
  }
  return { date, slots };
}

// Query values arrive as text (or an array of text) and are checked below, so they are typed unknown.
async function availability(doctor: DoctorHours, query: { date?: unknown; days?: unknown }, actor: Pick<IUser, 'role'>) {
  const date = (query.date || todayInClinic()) as string;
  // FIXME(input checks): only the shape is checked, so 2027-02-30 is accepted and means 2 March
  if (!DATE_RE.test(date)) throw new HttpError(400, 'VALIDATION', 'date must look like 2026-12-01.');
  // FIXME(input checks): days is not checked: 0, 1.5 and text are accepted, and days=400 runs 400 queries in a row
  const days = Number(query.days) || 1;

  const result = [];
  for (let i = 0; i < days; i += 1) {
    result.push(await dayAvailability(doctor, addDays(date, i), actor));
  }
  return result;
}

export { availability };
