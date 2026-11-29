// The rules a booking must satisfy, with no database in them: the booking window (rule 6), the doctor's hours and slot grid
// (rule 2) and why an appointment can no longer be changed. Booking, rescheduling, the waitlist and the free-times list all
// ask these, so they cannot disagree.
import { PATIENT_WINDOW_DAYS } from 'clinicslot-shared';
import type { IAppointment } from '../models/Appointment.ts';
import type { IDoctor } from '../models/Doctor.ts';
import { HttpError } from '../errors.ts';
import type { Actor } from './actor.ts';
import { toInstant, clinicParts, minutesOf, addDays, todayInClinic } from './time.ts';

export const MAX_UPCOMING_PER_PATIENT = 3;

type DoctorHours = Pick<IDoctor, 'name' | 'workStart' | 'workEnd' | 'slotMinutes'>;

// Patients can book up to 30 days ahead, counted in clinic calendar days: today + 30 is the last bookable date, at any
// time of day (A-004). Staff have no limit.
export function isWithinBookingWindow(actor: Pick<Actor, 'role'>, startsAt: Date) {
  if (actor.role !== 'patient') return true;
  return clinicParts(startsAt).date <= addDays(todayInClinic(), PATIENT_WINDOW_DAYS);
}

function validateSlot(doctor: DoctorHours, startsAt: Date, endsAt: Date) {
  if (Number.isNaN(startsAt.getTime())) {
    throw new HttpError(400, 'INVALID_TIME', 'Pick a valid date and time.');
  }
  if (startsAt <= new Date()) {
    throw new HttpError(400, 'IN_PAST', 'That time has already passed.');
  }

  const start = clinicParts(startsAt);
  const end = clinicParts(endsAt);
  const startMinutes = start.hour * 60 + start.minute;
  const endMinutes = end.hour * 60 + end.minute;
  if (start.date !== end.date || startMinutes < minutesOf(doctor.workStart) || endMinutes > minutesOf(doctor.workEnd)) {
    throw new HttpError(
      400,
      'OUTSIDE_HOURS',
      `${doctor.name} sees patients between ${doctor.workStart} and ${doctor.workEnd}.`,
    );
  }

  const sinceOpening = startMinutes - minutesOf(doctor.workStart);
  if (sinceOpening % doctor.slotMinutes !== 0) {
    throw new HttpError(400, 'OFF_GRID', `Appointments start every ${doctor.slotMinutes} minutes.`);
  }
}

// The clinic-local date and time the caller sent, as the slot it asks for. Throws when that slot breaks a rule: a bad or past
// time, outside the doctor's hours or off the grid, or (for a patient) beyond the booking window. Used by booking and rescheduling.
export function checkSlot(actor: Pick<Actor, 'role'>, doctor: DoctorHours, date: string, time: string) {
  const startsAt = toInstant(date, time);
  const endsAt = new Date(startsAt.getTime() + doctor.slotMinutes * 60 * 1000);
  validateSlot(doctor, startsAt, endsAt);
  if (!isWithinBookingWindow(actor, startsAt)) {
    throw new HttpError(400, 'TOO_FAR_AHEAD', `Patients can book up to ${PATIENT_WINDOW_DAYS} days ahead.`);
  }
  return { startsAt, endsAt };
}

// Why an appointment cannot be changed: it is no longer booked, or it has started (A-007).
export function notUpcoming(appointment: Pick<IAppointment, 'status'>, done: 'cancelled' | 'edited' | 'rescheduled') {
  if (appointment.status !== 'booked') return new HttpError(400, 'NOT_ACTIVE', `Only booked appointments can be ${done}.`);
  return new HttpError(400, 'ALREADY_STARTED', 'That appointment has already started.');
}
