import mongoose from 'mongoose';
import type { Types } from 'mongoose';
import Appointment from '../models/Appointment.ts';
import type { AppointmentStatus, IAppointment } from '../models/Appointment.ts';
import Doctor from '../models/Doctor.ts';
import type { IDoctor } from '../models/Doctor.ts';
import User from '../models/User.ts';
import type { IUser, Role } from '../models/User.ts';
import { HttpError, isDuplicateKeyError } from '../errors.ts';
import { DATE_RE, TIME_RE, toInstant, isRealDate, clinicParts, minutesOf, addDays, todayInClinic } from './time.ts';

const MAX_UPCOMING_PER_PATIENT = 3;
const PATIENT_WINDOW_DAYS = 30;

// Who is making the request: any user document has these two fields.
interface Actor {
  _id: Types.ObjectId;
  role: Role;
}

// Request bodies come from the client, so every field is typed unknown and checked below.
interface AppointmentBody {
  doctorId?: unknown;
  patientId?: unknown;
  date?: unknown;
  time?: unknown;
  reason?: unknown;
}

type DoctorHours = Pick<IDoctor, 'name' | 'workStart' | 'workEnd' | 'slotMinutes'>;

const isStaff = (user: Pick<IUser, 'role'>) => user.role === 'receptionist' || user.role === 'admin';

