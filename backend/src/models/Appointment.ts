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

// One booked appointment per doctor and start time, enforced by the database itself (rule 8, D-018).
// The name is explicit because the earlier, non-unique index on the same keys already exists in older databases.
appointmentSchema.index(
  { doctor: 1, startsAt: 1 },
  { name: 'one_booked_per_doctor_and_start', unique: true, partialFilterExpression: { status: 'booked' } },
);
appointmentSchema.index({ patient: 1, startsAt: 1 });

const Appointment = mongoose.model<IAppointment, AppointmentModel>('Appointment', appointmentSchema);
Appointment.STATUSES = STATUSES;

export default Appointment;
