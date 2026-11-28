import type { BookBody } from '../../../../shared/contracts';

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

// A booking request is the API's contract (shared/contracts.ts)
export type NewAppointment = BookBody;

export interface ApiError {
  error: { code: string; message: string };
}
