import type { Types } from 'mongoose';
import Appointment from '../models/Appointment.ts';
import type { AppointmentStatus } from '../models/Appointment.ts';
import Doctor from '../models/Doctor.ts';
import type { IDoctor } from '../models/Doctor.ts';
import User from '../models/User.ts';
import type { IUser, Role } from '../models/User.ts';
import { HttpError } from '../errors.ts';
import { DATE_RE, TIME_RE, toInstant, clinicParts, minutesOf } from './time.ts';

const MAX_UPCOMING_PER_PATIENT = 3;
const PATIENT_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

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

function readSlotInput({ date, time }: AppointmentBody) {
  if (typeof date !== 'string' || !DATE_RE.test(date)) {
    throw new HttpError(400, 'VALIDATION', 'date must look like 2026-12-01.');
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
  const patient = await User.findById(patientId);
  if (!patient || patient.role !== 'patient') {
    throw new HttpError(400, 'VALIDATION', 'patientId must belong to a patient.');
  }
  return patient._id;
}

async function createAppointment(actor: Actor, body: AppointmentBody) {
  const doctor = await Doctor.findById(body.doctorId);
  if (!doctor || !doctor.active) throw new HttpError(404, 'NOT_FOUND', 'Doctor not found.');

  const patientId = await resolvePatient(actor, body.patientId);
  const reason = readReason(body.reason);
  const startsAt = readSlotInput(body);
  const endsAt = new Date(startsAt.getTime() + doctor.slotMinutes * 60 * 1000);
  validateSlot(doctor, startsAt, endsAt);

  if (actor.role === 'patient' && startsAt.getTime() - Date.now() > PATIENT_WINDOW_DAYS * DAY_MS) {
    throw new HttpError(
      400,
      'TOO_FAR_AHEAD',
      `Patients can book up to ${PATIENT_WINDOW_DAYS} days ahead.`,
    );
  }

  // FIXME(rule 5): counts every appointment the patient ever had (cancelled and past too), and the count and the insert below are separate steps, so simultaneous bookings can exceed the limit
  const held = await Appointment.countDocuments({ patient: patientId });
  if (held >= MAX_UPCOMING_PER_PATIENT) {
    throw new HttpError(
      400,
      'LIMIT_REACHED',
      `A patient can hold at most ${MAX_UPCOMING_PER_PATIENT} upcoming appointments.`,
    );
  }

  // FIXME(rule 8): read, check, then write as separate steps: two simultaneous bookings can both pass this check and both insert
  // Strict overlap: an appointment that ends when another starts does not clash (rule 4)
  const clash = await Appointment.findOne({
    doctor: doctor._id,
    status: 'booked',
    startsAt: { $lt: endsAt },
    endsAt: { $gt: startsAt },
  });
  if (clash) throw new HttpError(409, 'SLOT_TAKEN', 'That slot has just been taken.');

  return Appointment.create({
    doctor: doctor._id,
    patient: patientId,
    createdBy: actor._id,
    startsAt,
    endsAt,
    reason,
  });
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

async function cancelAppointment(actor: Actor, id: string, body: AppointmentBody) {
  const appointment = await findManageable(actor, id);
  if (appointment.status !== 'booked') {
    throw new HttpError(400, 'NOT_ACTIVE', 'Only booked appointments can be cancelled.');
  }
  appointment.status = 'cancelled';
  appointment.cancelReason = readReason(body.reason);
  appointment.cancelledBy = actor._id;
  appointment.cancelledAt = new Date();
  await appointment.save();
  return appointment;
}

async function updateReason(actor: Actor, id: string, body: AppointmentBody) {
  const appointment = await findManageable(actor, id);
  if (appointment.status !== 'booked') {
    throw new HttpError(400, 'NOT_ACTIVE', 'Only booked appointments can be edited.');
  }
  appointment.reason = readReason(body.reason);
  await appointment.save();
  return appointment;
}

export {
  createAppointment,
  listAppointments,
  getAppointment,
  cancelAppointment,
  updateReason,
  isStaff,
};
