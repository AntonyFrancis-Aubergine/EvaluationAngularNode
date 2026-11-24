const Appointment = require('../models/Appointment');
const Doctor = require('../models/Doctor');
const User = require('../models/User');
const { HttpError } = require('../errors');
const { DATE_RE, TIME_RE, toInstant, clinicParts, minutesOf } = require('./time');

const MAX_UPCOMING_PER_PATIENT = 3;
const PATIENT_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const isStaff = (user) => user.role === 'receptionist' || user.role === 'admin';
const pad = (n) => String(n).padStart(2, '0');

function validateSlot(doctor, startsAt, endsAt) {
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

function readSlotInput({ date, time }) {
  if (typeof date !== 'string' || !DATE_RE.test(date)) {
    throw new HttpError(400, 'VALIDATION', 'date must look like 2026-12-01.');
  }
  if (typeof time !== 'string' || !TIME_RE.test(time)) {
    throw new HttpError(400, 'VALIDATION', 'time must look like 10:30.');
  }
  return toInstant(date, time);
}

function readReason(reason) {
  if (reason === undefined || reason === null) return '';
  if (typeof reason !== 'string' || reason.length > 500) {
    throw new HttpError(400, 'VALIDATION', 'reason must be text of 500 characters or fewer.');
  }
  return reason.trim();
}

async function resolvePatient(actor, patientId) {
  if (actor.role === 'patient') return actor._id;
  if (!patientId) throw new HttpError(400, 'VALIDATION', 'patientId is required when staff book.');
  const patient = await User.findById(patientId);
  if (!patient || patient.role !== 'patient') {
    throw new HttpError(400, 'VALIDATION', 'patientId must belong to a patient.');
  }
  return patient._id;
}

async function createAppointment(actor, body) {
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

async function listAppointments(actor, query) {
  const filter = actor.role === 'patient' ? { patient: actor._id } : {};
  if (typeof query.status === 'string' && Appointment.STATUSES.includes(query.status)) {
    filter.status = query.status;
  }

  const appointments = await Appointment.find(filter).sort({ startsAt: 1 }).lean();
  for (const appointment of appointments) {
    appointment.doctor = await Doctor.findById(appointment.doctor).lean();
    appointment.patient = await User.findById(appointment.patient).lean();
  }
  return appointments;
}

async function getAppointment(actor, id) {
  const appointment = await Appointment.findById(id)
    .populate('doctor')
    .populate('patient', 'name email');
  if (!appointment) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
  return appointment;
}

async function findManageable(actor, id) {
  const appointment = await Appointment.findById(id);
  if (!appointment) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
  if (!isStaff(actor) && !appointment.patient.equals(actor._id)) {
    throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
  }
  return appointment;
}

async function cancelAppointment(actor, id, body) {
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

async function updateReason(actor, id, body) {
  const appointment = await findManageable(actor, id);
  if (appointment.status !== 'booked') {
    throw new HttpError(400, 'NOT_ACTIVE', 'Only booked appointments can be edited.');
  }
  appointment.reason = readReason(body.reason);
  await appointment.save();
  return appointment;
}

module.exports = {
  createAppointment,
  listAppointments,
  getAppointment,
  cancelAppointment,
  updateReason,
  isStaff,
};