// Patients can book up to 30 days ahead, counted in clinic calendar days: today + 30 is the last bookable date, at any
// time of day (A-004). Staff have no limit. Booking and the free-slots list both ask this, and so will Part B.
function isWithinBookingWindow(actor: Pick<Actor, 'role'>, startsAt: Date) {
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

const OBJECT_ID_RE = /^[0-9a-f]{24}$/i;

// An id in a request body must be an id; a missing or malformed one is the client's mistake (400), not a 404.
function readId(value: unknown, field: string) {
  if (value === undefined || value === null || value === '') throw new HttpError(400, 'VALIDATION', `${field} is required.`);
  if (typeof value !== 'string' || !OBJECT_ID_RE.test(value)) throw new HttpError(400, 'VALIDATION', `${field} must be an id.`);
  return value;
}

function readSlotInput({ date, time }: AppointmentBody) {
  if (typeof date !== 'string' || !DATE_RE.test(date) || !isRealDate(date)) {
    throw new HttpError(400, 'VALIDATION', 'date must be a real date that looks like 2026-12-01.');
  }
  if (typeof time !== 'string' || !TIME_RE.test(time)) {
    throw new HttpError(400, 'VALIDATION', 'time must look like 10:30.');
  }
  return toInstant(date, time);
}

function readReason(reason: unknown) {
  if (reason === undefined || reason === null) return '';
  if (typeof reason !== 'string' || reason.length > 500) {
    throw new HttpError(400, 'VALIDATION', 'reason must be text of 500 characters or fewer.');
  }
  return reason.trim();
}

async function resolvePatient(actor: Actor, patientId: unknown) {
  if (actor.role === 'patient') return actor._id;
  if (!patientId) throw new HttpError(400, 'VALIDATION', 'patientId is required when staff book.');
  const patient = await User.findById(readId(patientId, 'patientId'));
  if (!patient || patient.role !== 'patient') {
    throw new HttpError(400, 'VALIDATION', 'patientId must belong to a patient.');
  }
  return patient._id;
}

async function createAppointment(actor: Actor, body: AppointmentBody) {
  const doctor = await Doctor.findById(readId(body.doctorId, 'doctorId'));
  if (!doctor || !doctor.active) throw new HttpError(404, 'NOT_FOUND', 'Doctor not found.');

  const patientId = await resolvePatient(actor, body.patientId);
  const reason = readReason(body.reason);
  const startsAt = readSlotInput(body);
  const endsAt = new Date(startsAt.getTime() + doctor.slotMinutes * 60 * 1000);
  validateSlot(doctor, startsAt, endsAt);

  if (!isWithinBookingWindow(actor, startsAt)) {
    throw new HttpError(
      400,
      'TOO_FAR_AHEAD',
      `Patients can book up to ${PATIENT_WINDOW_DAYS} days ahead.`,
    );
  }

  return bookSlot({ doctorId: doctor._id, patientId, createdBy: actor._id, startsAt, endsAt, reason });
}

interface Booking {
  doctorId: Types.ObjectId;
  patientId: Types.ObjectId;
  createdBy: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  reason: string;
}

// The one guarded write every booking goes through, so rules 5 and 8 hold for simultaneous requests (D-022).
// - Writing the patient's own record first makes two bookings for the same patient conflict, so one is retried
//   and its count below sees the other's appointment. Without it both would count 2 and both would insert.
// - The unique index on (doctor, start) turns a second booking of the same slot into a duplicate-key error.
async function bookSlot(booking: Booking) {
  try {
    return await mongoose.connection.transaction(async (session) => {
      await User.updateOne({ _id: booking.patientId }, { $currentDate: { updatedAt: true } }, { session });

      // Writing the doctor's record too queues up every booking for this doctor, so the overlap check below is reliable
      // for any start times, not only the same one. The unique index stays as the backstop (gap closed in D-022).
      await Doctor.updateOne({ _id: booking.doctorId }, { $currentDate: { updatedAt: true } }, { session });

      // Upcoming means booked and not started yet: cancelled and past appointments do not count (rule 5).
      const held = await Appointment.countDocuments({
        patient: booking.patientId,
        status: 'booked',
        startsAt: { $gt: new Date() },
      }).session(session);
      if (held >= MAX_UPCOMING_PER_PATIENT) {
        throw new HttpError(
          400,
          'LIMIT_REACHED',
          `A patient can hold at most ${MAX_UPCOMING_PER_PATIENT} upcoming appointments.`,
        );
      }

      // Strict overlap: an appointment that ends when another starts does not clash (rule 4)
      const clash = await Appointment.exists({
        doctor: booking.doctorId,
        status: 'booked',
        startsAt: { $lt: booking.endsAt },
        endsAt: { $gt: booking.startsAt },
      }).session(session);
      if (clash) throw new HttpError(409, 'SLOT_TAKEN', 'That slot has just been taken.');

      const [created] = await Appointment.create(
        [
          {
            doctor: booking.doctorId,
            patient: booking.patientId,
            createdBy: booking.createdBy,
            startsAt: booking.startsAt,
            endsAt: booking.endsAt,
            reason: booking.reason,
          },
        ],
        { session },
      );
      return created;
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) throw new HttpError(409, 'SLOT_TAKEN', 'That slot has just been taken.');
    throw err;
  }
}

async function listAppointments(actor: Actor, query: { status?: unknown }) {
  const filter: { patient?: Types.ObjectId; status?: AppointmentStatus } =
    actor.role === 'patient' ? { patient: actor._id } : {};
  if (typeof query.status === 'string' && (Appointment.STATUSES as readonly string[]).includes(query.status)) {
    filter.status = query.status as AppointmentStatus;
  }

  // The doctor and the patient come back in one lookup each, and the patient is limited to name and email.
  return Appointment.find(filter)
    .sort({ startsAt: 1 })
    .populate('doctor')
    .populate('patient', 'name email')
    .lean();
}

async function getAppointment(actor: Actor, id: string) {
  // Same rule as cancelling and editing: a patient gets their own appointment, staff get any, anyone else gets a 404.
  const appointment = await findManageable(actor, id);
  return appointment.populate([{ path: 'doctor' }, { path: 'patient', select: 'name email' }]);
}

async function findManageable(actor: Actor, id: string) {
  const appointment = await Appointment.findById(id);
  if (!appointment) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
  if (!isStaff(actor) && !appointment.patient.equals(actor._id)) {
    throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
  }
  return appointment;
}

// Changes an appointment that is still upcoming (booked and not started yet) in one conditional write, so two requests at the
// same moment cannot both succeed. When nothing matched, a second read says why (A-007).
async function changeUpcoming(actor: Actor, id: string, changes: Partial<IAppointment>, done: 'cancelled' | 'edited') {
  await findManageable(actor, id); // a 404 for anyone who may not manage it
  const updated = await Appointment.findOneAndUpdate(
    { _id: id, status: 'booked', startsAt: { $gt: new Date() } },
    { $set: changes },
    { new: true },
  );
  if (updated) return updated;

  const current = await findManageable(actor, id);
  if (current.status !== 'booked') throw new HttpError(400, 'NOT_ACTIVE', `Only booked appointments can be ${done}.`);
  throw new HttpError(400, 'ALREADY_STARTED', 'That appointment has already started.');
}

async function cancelAppointment(actor: Actor, id: string, body: AppointmentBody) {
  const cancelReason = readReason(body.reason);
  return changeUpcoming(
    actor,
    id,
    { status: 'cancelled', cancelReason, cancelledBy: actor._id, cancelledAt: new Date() },
    'cancelled',
  );
}

async function updateReason(actor: Actor, id: string, body: AppointmentBody) {
  return changeUpcoming(actor, id, { reason: readReason(body.reason) }, 'edited');
}

export {
  createAppointment,
  bookSlot,
  isWithinBookingWindow,
  listAppointments,
  getAppointment,
  cancelAppointment,
  updateReason,
  isStaff,
};
