import * as z from 'zod/mini';
import { dateText, objectId, reasonText, timeText } from 'clinicslot-shared/common';

// POST /api/appointments. Staff also send patientId (the API requires it for staff); a patient's own id comes from the token.
export const bookBody = z.object({
  doctorId: objectId('doctorId'),
  patientId: z.optional(objectId('patientId')),
  date: dateText,
  time: timeText,
  reason: z.nullish(reasonText),
});

// POST /api/appointments/:id/cancel and PATCH /api/appointments/:id
export const reasonBody = z.object({ reason: z.nullish(reasonText) });

// POST /api/appointments/:id/reschedule. Only the new time: the doctor, the patient and the reason stay as they are.
export const rescheduleBody = z.object({ date: dateText, time: timeText });

export type BookBody = z.infer<typeof bookBody>;
export type ReasonBody = z.infer<typeof reasonBody>;
export type RescheduleBody = z.infer<typeof rescheduleBody>;
