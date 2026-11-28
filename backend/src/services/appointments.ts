import type { Types } from 'mongoose';
import Appointment from '../models/Appointment.ts';
import type { AppointmentStatus, IAppointment } from '../models/Appointment.ts';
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

type LeanDoc<T> = T & { _id: Types.ObjectId };

// listAppointments swaps the doctor and patient ids for their documents, so it is typed as it ends up.
type ListedAppointment = Omit<LeanDoc<IAppointment>, 'doctor' | 'patient'> & {
  doctor: LeanDoc<IDoctor> | null;
  patient: LeanDoc<IUser> | null;
};

const isStaff = (user: Pick<IUser, 'role'>) => user.role === 'receptionist' || user.role === 'admin';
const pad = (n: number) => String(n).padStart(2, '0');

function validateSlot(doctor: DoctorHours, startsAt: Date, endsAt: Date) {
  if (Number.isNaN(startsAt.getTime())) {
    throw new HttpError(400, 'INVALID_TIME', 'Pick a valid date and time.');
  }
  if (startsAt <= new Date()) {
    throw new HttpError(400, 'IN_PAST', 'That time has already passed.');
  }

  const start = clinicParts(startsAt);
  const end = clinicParts(endsAt);
  const clock = `${start.hour}:${pad(start.minute)}`;
  const endClock = `${end.hour}:${pad(end.minute)}`;
  if (start.date !== end.date || clock < doctor.workStart || endClock > doctor.workEnd) {
    throw new HttpError(
      400,
      'OUTSIDE_HOURS',
      `${doctor.name} sees patients between ${doctor.workStart} and ${doctor.workEnd}.`,
    );
  }

  const sinceOpening = start.hour * 60 + start.minute - minutesOf(doctor.workStart);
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

  const held = await Appointment.countDocuments({ patient: patientId });
  if (held >= MAX_UPCOMING_PER_PATIENT) {
    throw new HttpError(
      400,
      'LIMIT_REACHED',
      `A patient can hold at most ${MAX_UPCOMING_PER_PATIENT} upcoming appointments.`,
    );
  }

  const clash = await Appointment.findOne({
    doctor: doctor._id,
    status: 'booked',
    startsAt: { $lte: endsAt },
    endsAt: { $gte: startsAt },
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

  const appointments = (await Appointment.find(filter)
    .sort({ startsAt: 1 })
    .lean()) as unknown as ListedAppointment[];
  // FIXME(rule 7): swaps the ids for whole user documents (passwordHash leaks to every reader) and runs two queries per appointment
  for (const appointment of appointments) {
    appointment.doctor = await Doctor.findById(appointment.doctor).lean();
    appointment.patient = await User.findById(appointment.patient).lean();
  }
  return appointments;
}

// FIXME(rule 7): no ownership check, so any logged-in user can open any appointment, reason included
async function getAppointment(actor: Actor, id: string) {
  const appointment = await Appointment.findById(id)
    .populate('doctor')
    .populate('patient', 'name email');
  if (!appointment) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
  return appointment;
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
