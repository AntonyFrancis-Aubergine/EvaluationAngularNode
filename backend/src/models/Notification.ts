import mongoose from 'mongoose';
import type { Types } from 'mongoose';
import { NOTIFICATION_TYPES } from 'clinicslot-shared';
import type { NotificationType } from 'clinicslot-shared';

export interface INotification {
  user: Types.ObjectId; // who it is for: always the appointment's patient
  type: NotificationType;
  message: string;
  appointment: Types.ObjectId;
  read: boolean;
}

const notificationSchema = new mongoose.Schema<INotification>(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    message: { type: String, required: true },
    appointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment', required: true },
    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// The list (newest first) and the unread count both start from one user
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, read: 1 });

const Notification = mongoose.model<INotification>('Notification', notificationSchema);

export default Notification;
