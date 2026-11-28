import * as z from 'zod/mini';
import { MAX_DAYS, MAX_SEARCH_LENGTH, dateText } from 'clinicslot-shared/common';

// GET /api/doctors?q=
const searchMessage = `q must be one piece of text of at most ${MAX_SEARCH_LENGTH} characters.`;
export const searchQuery = z.object({
  q: z.optional(z.string(searchMessage).check(z.maxLength(MAX_SEARCH_LENGTH, searchMessage))),
});

// GET /api/doctors/:id/availability?date=&days= (query values arrive as text)
const daysMessage = `days must be a whole number from 1 to ${MAX_DAYS}.`;
export const availabilityQuery = z.object({
  date: z.optional(dateText),
  days: z.optional(
    z.string(daysMessage).check(
      z.regex(/^\d+$/, daysMessage),
      z.refine((value) => Number(value) >= 1 && Number(value) <= MAX_DAYS, daysMessage),
    ),
  ),
});

export type AvailabilityQuery = z.infer<typeof availabilityQuery>;
