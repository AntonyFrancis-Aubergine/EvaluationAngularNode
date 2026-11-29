import type { BookBody, NotificationType } from 'clinicslot-shared';

export type Role = 'patient' | 'receptionist' | 'admin';
export type AppointmentStatus = 'booked' | 'cancelled' | 'completed';

export interface User {
  _id: string;
  name: string;
  email: string;
  role: Role;
  timezone: string;
}

export interface Doctor {
  _id: string;
  name: string;
  specialty: string;
  workStart: string;
  workEnd: string;
  slotMinutes: number;
}

export interface Slot {
  time: string;
  startsAt: string;
  available: boolean;
}

export interface DayAvailability {
  date: string;
  slots: Slot[];
}

export interface Appointment {
  _id: string;
  doctor: Doctor;
  patient: Pick<User, '_id' | 'name' | 'email'>;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  reason: string;
  cancelReason?: string;
}

// A booking request is the API's contract (clinicslot-shared)
export type NewAppointment = BookBody;

export interface WaitlistEntry {
  _id: string;
  doctor: Pick<Doctor, '_id' | 'name' | 'specialty'>;
  date: string; // the clinic day, YYYY-MM-DD
  createdAt: string;
}

// Not called `Notification`: the browser already has a global of that name
export interface AppNotification {
  _id: string;
  type: NotificationType;
  message: string;
  appointment: string;
  read: boolean;
  createdAt: string;
}

export interface ApiError {
  error: { code: string; message: string };
}
