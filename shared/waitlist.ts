import * as z from 'zod/mini';
import { dateText, objectId } from 'clinicslot-shared/common';

// POST /api/waitlist: the doctor and the clinic-local day the patient wants a slot on. The patient is the caller (from the token).
export const waitlistBody = z.object({
  doctorId: objectId('doctorId'),
  date: dateText,
});

export type WaitlistBody = z.infer<typeof waitlistBody>;
