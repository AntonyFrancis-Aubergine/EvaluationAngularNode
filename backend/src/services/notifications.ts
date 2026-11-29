import type { ClientSession, Types } from 'mongoose';
import Doctor from '../models/Doctor.ts';
import Notification from '../models/Notification.ts';
import User from '../models/User.ts';
import type { Role } from '../models/User.ts';
import { HttpError } from '../errors.ts';
import type { NotificationType } from 'clinicslot-shared';
import { formatInZone } from './time.ts';

interface Actor {
  _id: Types.ObjectId;
  role: Role;
}

// What the API returns for a notification: exactly these fields (never the user or the version key).
const PUBLIC_FIELDS = 'type message appointment read createdAt';

// Writes a notification for an appointment's patient, inside the transaction of the change it tells about (D-031), so a
// patient is never cancelled or moved without being told, and never told about a change that did not happen.
// The time in the text is written in the patient's profile time zone as it is now (A-009).
export async function notifyPatient(
  session: ClientSession,
  notification: { type: NotificationType; patientId: Types.ObjectId; doctorId: Types.ObjectId; appointmentId: Types.ObjectId; startsAt: Date },
) {
  const [doctor, patient] = await Promise.all([
    Doctor.findById(notification.doctorId).session(session),
    User.findById(notification.patientId).select('timezone').session(session),
  ]);
  const when = formatInZone(notification.startsAt, patient?.timezone ?? 'Asia/Kolkata');
  const doctorName = doctor?.name ?? 'the doctor';
  const message = {
    appointment_cancelled: `Your appointment with ${doctorName} on ${when} was cancelled by the clinic.`,
    appointment_rescheduled: `Your appointment with ${doctorName} was moved to ${when}.`,
    waitlist_promoted: `A slot opened up and you have been booked with ${doctorName} on ${when} from your waitlist.`,
  }[notification.type];
  await Notification.create(
    [{ user: notification.patientId, type: notification.type, message, appointment: notification.appointmentId }],
    { session },
  );
}

// Newest first (the id breaks a tie between two written in the same millisecond). Everyone gets their own, so staff get an empty list.
export async function listNotifications(actor: Actor) {
  return Notification.find({ user: actor._id }).sort({ createdAt: -1, _id: -1 }).select(PUBLIC_FIELDS).lean();
}

export async function unreadCount(actor: Actor) {
  return { count: await Notification.countDocuments({ user: actor._id, read: false }) };
}

// One write scoped to the caller: someone else's id matches nothing and is a 404, like any appointment that is not yours.
// Marking one that is already read is fine and changes nothing.
export async function markRead(actor: Actor, id: string) {
  const updated = await Notification.findOneAndUpdate(
    { _id: id, user: actor._id },
    { $set: { read: true } },
    { returnDocument: 'after', projection: PUBLIC_FIELDS },
  ).lean();
  if (!updated) throw new HttpError(404, 'NOT_FOUND', 'Notification not found.');
  return updated;
}

export async function markAllRead(actor: Actor) {
  const result = await Notification.updateMany({ user: actor._id, read: false }, { $set: { read: true } });
  return { updated: result.modifiedCount };
}
