import type { Types } from 'mongoose';
import Appointment from '../models/Appointment.ts';
import type { IDoctor } from '../models/Doctor.ts';
import type { IUser } from '../models/User.ts';
import { isWithinBookingWindow } from './appointments.ts';
import type { AvailabilityQuery } from '../../../shared/contracts.ts';
import { toInstant, minutesOf, formatMinutes, addDays, todayInClinic } from './time.ts';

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

// The contract (shared/contracts.ts) has checked the query: `date` is a real date and `days` a whole number from 1 to 31.
async function availability(doctor: DoctorHours, query: AvailabilityQuery, actor: Pick<IUser, 'role'>) {
  const date = query.date ?? todayInClinic();
  const days = query.days === undefined ? 1 : Number(query.days);

  const result = [];
  for (let i = 0; i < days; i += 1) {
    result.push(await dayAvailability(doctor, addDays(date, i), actor));
  }
  return result;
}

export { availability };
