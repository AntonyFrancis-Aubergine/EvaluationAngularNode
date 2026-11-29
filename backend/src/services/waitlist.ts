import type { Types } from 'mongoose';
import Doctor from '../models/Doctor.ts';
import Waitlist from '../models/Waitlist.ts';
import type { Role } from '../models/User.ts';
import { HttpError, isDuplicateKeyError } from '../errors.ts';
import type { WaitlistBody } from 'clinicslot-shared';
import { PATIENT_WINDOW_DAYS } from 'clinicslot-shared';
import { isWithinBookingWindow } from './appointments.ts';
import type { IDoctor } from '../models/Doctor.ts';
import { formatMinutes, minutesOf, toInstant, todayInClinic } from './time.ts';

interface Actor {
  _id: Types.ObjectId;
  role: Role;
}

// True when today's last slot of this doctor has already started (the same grid as the free times: the last slot is the last
// one that still ends by the doctor's closing time). A doctor whose hours fit no slot has none to wait for either.
function lastSlotHasStarted(doctor: Pick<IDoctor, 'workStart' | 'workEnd' | 'slotMinutes'>): boolean {
  const opening = minutesOf(doctor.workStart);
  const slots = Math.floor((minutesOf(doctor.workEnd) - opening) / doctor.slotMinutes);
  if (slots < 1) return true;
  const lastStart = formatMinutes(opening + (slots - 1) * doctor.slotMinutes);
  return toInstant(todayInClinic(), lastStart) <= new Date();
}

// What the API returns for an entry: the doctor as id, name and specialty, never the patient.
const PUBLIC_FIELDS = 'doctor date createdAt';
const DOCTOR_FIELDS = 'name specialty';

// Joins the waitlist for a doctor and a clinic day. Only patients get here (the route says so). The unique index makes the
// same doctor and day twice an error even for two requests at the same moment.
export async function joinWaitlist(actor: Actor, body: WaitlistBody) {
  const doctor = await Doctor.findById(body.doctorId);
  if (!doctor || !doctor.active) throw new HttpError(404, 'NOT_FOUND', 'Doctor not found.');
  if (body.date < todayInClinic()) throw new HttpError(400, 'IN_PAST', 'That day has already passed.');
  // Today is joinable only while the doctor still has a slot left to start: a slot that has started can never be freed,
  // so an entry for a day that is over could never be promoted.
  if (body.date === todayInClinic() && lastSlotHasStarted(doctor)) {
    throw new HttpError(400, 'IN_PAST', 'That day is over for this doctor.');
  }
  // The same test the booking window uses (rule 6), asked about the start of that clinic day
  if (!isWithinBookingWindow(actor, toInstant(body.date, '00:00'))) {
    throw new HttpError(400, 'TOO_FAR_AHEAD', `Patients can book up to ${PATIENT_WINDOW_DAYS} days ahead.`);
  }
  try {
    const entry = await Waitlist.create({ patient: actor._id, doctor: doctor._id, date: body.date });
    return await Waitlist.findById(entry._id).select(PUBLIC_FIELDS).populate('doctor', DOCTOR_FIELDS).lean();
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new HttpError(409, 'ALREADY_ON_WAITLIST', 'You are already on the waitlist for this day.');
    }
    throw err;
  }
}

// The caller's own entries, earliest day first, then the order they were made. A day that has passed can never be
// promoted, so it is left out (the entry stays in the database).
export async function listWaitlist(actor: Actor) {
  return Waitlist.find({ patient: actor._id, date: { $gte: todayInClinic() } })
    .sort({ date: 1, createdAt: 1, _id: 1 })
    .select(PUBLIC_FIELDS)
    .populate('doctor', DOCTOR_FIELDS)
    .lean();
}

// One delete scoped to the caller: someone else's id matches nothing and is a 404.
export async function leaveWaitlist(actor: Actor, id: string) {
  const removed = await Waitlist.findOneAndDelete({ _id: id, patient: actor._id });
  if (!removed) throw new HttpError(404, 'NOT_FOUND', 'Waitlist entry not found.');
}
