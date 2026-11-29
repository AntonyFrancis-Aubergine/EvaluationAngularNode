// The appointment use cases: book, reschedule, cancel, change the reason, list and open one. The rules are in
// booking-rules.ts and the guarded write is in booking.ts; what a use case adds is who may do it and what else must happen
// in the same transaction (the patient's notice, the waitlist).
import mongoose from 'mongoose';
import type { ClientSession, HydratedDocument, Types } from 'mongoose';
import Appointment from '../models/Appointment.ts';
import type { AppointmentStatus, IAppointment } from '../models/Appointment.ts';
import Doctor from '../models/Doctor.ts';
import User from '../models/User.ts';
import { HttpError } from '../errors.ts';
import type { BookBody, ReasonBody, RescheduleBody } from 'clinicslot-shared';
import { isStaff } from './actor.ts';
import type { Actor } from './actor.ts';
import { checkSlot, notUpcoming } from './booking-rules.ts';
import { bookSlot, runBooking, writeBooking } from './booking.ts';
import { notifyPatient } from './notifications.ts';
import { promoteWaitlist } from './promotion.ts';

// ---- who may touch an appointment ----

// A patient gets their own appointment, staff get any, and anyone else gets a 404 (rule 7).
async function findManageable(actor: Actor, id: string) {
  const appointment = await Appointment.findById(id);
  if (!appointment) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
  if (!isStaff(actor) && !appointment.patient.equals(actor._id)) {
    throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
  }
  return appointment;
}

// ---- reading ----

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

// ---- booking ----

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
  const { startsAt, endsAt } = checkSlot(actor, doctor, body.date, body.time);

  return bookSlot({ doctorId: doctor._id, patientId, createdBy: actor._id, startsAt, endsAt, reason: body.reason ?? '' });
}

// Moves an appointment to a new date and time. Every rule applies to the new time; the doctor, patient and reason stay.
// The move, the patient's notice (when staff move it) and the offer of the old time to the waitlist are one transaction.
async function rescheduleAppointment(actor: Actor, id: string, body: RescheduleBody) {
  const appointment = await findManageable(actor, id); // a 404 for anyone who may not manage it
  if (appointment.status !== 'booked' || appointment.startsAt <= new Date()) throw notUpcoming(appointment, 'rescheduled');

  const doctor = await Doctor.findById(appointment.doctor);
  if (!doctor || !doctor.active) throw new HttpError(404, 'NOT_FOUND', 'Doctor not found.');

  const { startsAt, endsAt } = checkSlot(actor, doctor, body.date, body.time);

  return runBooking(async (session) => {
    const { appointment: moved, previous } = await writeBooking(
      {
        doctorId: appointment.doctor,
        patientId: appointment.patient,
        // A move does not change who created the appointment, so this is not written. It says who is asking, which decides
        // whether a clash with the patient's own other slot reads "You already have…" or "That patient already has…".
        createdBy: actor._id,
        startsAt,
        endsAt,
        reason: appointment.reason,
        moving: appointment._id,
      },
      session,
    );
    // Nothing to tell the patient, and no time freed, when the time did not change
    if (previous && previous.startsAt.getTime() !== startsAt.getTime()) {
      if (isStaff(actor)) {
        await notifyPatient(session, {
          type: 'appointment_rescheduled',
          patientId: previous.patient,
          doctorId: previous.doctor,
          appointmentId: previous._id,
          startsAt,
        });
      }
      await promoteWaitlist(session, {
        doctorId: previous.doctor,
        startsAt: previous.startsAt,
        endsAt: previous.endsAt,
        freedBy: previous.patient,
      });
    }
    return moved;
  });
}

// ---- changing an upcoming appointment ----

// Changes an appointment that is still upcoming (booked and not started yet) in one conditional write, so two requests at the
// same moment cannot both succeed. When nothing matched, a second read says why (A-007). The write and `afterChange` (the
// notification and the waitlist, D-031, D-032) are one transaction: both happen or neither does.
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
      await promoteWaitlist(session, {
        doctorId: cancelled.doctor,
        startsAt: cancelled.startsAt,
        endsAt: cancelled.endsAt,
        freedBy: cancelled.patient,
      });
    },
  );
}

async function updateReason(actor: Actor, id: string, body: ReasonBody) {
  return changeUpcoming(actor, id, { reason: body.reason ?? '' }, 'edited');
}

export { createAppointment, listAppointments, getAppointment, cancelAppointment, rescheduleAppointment, updateReason };
