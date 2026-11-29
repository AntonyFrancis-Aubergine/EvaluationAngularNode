import mongoose from 'mongoose';
import type { ClientSession, HydratedDocument, Types } from 'mongoose';
import Appointment from '../models/Appointment.ts';
import type { AppointmentStatus, IAppointment } from '../models/Appointment.ts';
import Doctor from '../models/Doctor.ts';
import type { IDoctor } from '../models/Doctor.ts';
import User from '../models/User.ts';
import type { IUser, Role } from '../models/User.ts';
import { HttpError, isDuplicateKeyError } from '../errors.ts';
import type { BookBody, ReasonBody, RescheduleBody } from 'clinicslot-shared';
import { PATIENT_WINDOW_DAYS } from 'clinicslot-shared';
import { toInstant, clinicParts, minutesOf, addDays, todayInClinic } from './time.ts';
import { notifyPatient } from './notifications.ts';
import { promoteWaitlist } from './promotion.ts';

const MAX_UPCOMING_PER_PATIENT = 3;

// Who is making the request: any user document has these two fields.
interface Actor {
  _id: Types.ObjectId;
  role: Role;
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

async function resolvePatient(actor: Actor, patientId: string | undefined) {
  if (actor.role === 'patient') return actor._id;
  if (!patientId) throw new HttpError(400, 'VALIDATION', 'patientId is required when staff book.');
  const patient = await User.findById(patientId);
  if (!patient || patient.role !== 'patient') {
    throw new HttpError(400, 'VALIDATION', 'patientId must belong to a patient.');
  }
  return patient._id;
}

async function createAppointment(actor: Actor, body: BookBody) {
  const doctor = await Doctor.findById(body.doctorId);
  if (!doctor || !doctor.active) throw new HttpError(404, 'NOT_FOUND', 'Doctor not found.');

  const patientId = await resolvePatient(actor, body.patientId);
  const reason = body.reason ?? '';
  const startsAt = toInstant(body.date, body.time);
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
  // Set when an existing appointment is being moved to this time instead of a new one being made (B1). The move goes
  // through the same guards, with three differences: the appointment does not clash with itself, it does not count
  // toward the limit (it is already one of the patient's appointments), and it is updated, keeping its id.
  moving?: Types.ObjectId;
  // With `moving`: tell the patient the appointment was moved (staff did it), in the same transaction (D-031)
  notify?: boolean;
}

// The one guarded write every booking, every reschedule and every waitlist promotion goes through, so rules 5 and 8 hold for
// simultaneous requests (D-022). It runs in the transaction it is given, so a cancel or a move can promote the waitlist in
// the same transaction (D-032).
// - Writing the patient's own record first makes two bookings for the same patient conflict, so one is retried
//   and its count below sees the other's appointment. Without it both would count 2 and both would insert.
// - The unique index on (doctor, start) turns a second booking of the same slot into a duplicate-key error.
async function writeBooking(booking: Booking, session: ClientSession) {
  await User.updateOne({ _id: booking.patientId }, { $currentDate: { updatedAt: true } }, { session });

  // Writing the doctor's record too queues up every booking for this doctor, so the overlap check below is reliable
  // for any start times, not only the same one. The unique index stays as the backstop (gap closed in D-022).
  await Doctor.updateOne({ _id: booking.doctorId }, { $currentDate: { updatedAt: true } }, { session });

  // Upcoming means booked and not started yet: cancelled and past appointments do not count (rule 5).
  // A move adds no appointment, so a patient who holds 3 can still move one.
  const held = booking.moving
    ? 0
    : await Appointment.countDocuments({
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
  const clash = await Appointment.findOne({
    doctor: booking.doctorId,
    status: 'booked',
    startsAt: { $lt: booking.endsAt },
    endsAt: { $gt: booking.startsAt },
    ...(booking.moving && { _id: { $ne: booking.moving } }), // its own old time is not a clash
  })
    .select('patient')
    .session(session);
  if (clash) {
    // Booking a slot the patient already holds is still a 409 SLOT_TAKEN, but says whose it is: "You" when the patient is the
    // one booking, "That patient" when staff book for them (the person reading it is not the patient).
    const ownSlot = clash.patient.equals(booking.patientId);
    const bookedByPatient = booking.createdBy.equals(booking.patientId);
    throw new HttpError(
      409,
      'SLOT_TAKEN',
      !ownSlot
        ? 'That slot has just been taken.'
        : bookedByPatient
          ? 'You already have an appointment at this time.'
          : 'That patient already has an appointment at this time.',
    );
  }

  if (booking.moving) return moveAppointment(booking.moving, booking, session);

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
}

// A booking or a reschedule in its own transaction
async function bookSlot(booking: Booking) {
  try {
    return await mongoose.connection.transaction((session) => writeBooking(booking, session));
  } catch (err) {
    if (isDuplicateKeyError(err)) throw new HttpError(409, 'SLOT_TAKEN', 'That slot has just been taken.');
    throw err;
  }
}

// The write half of a reschedule, inside bookSlot's transaction: one conditional update, so the appointment moves only if
// it is still booked and has not started. If the update misses, nothing is written and the transaction ends with the reason.
async function moveAppointment(id: Types.ObjectId, to: Booking, session: ClientSession) {
  const before = await Appointment.findOneAndUpdate(
    { _id: id, status: 'booked', startsAt: { $gt: new Date() } },
    { $set: { startsAt: to.startsAt, endsAt: to.endsAt } },
    { returnDocument: 'before', session },
  );
  if (!before) {
    const current = await Appointment.findById(id).session(session);
    if (!current) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
    throw notUpcoming(current, 'rescheduled');
  }
  // Nothing to tell the patient when the time did not change
  if (to.notify && before.startsAt.getTime() !== to.startsAt.getTime()) {
    await notifyPatient(session, {
      type: 'appointment_rescheduled',
      patientId: before.patient,
      doctorId: before.doctor,
      appointmentId: before._id,
      startsAt: to.startsAt,
    });
  }
  // The old time is free now: offer it to the waitlist (not when the time did not change)
  if (before.startsAt.getTime() !== to.startsAt.getTime()) {
    await promoteWaitlist(
      session,
      { doctorId: before.doctor, startsAt: before.startsAt, endsAt: before.endsAt, freedBy: before.patient },
      writeBooking,
    );
  }
  return Appointment.findById(id).session(session);
}

// Moves an appointment to a new date and time. Every rule applies to the new time; the doctor, patient and reason stay.
async function rescheduleAppointment(actor: Actor, id: string, body: RescheduleBody) {
  const appointment = await findManageable(actor, id); // a 404 for anyone who may not manage it
  if (appointment.status !== 'booked' || appointment.startsAt <= new Date()) throw notUpcoming(appointment, 'rescheduled');

  const doctor = await Doctor.findById(appointment.doctor);
  if (!doctor || !doctor.active) throw new HttpError(404, 'NOT_FOUND', 'Doctor not found.');

  const startsAt = toInstant(body.date, body.time);
  const endsAt = new Date(startsAt.getTime() + doctor.slotMinutes * 60 * 1000);
  validateSlot(doctor, startsAt, endsAt);
  if (!isWithinBookingWindow(actor, startsAt)) {
    throw new HttpError(400, 'TOO_FAR_AHEAD', `Patients can book up to ${PATIENT_WINDOW_DAYS} days ahead.`);
  }

  return bookSlot({
    doctorId: appointment.doctor,
    patientId: appointment.patient,
    // A move does not change who created the appointment, so this is not written. It says who is asking, which decides
    // whether a clash with the patient's own other slot reads "You already have…" or "That patient already has…".
    createdBy: actor._id,
    startsAt,
    endsAt,
    reason: appointment.reason,
    moving: appointment._id,
    notify: isStaff(actor),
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

// Why an appointment cannot be changed: it is no longer booked, or it has started (A-007).
function notUpcoming(appointment: Pick<IAppointment, 'status'>, done: 'cancelled' | 'edited' | 'rescheduled') {
  if (appointment.status !== 'booked') return new HttpError(400, 'NOT_ACTIVE', `Only booked appointments can be ${done}.`);
  return new HttpError(400, 'ALREADY_STARTED', 'That appointment has already started.');
}

// Changes an appointment that is still upcoming (booked and not started yet) in one conditional write, so two requests at the
// same moment cannot both succeed. When nothing matched, a second read says why (A-007). The write and `afterChange` (the
// notification, D-031) are one transaction: both happen or neither does.
async function changeUpcoming(
  actor: Actor,
  id: string,
  changes: Partial<IAppointment>,
  done: 'cancelled' | 'edited',
  afterChange?: (changed: HydratedDocument<IAppointment>, session: ClientSession) => Promise<void>,
) {
  await findManageable(actor, id); // a 404 for anyone who may not manage it
  const updated = await mongoose.connection.transaction(async (session) => {
    const changed = await Appointment.findOneAndUpdate(
      { _id: id, status: 'booked', startsAt: { $gt: new Date() } },
      { $set: changes },
      { returnDocument: 'after', session },
    );
    if (changed) await afterChange?.(changed, session);
    return changed;
  });
  if (updated) return updated;

  throw notUpcoming(await findManageable(actor, id), done);
}

async function cancelAppointment(actor: Actor, id: string, body: ReasonBody) {
  const cancelReason = body.reason ?? '';
  return changeUpcoming(
    actor,
    id,
    { status: 'cancelled', cancelReason, cancelledBy: actor._id, cancelledAt: new Date() },
    'cancelled',
    // When staff cancel, the patient is told (a patient cancelling their own appointment needs no notice). Either way the
    // freed slot is offered to the waitlist, in the same transaction.
    async (cancelled, session) => {
      if (isStaff(actor)) {
        await notifyPatient(session, {
          type: 'appointment_cancelled',
          patientId: cancelled.patient,
          doctorId: cancelled.doctor,
          appointmentId: cancelled._id,
          startsAt: cancelled.startsAt,
        });
      }
      await promoteWaitlist(
        session,
        { doctorId: cancelled.doctor, startsAt: cancelled.startsAt, endsAt: cancelled.endsAt, freedBy: cancelled.patient },
        writeBooking,
      );
    },
  );
}

async function updateReason(actor: Actor, id: string, body: ReasonBody) {
  return changeUpcoming(actor, id, { reason: body.reason ?? '' }, 'edited');
}

export {
  createAppointment,
  bookSlot,
  isWithinBookingWindow,
  listAppointments,
  getAppointment,
  cancelAppointment,
  rescheduleAppointment,
  updateReason,
  isStaff,
};
