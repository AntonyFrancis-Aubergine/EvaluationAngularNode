import type { OnInit } from '@angular/core';
import { Component, DestroyRef, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { EMPTY, Subject, catchError, debounceTime, distinctUntilChanged, startWith, switchMap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/error-message';
import type { Doctor, Slot, User } from '../../core/models';
import { PATIENT_WINDOW_DAYS, bookBody, check } from 'clinicslot-shared';

function clinicToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function clinicDayPlus(days: number): string {
  const day = new Date(`${clinicToday()}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

@Component({
  selector: 'app-book',
  imports: [FormsModule],
  template: `
    <h1>Book an appointment</h1>

    @if (auth.isStaff()) {
      <div class="field">
        <label for="patient">Patient</label>
        <select id="patient" [(ngModel)]="patientId">
          <option value="" disabled>Choose a patient</option>
          @for (p of patients(); track p._id) {
            <option [value]="p._id">{{ p.name }} ({{ p.email }})</option>
          }
        </select>
      </div>
    }

    <div class="field">
      <label for="search">Find a doctor</label>
      <input id="search" type="search" placeholder="Search by name" (input)="search$.next($any($event.target).value)" />
    </div>

    <ul class="doctors">
      @for (d of doctors(); track d._id) {
        <li>
          <button type="button" class="doctor" [class.chosen]="doctor()?._id === d._id" (click)="pickDoctor(d)">
            <strong>{{ d.name }}</strong>
            <span>{{ d.specialty }} · {{ d.workStart }}–{{ d.workEnd }}</span>
          </button>
        </li>
      } @empty {
        <li class="hint">No doctors match that search.</li>
      }
    </ul>

    @if (doctor(); as d) {
      <section class="panel">
        <div class="field date">
          <label for="date">Date</label>
          <input id="date" type="date" [min]="today" [attr.max]="maxDate" [(ngModel)]="date" (ngModelChange)="loadSlots()" />
        </div>
        <p class="hint">Times are clinic time (India Standard Time).</p>

        @if (loadingSlots()) {
          <p class="hint">Loading free times…</p>
        } @else {
          <div class="slots" role="group" aria-label="Available times">
            @for (s of slots(); track s.startsAt) {
              <button type="button" class="slot" [class.chosen]="slot()?.startsAt === s.startsAt" [disabled]="!s.available" (click)="slot.set(s)">
                {{ s.time }}
              </button>
            } @empty {
              <p class="hint">{{ d.name }} has no times on this day.</p>
            }
          </div>
        }

        <div class="field">
          <label for="reason">Reason for visit (optional)</label>
          <textarea id="reason" rows="2" maxlength="500" [(ngModel)]="reason"></textarea>
        </div>

        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
        <button type="button" [disabled]="!slot() || saving() || (auth.isStaff() && !patientId)" (click)="book()">
          {{ saving() ? 'Booking…' : 'Book appointment' }}
        </button>
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: `
    .doctors { list-style: none; padding: 0; margin: 0 0 1.5rem; display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.75rem; }
    .doctor { width: 100%; text-align: left; background: var(--surface); color: var(--ink); border: 1px solid var(--line); display: flex; flex-direction: column; }
    .doctor span { color: var(--muted); font-size: 0.85rem; }
    .doctor.chosen { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
    .date { max-width: 220px; }
    .slots { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1.25rem; }
    .slot { background: var(--surface); color: var(--ink); border-color: var(--line); min-width: 5rem; }
    .slot:disabled { background: var(--taken); text-decoration: line-through; }
    .slot.chosen { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  `,
})
export class BookComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthService);

  readonly today = clinicToday();
  // A patient can book up to 30 clinic days ahead (rule 6); staff have no limit, so their picker has no maximum.
  readonly maxDate = this.auth.isStaff() ? null : clinicDayPlus(PATIENT_WINDOW_DAYS);
  readonly search$ = new Subject<string>();
  private readonly slotRequests$ = new Subject<{ doctorId: string; date: string }>();
  readonly doctors = signal<Doctor[]>([]);
  readonly patients = signal<Pick<User, '_id' | 'name' | 'email'>[]>([]);
  readonly doctor = signal<Doctor | null>(null);
  readonly slots = signal<Slot[]>([]);
  readonly slot = signal<Slot | null>(null);
  readonly loadingSlots = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');

  date = this.today;
  reason = '';
  patientId = '';

  ngOnInit(): void {
    // FIXME(frontend refactor): the doctors, the patients and the free times show an error with no Retry, even for a temporary failure.
    // Only the answer for the latest request is used: switchMap drops an earlier one, so a late answer for another
    // doctor or date can never replace the slots that are on screen. Nothing can call loadSlots() before this runs.
    this.slotRequests$
      .pipe(
        switchMap(({ doctorId, date }) =>
          this.api.availability(doctorId, date).pipe(
            catchError((err) => {
              this.error.set(errorMessage(err));
              this.loadingSlots.set(false);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([day]) => {
        this.slots.set(day?.slots ?? []);
        this.loadingSlots.set(false);
      });

    this.search$
      .pipe(
        startWith(''),
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((q) => this.api.doctors(q)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ next: (list) => this.doctors.set(list), error: (err) => this.error.set(errorMessage(err)) });

    if (this.auth.isStaff()) {
      this.api.patients().subscribe({
        next: (list) => this.patients.set(list),
        error: (err) => this.error.set(errorMessage(err)),
      });
    }
  }

  pickDoctor(d: Doctor): void {
    this.doctor.set(d);
    this.loadSlots();
  }

  loadSlots(): void {
    const d = this.doctor();
    this.slot.set(null);
    this.error.set('');
    if (!d || !this.date) {
      // No doctor or no date: nothing to show, and no old slot stays chosen
      this.slots.set([]);
      this.loadingSlots.set(false);
      return;
    }
    this.loadingSlots.set(true);
    this.slotRequests$.next({ doctorId: d._id, date: this.date });
  }

  book(): void {
    const d = this.doctor();
    const s = this.slot();
    if (!d || !s) return;
    // The same contract the API checks with (clinicslot-shared), so a bad booking is stopped here with the same message.
    const checked = check(bookBody, {
      doctorId: d._id,
      date: this.date,
      time: s.time,
      reason: this.reason,
      patientId: this.auth.isStaff() && this.patientId ? this.patientId : undefined,
    });
    if (checked.error !== undefined) {
      this.error.set(checked.error);
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.api
      .book(checked.data)
      .subscribe({
        next: () => this.router.navigate(['/appointments']),
        error: (err) => {
          this.error.set(errorMessage(err));
          this.saving.set(false);
          this.loadSlots();
        },
      });
  }
}
