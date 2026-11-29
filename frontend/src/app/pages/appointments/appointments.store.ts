import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, from, interval, switchMap } from 'rxjs';
import { PATIENT_WINDOW_DAYS, check, reasonBody, rescheduleBody } from 'clinicslot-shared';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import type { AppError } from '../../core/error-message';
import { attempt, toAppError } from '../../core/error-message';
import { clinicDayPlus, clinicToday, formatWhen } from '../../core/format-time';
import type { Appointment, Slot } from '../../core/models';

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

// The open "Reschedule" panel: which appointment, the free times of the chosen day, and what is on its way.
export interface RescheduleView {
  id: string;
  doctorName: string;
  minDate: string;
  maxDate: string | null;
  slots: Slot[];
  slotsLoading: boolean;
  slotsError: AppError | null;
  chosenTime: string | null; // startsAt of the chosen slot
  sending: boolean;
}

// The state of the appointments page. The page provides it, so it lives and ends with the page:
// the polling stops when the page is left, and nothing of it survives a logout.
@Injectable()
export class AppointmentsStore {
  readonly #api = inject(ApiService);
  readonly #auth = inject(AuthService);

  readonly #appointments = signal<Appointment[]>([]);
  readonly #loading = signal(true);
  readonly #error = signal<AppError | null>(null);
  readonly #cancellingId = signal<string | null>(null);
  readonly #reschedulingId = signal<string | null>(null);
  readonly #slots = signal<Slot[]>([]);
  readonly #slotsLoading = signal(false);
  readonly #slotsError = signal<AppError | null>(null);
  readonly #slot = signal<Slot | null>(null);
  readonly #movingId = signal<string | null>(null);
  #date = '';
  #loaded = false;

  // Only the answer for the latest date asked is used (switchMap drops an earlier one), so a late answer cannot show
  // the free times of another day.
  readonly #slotRequests$ = new Subject<{ doctorId: string; date: string }>();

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
  // The panel for the appointment being rescheduled, or null when none is open. A patient can move one up to
  // 30 clinic days ahead (rule 6); staff have no limit.
  readonly reschedule = computed<RescheduleView | null>(() => {
    const id = this.#reschedulingId();
    const appointment = this.#appointments().find((a) => a._id === id);
    if (!id || !appointment) return null;
    return {
      id,
      doctorName: appointment.doctor.name,
      minDate: clinicToday(),
      maxDate: this.#auth.isStaff() ? null : clinicDayPlus(PATIENT_WINDOW_DAYS),
      slots: this.#slots(),
      slotsLoading: this.#slotsLoading(),
      slotsError: this.#slotsError(),
      chosenTime: this.#slot()?.startsAt ?? null,
      sending: this.#movingId() === id,
    };
  });

  constructor() {
    // Keep the list fresh so staff see bookings made at the front desk. A failed request only shows the error:
    // the next poll still runs, because the server may well be back by then.
    const destroyRef = inject(DestroyRef);
    void this.load();
    interval(REFRESH_MS)
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe(() => void this.load(true));
    this.#slotRequests$
      .pipe(
        switchMap(({ doctorId, date }) => from(attempt(this.#api.availability(doctorId, date)))),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((result) => {
        this.#slots.set('data' in result ? (result.data[0]?.slots ?? []) : []);
        this.#slotsError.set('error' in result ? result.error : null);
        this.#slotsLoading.set(false);
      });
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
      this.#appointments.update((list) => list.map((x) => (x._id === id ? { ...x, status: updated.status, cancelReason: updated.cancelReason } : x)));
      return true;
    } catch (err) {
      this.#error.set({ ...toAppError(err), temporary: false }); // pressing the same button again is the retry
      return false;
    } finally {
      this.#cancellingId.set(null);
    }
  }

  openReschedule(id: string): void {
    this.#error.set(null);
    this.#reschedulingId.set(id);
    this.#date = '';
    this.#slots.set([]);
    this.#slot.set(null);
    this.#slotsError.set(null);
    this.#slotsLoading.set(false);
  }

  closeReschedule(): void {
    this.#reschedulingId.set(null);
    this.#error.set(null);
  }

  // The free times of the appointment's own doctor on that day. Also the Retry of the free times.
  // No date: nothing to show, and no old slot stays chosen.
  loadSlots(date: string): void {
    this.#date = date;
    this.#slot.set(null);
    this.#slotsError.set(null);
    const appointment = this.#appointments().find((a) => a._id === this.#reschedulingId());
    if (!appointment || !date) {
      this.#slots.set([]);
      this.#slotsLoading.set(false);
      return;
    }
    this.#slotsLoading.set(true);
    this.#slotRequests$.next({ doctorId: appointment.doctor._id, date });
  }

  retrySlots(): void {
    this.loadSlots(this.#date);
  }

  chooseSlot(slot: Slot): void {
    this.#slot.set(slot);
  }

  // true when the appointment has moved; on failure the error is set and the free times are loaded again, so the
  // slot that was just taken shows as taken. Not optimistic: a slot is contested, so nothing changes until the
  // server has answered, and the appointment keeps its time until then (and after a failure).
  async move(): Promise<boolean> {
    const id = this.#reschedulingId();
    const slot = this.#slot();
    if (!id || !slot || this.#movingId()) return false; // nothing chosen, or a move is already on its way
    // The same contract the API checks with (clinicslot-shared)
    const checked = check(rescheduleBody, { date: this.#date, time: slot.time });
    if (checked.error !== undefined) {
      this.#error.set({ message: checked.error, temporary: false });
      return false;
    }
    this.#error.set(null);
    this.#movingId.set(id);
    const result = await attempt(this.#api.reschedule(id, checked.data));
    this.#movingId.set(null);
    if ('data' in result) {
      const { startsAt, endsAt } = result.data;
      this.#appointments.update((list) => list.map((x) => (x._id === id ? { ...x, startsAt, endsAt } : x)));
      this.#reschedulingId.set(null);
      return true;
    }
    this.loadSlots(this.#date);
    this.#error.set({ ...result.error, temporary: false }); // pressing Move again is the retry
    return false;
  }
}
