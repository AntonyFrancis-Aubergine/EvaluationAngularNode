import mongoose from 'mongoose';
import type { Types } from 'mongoose';

export interface IWaitlist {
  patient: Types.ObjectId;
  doctor: Types.ObjectId;
  date: string; // the clinic-local day, YYYY-MM-DD
}

const waitlistSchema = new mongoose.Schema<IWaitlist>(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  },
  { timestamps: true },
);

// One entry per patient, doctor and day, enforced by the database itself: two joins at the same moment cannot both succeed
waitlistSchema.index({ patient: 1, doctor: 1, date: 1 }, { unique: true });
// A freed slot looks up the entries for its doctor and day, oldest first
waitlistSchema.index({ doctor: 1, date: 1, createdAt: 1 });

const Waitlist = mongoose.model<IWaitlist>('Waitlist', waitlistSchema);

export default Waitlist;
