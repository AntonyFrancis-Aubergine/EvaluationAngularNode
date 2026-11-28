import type { Types } from 'mongoose';
import Appointment from '../models/Appointment.ts';
import type { IDoctor } from '../models/Doctor.ts';
import type { IUser } from '../models/User.ts';
import { HttpError } from '../errors.ts';
import { isWithinBookingWindow } from './appointments.ts';
import { DATE_RE, toInstant, isRealDate, minutesOf, formatMinutes, addDays, todayInClinic } from './time.ts';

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
    startsAt: { $lt: dayEnd },
    endsAt: { $gt: dayStart },
  });

  const now = new Date();
  const slots: DaySlot[] = [];
  for (let m = opening; m + doctor.slotMinutes <= closing; m += doctor.slotMinutes) {
    const time = formatMinutes(m);
    const startsAt = toInstant(date, time);
    // Taken when any booked appointment overlaps the slot, the same test as booking (rules 4 and 8)
    const slotEnd = new Date(startsAt.getTime() + doctor.slotMinutes * 60 * 1000);
    const taken = booked.some((a) => a.startsAt < slotEnd && a.endsAt > startsAt);
    slots.push({
      time,
      startsAt: startsAt.toISOString(),
      // A slot is available to this caller: free, not in the past, and inside their booking window (rule 6)
      available: !taken && startsAt > now && isWithinBookingWindow(actor, startsAt),
    });
  }
  return { date, slots };
}

const MAX_DAYS = 31;

// One day when it is left out; otherwise a whole number from 1 to 31, so one request cannot ask for unlimited work.
function readDays(value: unknown) {
  if (value === undefined) return 1;
  const days = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : 0;
  if (days < 1 || days > MAX_DAYS) {
    throw new HttpError(400, 'VALIDATION', `days must be a whole number from 1 to ${MAX_DAYS}.`);
  }
  return days;
}

// Query values arrive as text (or an array of text) and are checked below, so they are typed unknown.
async function availability(doctor: DoctorHours, query: { date?: unknown; days?: unknown }, actor: Pick<IUser, 'role'>) {
  const date = query.date === undefined || query.date === '' ? todayInClinic() : query.date;
  if (typeof date !== 'string' || !DATE_RE.test(date) || !isRealDate(date)) {
    throw new HttpError(400, 'VALIDATION', 'date must be a real date that looks like 2026-12-01.');
  }
  const days = readDays(query.days);

  const result = [];
  for (let i = 0; i < days; i += 1) {
    result.push(await dayAvailability(doctor, addDays(date, i), actor));
  }
  return result;
}

export { availability };
