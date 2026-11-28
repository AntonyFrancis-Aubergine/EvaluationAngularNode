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
    workEnd: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    slotMinutes: { type: Number, required: true, min: 10, max: 120, default: 30 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// A doctor who ends before starting has no slots. "HH:mm" text with two digits sorts in time order, so comparing is enough.
doctorSchema.path('workEnd').validate(function (this: IDoctor, value: string) {
  return value > this.workStart;
}, 'workEnd must be after workStart.');

const Doctor = mongoose.model<IDoctor>('Doctor', doctorSchema);

export default Doctor;
