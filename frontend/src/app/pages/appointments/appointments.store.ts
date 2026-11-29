import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval } from 'rxjs';
import { check, reasonBody } from 'clinicslot-shared';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import type { AppError } from '../../core/error-message';
import { toAppError } from '../../core/error-message';
import { formatWhen } from '../../core/format-time';
import type { Appointment } from '../../core/models';

const REFRESH_MS = 15000;

function reasonText(appointment: Appointment): string {
  if (appointment.status === 'cancelled') {
    return appointment.cancelReason ? `Cancelled: ${appointment.cancelReason}` : 'Cancelled';
  }
  return appointment.reason || '—';
}

// One table row: the appointment, with what the template needs worked out in advance.
export interface AppointmentRow {
  appointment: Appointment;
  when: string;
  // What the Reason column shows: the visit reason, or for a cancelled appointment why it was cancelled
  reason: string;
  // Only an upcoming booked appointment can be cancelled or moved (A-007)
  canChange: boolean;
}

// The list of appointments on the page, kept fresh, and cancelling one. The page provides it, so it lives and ends with
// the page: the polling stops when the page is left, and nothing of it survives a logout. Moving an appointment is the
// RescheduleStore's job; it reads and updates the list through find() and patch().
@Injectable()
export class AppointmentsStore {
  readonly #api = inject(ApiService);
  readonly #auth = inject(AuthService);

  readonly #appointments = signal<Appointment[]>([]);
  readonly #loading = signal(true);
  // The one error line of the page: a failed load, cancel or move shows here
  readonly #error = signal<AppError | null>(null);
  readonly #cancellingId = signal<string | null>(null);
  #loaded = false;

  readonly loading = this.#loading.asReadonly();
  readonly error = this.#error.asReadonly();
  readonly cancellingId = this.#cancellingId.asReadonly();
  // All of the user's appointments in time order (past and cancelled ones too; the status column says which is which).
  // Everywhere except the booking screen a time shows on the user's profile time zone (rule 3). Only an upcoming booked
  // appointment can be cancelled (A-007): once it has started the API refuses, so the button is not offered.
  // "Upcoming" is worked out again whenever the list changes (every poll).
  readonly rows = computed<AppointmentRow[]>(() => {
    const timezone = this.#auth.user()?.timezone ?? 'Asia/Kolkata';
    const now = Date.now();
    return [...this.#appointments()]
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((appointment) => ({
        appointment,
        when: formatWhen(appointment.startsAt, timezone),
        reason: reasonText(appointment),
        canChange: appointment.status === 'booked' && new Date(appointment.startsAt).getTime() > now,
      }));
  });

  constructor() {
    // Keep the list fresh so staff see bookings made at the front desk. A failed request only shows the error:
    // the next poll still runs, because the server may well be back by then.
    void this.load();
    interval(REFRESH_MS)
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => void this.load(true));
  }

  // The first load (and Retry) shows "Loading"; a poll is silent, so the table does not blink every 15 seconds.
  async load(silent = false): Promise<void> {
    if (!silent) {
      this.#loading.set(!this.#loaded);
      this.#error.set(null);
    }
    try {
      this.#appointments.set(await this.#api.appointments());
      this.#error.set(null);
      this.#loaded = true;
    } catch (err) {
      this.#error.set(toAppError(err));
    } finally {
      this.#loading.set(false);
    }
  }

  // true when the appointment is cancelled; on failure the error is set. Not optimistic: the list changes from the answer.
  async cancel(id: string, reason: string): Promise<boolean> {
    // The same contract the API checks with (clinicslot-shared)
    const checked = check(reasonBody, { reason });
    if (checked.error !== undefined) {
      this.#error.set({ message: checked.error, temporary: false });
      return false;
    }
    if (this.#cancellingId()) return false; // a second click while the first cancel is on its way
    this.#error.set(null);
    this.#cancellingId.set(id);
    try {
      const updated = await this.#api.cancel(id, checked.data.reason ?? '');
      this.patch(id, { status: updated.status, cancelReason: updated.cancelReason });
      return true;
    } catch (err) {
      this.#error.set({ ...toAppError(err), temporary: false }); // pressing the same button again is the retry
      return false;
    } finally {
      this.#cancellingId.set(null);
    }
  }

  // For the RescheduleStore: one appointment of the list, a change to it from the server's answer, and the page's error line
  find(id: string): Appointment | undefined {
    return this.#appointments().find((a) => a._id === id);
  }

  patch(id: string, changes: Partial<Appointment>): void {
    this.#appointments.update((list) => list.map((a) => (a._id === id ? { ...a, ...changes } : a)));
  }

  showError(error: AppError | null): void {
    this.#error.set(error);
  }
}
