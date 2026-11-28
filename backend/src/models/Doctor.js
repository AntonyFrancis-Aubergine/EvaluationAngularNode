import mongoose from 'mongoose';

const doctorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    specialty: { type: String, required: true, trim: true },
    // Working hours in clinic local time, "HH:mm"
    workStart: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    workEnd: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    slotMinutes: { type: Number, required: true, min: 10, max: 120, default: 30 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

const Doctor = mongoose.model('Doctor', doctorSchema);

export default Doctor;
