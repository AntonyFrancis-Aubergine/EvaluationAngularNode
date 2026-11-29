// The one guarded write every booking, every reschedule and every waitlist promotion goes through, so rules 5 and 8 hold for
// simultaneous requests (D-018). It knows nothing about notifications or the waitlist: whoever calls it adds those, in the same
// transaction (D-026, D-027).
import mongoose from 'mongoose';
import type { ClientSession, HydratedDocument, Types } from 'mongoose';
import Appointment from '../models/Appointment.ts';
import type { IAppointment } from '../models/Appointment.ts';
import Doctor from '../models/Doctor.ts';
import User from '../models/User.ts';
import { HttpError, isDuplicateKeyError } from '../errors.ts';
import { MAX_UPCOMING_PER_PATIENT, notUpcoming } from './booking-rules.ts';

type AppointmentDoc = HydratedDocument<IAppointment>;

export interface Booking {
  doctorId: Types.ObjectId;
  patientId: Types.ObjectId;
  // Who is booking. For a new appointment it is stored; for a move it only decides how a clash with the patient's own slot reads.
  createdBy: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  reason: string;
  // Set when an existing appointment is being moved to this time instead of a new one being made (B1). The move goes
  // through the same guards, with three differences: the appointment does not clash with itself, it does not count
  // toward the limit (it is already one of the patient's appointments), and it is updated, keeping its id.
  moving?: Types.ObjectId;
}

export interface BookingResult {
  appointment: AppointmentDoc | null; // the new appointment, or the moved one
  previous: AppointmentDoc | null; // for a move: the appointment as it was before (its old time is free now); otherwise null
}

// The guards and the write, in the transaction it is given.
// - Writing the patient's own record first makes two bookings for the same patient conflict, so one is retried
//   and its count below sees the other's appointment. Without it both would count 2 and both would insert.
// - The unique index on (doctor, start) turns a second booking of the same slot into a duplicate-key error.
export async function writeBooking(booking: Booking, session: ClientSession): Promise<BookingResult> {
  await User.updateOne({ _id: booking.patientId }, { $currentDate: { updatedAt: true } }, { session });

  // Writing the doctor's record too queues up every booking for this doctor, so the overlap check below is reliable
  // for any start times, not only the same one. The unique index stays as the backstop (gap closed in D-018).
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
  return { appointment: created, previous: null };
}

// The write half of a reschedule: one conditional update, so the appointment moves only if it is still booked and has not
// started. If the update misses, nothing is written and the transaction ends with the reason.
async function moveAppointment(id: Types.ObjectId, to: Booking, session: ClientSession): Promise<BookingResult> {
  const previous = await Appointment.findOneAndUpdate(
    { _id: id, status: 'booked', startsAt: { $gt: new Date() } },
    { $set: { startsAt: to.startsAt, endsAt: to.endsAt } },
    { returnDocument: 'before', session },
  );
  if (!previous) {
    const current = await Appointment.findById(id).session(session);
    if (!current) throw new HttpError(404, 'NOT_FOUND', 'Appointment not found.');
    throw notUpcoming(current, 'rescheduled');
  }
  return { appointment: await Appointment.findById(id).session(session), previous };
}

// Runs a booking step in one transaction. Two bookings of the same slot at the same moment end in a duplicate-key error from the
// unique index, which becomes the usual 409.
export async function runBooking<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  try {
    return await mongoose.connection.transaction(work);
  } catch (err) {
    if (isDuplicateKeyError(err)) throw new HttpError(409, 'SLOT_TAKEN', 'That slot has just been taken.');
    throw err;
  }
}

// A booking in its own transaction: the new appointment.
export async function bookSlot(booking: Booking) {
  const { appointment } = await runBooking((session) => writeBooking(booking, session));
  return appointment;
}
