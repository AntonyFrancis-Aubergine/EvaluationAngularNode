import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, distinctUntilChanged, from, switchMap } from 'rxjs';
import { PATIENT_WINDOW_DAYS, bookBody, check, waitlistBody } from 'clinicslot-shared';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import type { AppError } from '../../core/error-message';
import { attempt } from '../../core/error-message';
import { clinicDayPlus } from '../../core/format-time';
import type { Doctor, Slot, User } from '../../core/models';

type Patient = Pick<User, '_id' | 'name' | 'email'>;

// The state of the booking page: the doctors, the free times of the chosen doctor and day, and the booking itself.
// The page provides it, so it ends with the page.
@Injectable()
export class BookStore {
  readonly #api = inject(ApiService);
  readonly #auth = inject(AuthService);

  readonly #doctors = signal<Doctor[]>([]);
  readonly #doctorsError = signal<AppError | null>(null);
  readonly #patients = signal<Patient[]>([]);
  readonly #patientsError = signal<AppError | null>(null);
  readonly #doctor = signal<Doctor | null>(null);
  readonly #slots = signal<Slot[]>([]);
  readonly #slotsLoading = signal(false);
  readonly #slotsError = signal<AppError | null>(null);
  readonly #slot = signal<Slot | null>(null);
  readonly #saving = signal(false);
  readonly #joining = signal(false);
  readonly #date = signal(''); // the day the free times are for, as the page last asked for it
  readonly #bookError = signal<AppError | null>(null);

  readonly doctors = this.#doctors.asReadonly();
  readonly doctorsError = this.#doctorsError.asReadonly();
  readonly patients = this.#patients.asReadonly();
  readonly patientsError = this.#patientsError.asReadonly();
  readonly doctor = this.#doctor.asReadonly();
  readonly slots = this.#slots.asReadonly();
  readonly slotsLoading = this.#slotsLoading.asReadonly();
  readonly slotsError = this.#slotsError.asReadonly();
  readonly slot = this.#slot.asReadonly();
  readonly saving = this.#saving.asReadonly();
  readonly joining = this.#joining.asReadonly();
  // The waitlist is offered when the day still has times to come and every one of them is taken. Not when the doctor has no times
  // that day, not when every time has already started (the day is over: nothing can be freed), not for a day beyond the 30 days a
  // patient can book, and not to staff, who cannot join. The API accepts a join on a day with free times (A-010); that "full day"
  // is the screen's rule. The clock is read when the free times load or change; it does not tick.
  readonly canJoinWaitlist = computed(() => {
    const now = Date.now();
    const toCome = this.#slots().filter((slot) => Date.parse(slot.startsAt) > now);
    return (
      !this.#auth.isStaff() &&
      !!this.#doctor() &&
      !this.#slotsLoading() &&
      !this.#slotsError() &&
      this.#date() <= clinicDayPlus(PATIENT_WINDOW_DAYS) &&
      toCome.length > 0 &&
      toCome.every((slot) => !slot.available)
    );
  });
  readonly bookError = this.#bookError.asReadonly();

  // Two real streams. The search waits for a quiet moment before it asks. Only the answer for the latest request is used
  // (switchMap drops an earlier one), so a late answer for another doctor, date or search can never replace what is on screen.
  readonly #search$ = new Subject<string>();
  readonly #doctorRequests$ = new Subject<string>();
  readonly #slotRequests$ = new Subject<{ doctorId: string; date: string }>();
  #query = '';

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.#search$
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(destroyRef))
      .subscribe((q) => this.#doctorRequests$.next(q));
    this.#doctorRequests$
      .pipe(
        switchMap((q) => from(attempt(this.#api.doctors(q)))),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((result) => {
        if ('data' in result) this.#doctors.set(result.data);
        this.#doctorsError.set('error' in result ? result.error : null);
      });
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

    this.#doctorRequests$.next('');
    if (this.#auth.isStaff()) void this.loadPatients();
  }

  search(q: string): void {
    this.#query = q;
    this.#search$.next(q);
  }

  retryDoctors(): void {
    this.#doctorRequests$.next(this.#query);
  }

  async loadPatients(): Promise<void> {
    this.#patientsError.set(null);
    const result = await attempt(this.#api.patients());
    if ('data' in result) this.#patients.set(result.data);
    else this.#patientsError.set(result.error);
  }

  pickDoctor(doctor: Doctor, date: string): void {
    this.#doctor.set(doctor);
    this.loadSlots(date);
  }

  // Also the Retry of the free times. No doctor or no date: nothing to show, and no old slot stays chosen.
  loadSlots(date: string): void {
    const doctor = this.#doctor();
    this.#date.set(date);
    this.#slot.set(null);
    this.#slotsError.set(null);
    this.#bookError.set(null);
    if (!doctor || !date) {
      this.#slots.set([]);
      this.#slotsLoading.set(false);
      return;
    }
    this.#slotsLoading.set(true);
    this.#slotRequests$.next({ doctorId: doctor._id, date });
  }

  chooseSlot(slot: Slot): void {
    this.#slot.set(slot);
  }

  // true when the appointment is booked; on failure the error is set and the free times are loaded again.
  // Not optimistic: a slot is contested, so nothing changes until the server has answered.
  async book(form: { date: string; reason: string; patientId: string }): Promise<boolean> {
    const doctor = this.#doctor();
    const slot = this.#slot();
    if (!doctor || !slot) return false;
    // The same contract the API checks with (clinicslot-shared), so a bad booking is stopped here with the same message.
    const checked = check(bookBody, {
      doctorId: doctor._id,
      date: form.date,
      time: slot.time,
      reason: form.reason,
      patientId: this.#auth.isStaff() && form.patientId ? form.patientId : undefined,
    });
    if (checked.error !== undefined) {
      this.#bookError.set({ message: checked.error, temporary: false });
      return false;
    }
    this.#saving.set(true);
    this.#bookError.set(null);
    const result = await attempt(this.#api.book(checked.data));
    this.#saving.set(false);
    if ('data' in result) return true;
    this.loadSlots(form.date); // the slot may have been taken: show what is free now (this also clears the old error)
    this.#bookError.set({ ...result.error, temporary: false }); // pressing Book again is the retry
    return false;
  }

  // true when the patient is on the waitlist for the chosen doctor and day; on failure the error is set (a second join of the
  // same day says so). A second click while one is on its way is ignored.
  async joinWaitlist(date: string): Promise<boolean> {
    const doctor = this.#doctor();
    if (!doctor || this.#joining()) return false;
    const checked = check(waitlistBody, { doctorId: doctor._id, date });
    if (checked.error !== undefined) {
      this.#bookError.set({ message: checked.error, temporary: false });
      return false;
    }
    this.#joining.set(true);
    this.#bookError.set(null);
    const result = await attempt(this.#api.joinWaitlist(checked.data));
    this.#joining.set(false);
    if ('data' in result) return true;
    this.#bookError.set({ ...result.error, temporary: false }); // pressing the same button again is the retry
    return false;
  }
}
