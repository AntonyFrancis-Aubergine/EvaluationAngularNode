import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { interval, startWith, switchMap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/error-message';
import { formatWhen } from '../../core/format-time';
import type { Appointment } from '../../core/models';
import { check, reasonBody } from '../../../../../shared/contracts';

const REFRESH_MS = 15000;

@Component({
  selector: 'app-appointments',
  imports: [FormsModule, RouterLink],
  template: `
    <h1>{{ auth.isStaff() ? 'All appointments' : 'My appointments' }}</h1>

    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }

    @if (loading()) {
      <p class="hint">Loading appointments…</p>
    } @else {
      <table>
        <thead>
          <tr>
            <th scope="col">When</th>
            <th scope="col">Doctor</th>
            @if (auth.isStaff()) {
              <th scope="col">Patient</th>
            }
            <th scope="col">Status</th>
            <th scope="col"><span class="visually-hidden">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          @for (a of upcoming(); track a._id) {
            <tr [class.muted]="a.status !== 'booked'">
              <td>{{ when(a) }}</td>
              <td>{{ a.doctor.name }}<br /><small>{{ a.doctor.specialty }}</small></td>
              @if (auth.isStaff()) {
                <td>{{ a.patient.name }}</td>
              }
              <td>{{ a.status }}</td>
              <td>
                <!-- FIXME(frontend): Cancel is offered even after the appointment has started, which the API refuses -->
                @if (a.status === 'booked') {
                  <div class="actions">
                  @if (cancelling() === a._id) {
                    <input aria-label="Reason for cancelling" placeholder="Reason (optional)" [(ngModel)]="cancelReason" />
                    <button type="button" class="danger" (click)="confirmCancel(a)">Cancel appointment</button>
                    <button type="button" class="link" (click)="cancelling.set(null)">Keep it</button>
                  } @else {
                    <button type="button" class="secondary" (click)="startCancel(a)">Cancel…</button>
                  }
                  </div>
                }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="5" class="hint">No appointments yet. <a routerLink="/book">Book one</a>.</td></tr>
          }
        </tbody>
      </table>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: `
    table { width: 100%; border-collapse: collapse; background: var(--surface); border: 1px solid var(--line); }
    th, td { text-align: left; padding: 0.6rem 0.75rem; border-bottom: 1px solid var(--line); vertical-align: top; }
    th { font-weight: 600; font-size: 0.85rem; color: var(--muted); }
    tr.muted td { color: var(--muted); }
    .actions { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
    .actions input { width: 12rem; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  `,
})
export class AppointmentsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);

  readonly appointments = signal<Appointment[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly cancelling = signal<string | null>(null);
  readonly upcoming = computed(() =>
    [...this.appointments()].sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  );
  cancelReason = '';

  ngOnInit(): void {
    // Keep the list fresh so staff see bookings made at the front desk
    // FIXME(frontend): never unsubscribed, so it keeps polling after you leave the page, and one failed request ends the polling for good
    interval(REFRESH_MS)
      .pipe(
        startWith(0),
        switchMap(() => this.api.appointments()),
      )
      .subscribe({
        next: (list) => {
          this.appointments.set(list);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(errorMessage(err));
          this.loading.set(false);
        },
      });
  }

  // Everywhere except the booking screen, a time shows on the user's profile time zone (rule 3)
  when(a: Appointment): string {
    return formatWhen(a.startsAt, this.auth.user()?.timezone ?? 'Asia/Kolkata');
  }

  startCancel(a: Appointment): void {
    this.cancelReason = '';
    this.cancelling.set(a._id);
  }

  // FIXME(frontend): nothing stops a second click while the first cancel is still being sent
  confirmCancel(a: Appointment): void {
    // The same contract the API checks with (shared/contracts.ts)
    const checked = check(reasonBody, { reason: this.cancelReason });
    if (checked.error !== undefined) {
      this.error.set(checked.error);
      return;
    }
    this.error.set('');
    this.api.cancel(a._id, checked.data.reason ?? '').subscribe({
      next: (updated) => {
        this.appointments.update((list) => list.map((x) => (x._id === a._id ? { ...x, status: updated.status } : x)));
        this.cancelling.set(null);
      },
      error: (err) => this.error.set(errorMessage(err)),
    });
  }
}
