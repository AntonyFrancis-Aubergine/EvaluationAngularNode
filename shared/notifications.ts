// The kinds of notification a patient can get (the brief fixes the names). No request body is involved: the four
// notification endpoints take only an id in the path, so this file holds the names and nothing to validate.
export const NOTIFICATION_TYPES = ['appointment_cancelled', 'appointment_rescheduled', 'waitlist_promoted'] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
