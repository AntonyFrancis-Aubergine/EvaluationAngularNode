import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { EMPTY, distinctUntilChanged, from, map, switchMap, tap, timer } from 'rxjs';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import type { AppError } from './error-message';
import { attempt } from './error-message';
import { formatWhen } from './format-time';
import type { AppNotification } from './models';

const POLL_MS = 30000;

export interface NotificationRow extends AppNotification {
  when: string;
}

// The patient's notifications, for the bell in the header. Unlike the page stores this one lives as long as the app,
// because the header is on every page (D-030); it follows the session instead: it starts for a logged-in patient and
// forgets everything, and stops asking, as soon as nobody (or a staff member) is logged in.
// The unread count is polled (D-029); the list is loaded when the bell is opened.
@Injectable({ providedIn: 'root' })
export class NotificationsStore {
  readonly #api = inject(ApiService);
  readonly #auth = inject(AuthService);

  readonly #count = signal(0);
  readonly #items = signal<AppNotification[]>([]);
  readonly #loading = signal(false);
  readonly #error = signal<AppError | null>(null);
  readonly #markingId = signal<string | null>(null);
  readonly #markingAll = signal(false);

  readonly count = this.#count.asReadonly();
  readonly loading = this.#loading.asReadonly();
  readonly error = this.#error.asReadonly();
  readonly markingId = this.#markingId.asReadonly();
  readonly markingAll = this.#markingAll.asReadonly();
  // Newest first, as the API sends them, each with its time on the profile time zone (rule 3)
  readonly rows = computed<NotificationRow[]>(() => {
    const timezone = this.#auth.user()?.timezone ?? 'Asia/Kolkata';
    return this.#items().map((n) => ({ ...n, when: formatWhen(n.createdAt, timezone) }));
  });

  constructor() {
    // One stream for the whole session: a new patient starts a 30-second poll, anyone else (or nobody) stops it.
    // switchMap drops the request still on its way when the session changes, so a late answer for the person who
    // logged out can never show on the next person's bell.
    toObservable(this.#auth.user)
      .pipe(
        map((user) => (user?.role === 'patient' ? user._id : null)),
        distinctUntilChanged(),
        tap(() => this.#reset()),
        switchMap((patientId) =>
          patientId
            ? timer(0, POLL_MS).pipe(switchMap(() => from(attempt(this.#api.unreadNotifications()))))
            : EMPTY,
        ),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      // A failed poll keeps the last number: the next one is 30 seconds away, and the header is no place for an error
      .subscribe((result) => {
        if ('data' in result) this.#count.set(result.data.count);
      });
  }

  // Also the Retry of the list. The count is taken from the list, which is the more recent answer.
  async load(): Promise<void> {
    this.#loading.set(true);
    this.#error.set(null);
    const result = await attempt(this.#api.notifications());
    this.#loading.set(false);
    if ('error' in result) {
      this.#error.set(result.error);
      return;
    }
    this.#items.set(result.data);
    this.#count.set(result.data.filter((n) => !n.read).length);
  }

  // true when it is marked; not optimistic, the list changes from the answer. A second click while one is on its way is ignored.
  async markRead(id: string): Promise<boolean> {
    if (this.#markingId() || this.#markingAll()) return false;
    this.#error.set(null);
    this.#markingId.set(id);
    const result = await attempt(this.#api.markNotificationRead(id));
    this.#markingId.set(null);
    if ('error' in result) {
      this.#error.set({ ...result.error, temporary: false }); // pressing the same button again is the retry
      return false;
    }
    const wasUnread = this.#items().some((n) => n._id === id && !n.read);
    this.#items.update((list) => list.map((n) => (n._id === id ? { ...n, read: result.data.read } : n)));
    if (wasUnread) this.#count.update((count) => Math.max(0, count - 1));
    return true;
  }

  async markAllRead(): Promise<boolean> {
    if (this.#markingId() || this.#markingAll()) return false;
    this.#error.set(null);
    this.#markingAll.set(true);
    const result = await attempt(this.#api.markAllNotificationsRead());
    this.#markingAll.set(false);
    if ('error' in result) {
      this.#error.set({ ...result.error, temporary: false });
      return false;
    }
    this.#items.update((list) => list.map((n) => ({ ...n, read: true })));
    this.#count.set(0);
    return true;
  }

  // Nothing of one session may be seen in the next (the case D-025 said would need a reset).
  #reset(): void {
    this.#count.set(0);
    this.#items.set([]);
    this.#loading.set(false);
    this.#error.set(null);
    this.#markingId.set(null);
    this.#markingAll.set(false);
  }
}
