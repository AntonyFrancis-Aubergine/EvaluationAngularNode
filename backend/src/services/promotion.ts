import type { ClientSession, Types } from 'mongoose';
import Waitlist from '../models/Waitlist.ts';
import { HttpError } from '../errors.ts';
import { notifyPatient } from './notifications.ts';
import { clinicParts } from './time.ts';

// What the booking write needs (see Booking in appointments.ts)
interface SlotBooking {
  doctorId: Types.ObjectId;
  patientId: Types.ObjectId;
  createdBy: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  reason: string;
}

// The booking write, handed in by appointments.ts so that this file does not import it back
type BookInSession = (booking: SlotBooking, session: ClientSession) => Promise<{ _id: Types.ObjectId } | null>;

interface FreedSlot {
  doctorId: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  // The patient whose appointment it was: they gave the slot up, so they are not given it back
  freedBy: Types.ObjectId;
}

// A booked slot has just been freed (cancelled or moved away): give it to the earliest waitlist entry for that doctor and
// day whose patient can still take it (invariant 10). It runs inside the transaction of the cancel or the move, so the slot,
// the new appointment, the removed entry and the notification all happen together, and nobody can book the slot in between.
// The booking goes through the same guarded write as every other booking, so the limit of 3 and no double booking hold
// even for simultaneous requests (rules 5 and 8). A patient who is at the limit is skipped and keeps their entry.
export async function promoteWaitlist(session: ClientSession, slot: FreedSlot, book: BookInSession) {
  const date = clinicParts(slot.startsAt).date;
  const candidates = await Waitlist.find({ doctor: slot.doctorId, date, patient: { $ne: slot.freedBy } })
    .sort({ createdAt: 1, _id: 1 })
    .session(session);

  for (const entry of candidates) {
    let appointment;
    try {
      appointment = await book(
        {
          doctorId: slot.doctorId,
          patientId: entry.patient,
          createdBy: entry.patient, // it is their appointment, not the one of whoever freed the slot
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          reason: '',
        },
        session,
      );
    } catch (err) {
      if (err instanceof HttpError && err.code === 'LIMIT_REACHED') continue; // cannot take it now; keeps their place
      throw err;
    }
    if (!appointment) continue;
    // The entry is used up. If another request promoted it at the same moment, this delete conflicts and the whole
    // transaction is retried, and the retry no longer finds the entry.
    await Waitlist.deleteOne({ _id: entry._id }, { session });
    await notifyPatient(session, {
      type: 'waitlist_promoted',
      patientId: entry.patient,
      doctorId: slot.doctorId,
      appointmentId: appointment._id,
      startsAt: slot.startsAt,
    });
    return; // one slot, one patient
  }
}
