// The request contracts: what the API accepts, written once and used by both apps. Everything is imported from here:
//   import { bookBody, check } from 'clinicslot-shared';
// - The API checks every request body and query with these (backend/src/validation.ts).
// - The Angular app checks the same shapes before it sends anything.
// Each entity has its own file (common, auth, users, doctors, appointments, notifications, waitlist). They import one another by the package name,
// never by a relative path, so the same files work in Node (which needs `.ts` in a path) and in Angular (which does not
// accept it). Only `zod/mini` is used (the small build: the full zod would add about 430 kB to the Angular bundle, D-019).
// Business rules that depend on data (the booking window, working hours, the limit, overlaps) are not here; they stay in
// the API's services.
// From common only what the apps use; the other building blocks (dateText, objectId ...) are for the files below.
export {
  MAX_DAYS,
  MAX_NAME_LENGTH,
  MAX_REASON_LENGTH,
  MAX_SEARCH_LENGTH,
  PATIENT_WINDOW_DAYS,
  check,
  isRealDate,
} from 'clinicslot-shared/common';
export * from 'clinicslot-shared/auth';
export * from 'clinicslot-shared/users';
export * from 'clinicslot-shared/doctors';
export * from 'clinicslot-shared/appointments';
export * from 'clinicslot-shared/notifications';
export * from 'clinicslot-shared/waitlist';
