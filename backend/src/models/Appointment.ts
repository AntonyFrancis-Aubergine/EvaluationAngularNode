import mongoose from 'mongoose';
import type { Model, Types } from 'mongoose';

const STATUSES = ['booked', 'cancelled', 'completed'] as const;

export type AppointmentStatus = (typeof STATUSES)[number];

export interface IAppointment {
  doctor: Types.ObjectId;
  patient: Types.ObjectId;
  createdBy: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  status: AppointmentStatus;
  reason: string;
  cancelReason?: string;
  cancelledBy?: Types.ObjectId;
  cancelledAt?: Date;
}

interface AppointmentModel extends Model<IAppointment> {
  STATUSES: readonly AppointmentStatus[];
}

const appointmentSchema = new mongoose.Schema<IAppointment, AppointmentModel>(
  {
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    status: { type: String, enum: STATUSES, default: 'booked' },
    reason: { type: String, trim: true, maxlength: 500, default: '' },
    cancelReason: { type: String, trim: true, maxlength: 500 },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
  },
  { timestamps: true },
);

// FIXME(rule 8): this index is not unique, so the database accepts two booked appointments for the same doctor and start time; the clash check in createAppointment is the only guard, and it can race
appointmentSchema.index({ doctor: 1, startsAt: 1 });
appointmentSchema.index({ patient: 1, startsAt: 1 });

const Appointment = mongoose.model<IAppointment, AppointmentModel>('Appointment', appointmentSchema);
Appointment.STATUSES = STATUSES;

export default Appointment;
