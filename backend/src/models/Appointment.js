import mongoose from 'mongoose';

const STATUSES = ['booked', 'cancelled', 'completed'];

const appointmentSchema = new mongoose.Schema(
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

appointmentSchema.index({ doctor: 1, startsAt: 1 });
appointmentSchema.index({ patient: 1, startsAt: 1 });

const Appointment = mongoose.model('Appointment', appointmentSchema);
Appointment.STATUSES = STATUSES;

export default Appointment;
