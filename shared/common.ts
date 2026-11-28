// Building blocks used by more than one contract: the limits both apps name, the checks on dates, times, ids and
// reasons, and `check`. Other files import this one by the package name (clinicslot-shared/common), never by a path.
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

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// Every message names the field, so the person (or the client) can see what to fix.
export const objectId = (field: string) =>
  z.string(`${field} must be an id.`).check(z.regex(/^[0-9a-f]{24}$/i, `${field} must be an id.`));

export const dateText = z
  .string('date must look like 2026-12-01.')
  .check(z.regex(/^\d{4}-\d{2}-\d{2}$/, 'date must look like 2026-12-01.'), z.refine(isRealDate, 'date must be a real date.'));

export const timeText = z.string('time must look like 10:30.').check(z.regex(/^\d{2}:\d{2}$/, 'time must look like 10:30.'));

const reasonMessage = `reason must be text of ${MAX_REASON_LENGTH} characters or fewer.`;
export const reasonText = z.string(reasonMessage).check(z.trim(), z.maxLength(MAX_REASON_LENGTH, reasonMessage));

// Checks an input against a contract: `{ data }` when it is good, `{ error }` (a readable message) when it is not.
export function check<S extends z.ZodMiniType>(
  schema: S,
  input: unknown,
): { data: z.infer<S>; error?: undefined } | { data?: undefined; error: string } {
  const result = schema.safeParse(input);
  if (result.success) return { data: result.data };
  return { error: result.error.issues[0]?.message ?? 'The request is not valid.' };
}
