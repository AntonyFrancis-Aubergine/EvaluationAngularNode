import mongoose from 'mongoose';

export interface IDoctor {
  name: string;
  specialty: string;
  workStart: string;
  workEnd: string;
  slotMinutes: number;
  active: boolean;
}

const doctorSchema = new mongoose.Schema<IDoctor>(
  {
    name: { type: String, required: true, trim: true },
    specialty: { type: String, required: true, trim: true },
    // Working hours in clinic local time, "HH:mm"
    workStart: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    // FIXME(input checks): nothing stops workEnd from being before workStart, which leaves the doctor with no slots
    workEnd: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    slotMinutes: { type: Number, required: true, min: 10, max: 120, default: 30 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

const Doctor = mongoose.model<IDoctor>('Doctor', doctorSchema);

export default Doctor;
