import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, from, switchMap } from 'rxjs';
import { PATIENT_WINDOW_DAYS, check, rescheduleBody } from 'clinicslot-shared';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import type { AppError } from '../../core/error-message';
import { attempt } from '../../core/error-message';
import { clinicDayPlus, clinicToday } from '../../core/format-time';
import type { Slot } from '../../core/models';
import { AppointmentsStore } from './appointments.store';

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

// Moving an appointment: the open panel, the free times of the day picked, the chosen time, and the move itself. The page
// provides it next to the AppointmentsStore, whose list it reads and updates.
@Injectable()
export class RescheduleStore {
  readonly #api = inject(ApiService);
  readonly #auth = inject(AuthService);
  readonly #appointments = inject(AppointmentsStore);

  readonly #reschedulingId = signal<string | null>(null);
  readonly #slots = signal<Slot[]>([]);
  readonly #slotsLoading = signal(false);
  readonly #slotsError = signal<AppError | null>(null);
  readonly #slot = signal<Slot | null>(null);
  readonly #movingId = signal<string | null>(null);
  #date = '';

  // Only the answer for the latest date asked is used (switchMap drops an earlier one), so a late answer cannot show
  // the free times of another day.
  readonly #slotRequests$ = new Subject<{ doctorId: string; date: string }>();

  // The panel for the appointment being rescheduled, or null when none is open. A patient can move one up to
  // 30 clinic days ahead (rule 6); staff have no limit.
  readonly view = computed<RescheduleView | null>(() => {
    const id = this.#reschedulingId();
    const appointment = id ? this.#appointments.find(id) : undefined;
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
    this.#slotRequests$
      .pipe(
        switchMap(({ doctorId, date }) => from(attempt(this.#api.availability(doctorId, date)))),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((result) => {
        this.#slots.set('data' in result ? (result.data[0]?.slots ?? []) : []);
        this.#slotsError.set('error' in result ? result.error : null);
        this.#slotsLoading.set(false);
      });
  }

  open(id: string): void {
    this.#appointments.showError(null);
    this.#reschedulingId.set(id);
    this.#date = '';
    this.#slots.set([]);
    this.#slot.set(null);
    this.#slotsError.set(null);
    this.#slotsLoading.set(false);
  }

  close(): void {
    this.#reschedulingId.set(null);
    this.#appointments.showError(null);
  }

  // The free times of the appointment's own doctor on that day. Also the Retry of the free times.
  // No date: nothing to show, and no old slot stays chosen.
  loadSlots(date: string): void {
    this.#date = date;
    this.#slot.set(null);
    this.#slotsError.set(null);
    const id = this.#reschedulingId();
    const appointment = id ? this.#appointments.find(id) : undefined;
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
      this.#appointments.showError({ message: checked.error, temporary: false });
      return false;
    }
    this.#appointments.showError(null);
    this.#movingId.set(id);
    const result = await attempt(this.#api.reschedule(id, checked.data));
    this.#movingId.set(null);
    if ('data' in result) {
      const { startsAt, endsAt } = result.data;
      this.#appointments.patch(id, { startsAt, endsAt });
      this.#reschedulingId.set(null);
      return true;
    }
    this.loadSlots(this.#date);
    this.#appointments.showError({ ...result.error, temporary: false }); // pressing Move again is the retry
    return false;
  }
}
