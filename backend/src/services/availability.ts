import type { Types } from 'mongoose';
import Appointment from '../models/Appointment.ts';
import type { IDoctor } from '../models/Doctor.ts';
import type { IUser } from '../models/User.ts';
import { HttpError } from '../errors.ts';
import { DATE_RE, toInstant, minutesOf, formatMinutes, addDays, todayInClinic } from './time.ts';

type DoctorHours = Pick<IDoctor, 'workStart' | 'workEnd' | 'slotMinutes'> & { _id: Types.ObjectId };

interface DaySlot {
  time: string;
  startsAt: string;
  available: boolean;
  bookedBy: string | undefined;
  reason: string | undefined;
}

async function dayAvailability(doctor: DoctorHours, date: string) {
  const opening = minutesOf(doctor.workStart);
  const closing = minutesOf(doctor.workEnd);
  const dayStart = toInstant(date, '00:00');
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  const booked = await Appointment.find({
    doctor: doctor._id,
    status: 'booked',
    startsAt: { $gte: dayStart, $lt: dayEnd },
  }).populate<{ patient: Pick<IUser, 'name'> }>('patient', 'name');

  const now = new Date();
  const slots: DaySlot[] = [];
  for (let m = opening; m + doctor.slotMinutes <= closing; m += doctor.slotMinutes) {
    const time = formatMinutes(m);
    const startsAt = toInstant(date, time);
    const taken = booked.find((a) => a.startsAt.getTime() === startsAt.getTime());
    slots.push({
      time,
      startsAt: startsAt.toISOString(),
      available: !taken && startsAt > now,
      // FIXME(rule 7): bookedBy and reason are sent to every logged-in user
      bookedBy: taken ? taken.patient.name : undefined,
      reason: taken ? taken.reason : undefined,
    });
  }
  return { date, slots };
}

// Query values arrive as text (or an array of text) and are checked below, so they are typed unknown.
async function availability(doctor: DoctorHours, query: { date?: unknown; days?: unknown }) {
  const date = (query.date || todayInClinic()) as string;
  if (!DATE_RE.test(date)) throw new HttpError(400, 'VALIDATION', 'date must look like 2026-12-01.');
  const days = Number(query.days) || 1;

  const result = [];
  for (let i = 0; i < days; i += 1) {
    result.push(await dayAvailability(doctor, addDays(date, i)));
  }
  return result;
}

export { availability };
