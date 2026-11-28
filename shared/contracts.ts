// The request contracts: what the API accepts, written once and used by both apps.
// - The API checks every request body and query with these (backend/src/validation.ts).
// - The Angular app checks the same shapes before it sends anything.
// The file imports only `zod/mini` (the small build: the full zod would add about 430 kB to the Angular bundle), and no
// other file, because Node needs `.ts` in relative imports and Angular does not accept it. Business rules that depend on
// data (the booking window, working hours, the limit, overlaps) are not here; they stay in the API's services.
import * as z from 'zod/mini';

// Limits that the rules and the screens both name
export const PATIENT_WINDOW_DAYS = 30; // rule 6
export const MAX_DAYS = 31; // free-slots `days` (A-006)
export const MAX_SEARCH_LENGTH = 100; // doctor search text (A-006)
export const MAX_REASON_LENGTH = 500;
export const MAX_NAME_LENGTH = 100;

// True when the text is a date that exists: 2028-02-29 is, 2027-02-30 is not (it would read as 2 March).
export function isRealDate(date: string): boolean {
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// Every message names the field, so the person (or the client) can see what to fix.
const objectId = (field: string) =>
  z.string(`${field} must be an id.`).check(z.regex(/^[0-9a-f]{24}$/i, `${field} must be an id.`));

const dateText = z
  .string('date must look like 2026-12-01.')
  .check(z.regex(/^\d{4}-\d{2}-\d{2}$/, 'date must look like 2026-12-01.'), z.refine(isRealDate, 'date must be a real date.'));

const timeText = z.string('time must look like 10:30.').check(z.regex(/^\d{2}:\d{2}$/, 'time must look like 10:30.'));

const reasonMessage = `reason must be text of ${MAX_REASON_LENGTH} characters or fewer.`;
const reasonText = z.string(reasonMessage).check(z.trim(), z.maxLength(MAX_REASON_LENGTH, reasonMessage));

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

// PATCH /api/users/me: only these three fields can be changed; anything else in the body is dropped (A-005).
const nameMessage = `name must be text of 1 to ${MAX_NAME_LENGTH} characters.`;
export const profileBody = z.object({
  name: z.optional(z.string(nameMessage).check(z.trim(), z.minLength(1, nameMessage), z.maxLength(MAX_NAME_LENGTH, nameMessage))),
  email: z.optional(
    z
      .string('email must look like name@example.com.')
      .check(z.trim(), z.toLowerCase(), z.regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'email must look like name@example.com.')),
  ),
  timezone: z.optional(
    z.string('timezone must be a time zone such as Europe/London.').check(
      z.refine(isTimeZone, 'timezone must be a time zone such as Europe/London.'),
    ),
  ),
});

// POST /api/auth/login
const loginMessage = 'Enter your email and password.';
export const loginBody = z.object({ email: z.string(loginMessage), password: z.string(loginMessage) });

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

export type BookBody = z.infer<typeof bookBody>;
export type ReasonBody = z.infer<typeof reasonBody>;
export type ProfileBody = z.infer<typeof profileBody>;
export type LoginBody = z.infer<typeof loginBody>;
export type AvailabilityQuery = z.infer<typeof availabilityQuery>;

// Checks an input against a contract: `{ data }` when it is good, `{ error }` (a readable message) when it is not.
export function check<S extends z.ZodMiniType>(
  schema: S,
  input: unknown,
): { data: z.infer<S>; error?: undefined } | { data?: undefined; error: string } {
  const result = schema.safeParse(input);
  if (result.success) return { data: result.data };
  return { error: result.error.issues[0]?.message ?? 'The request is not valid.' };
}
