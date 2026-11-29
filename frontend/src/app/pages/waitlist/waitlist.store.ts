import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import type { AppError } from '../../core/error-message';
import { toAppError } from '../../core/error-message';
import { formatDay } from '../../core/format-time';
import type { WaitlistEntry } from '../../core/models';

export interface WaitlistRow {
  entry: WaitlistEntry;
  day: string;
}

// The state of the waitlist page. The page provides it, so it ends with the page.
@Injectable()
export class WaitlistStore {
  readonly #api = inject(ApiService);

  readonly #entries = signal<WaitlistEntry[]>([]);
  readonly #loading = signal(true);
  readonly #error = signal<AppError | null>(null);
  readonly #removingId = signal<string | null>(null);

  readonly loading = this.#loading.asReadonly();
  readonly error = this.#error.asReadonly();
  readonly removingId = this.#removingId.asReadonly();
  // In the order the API sends them: earliest day first
  readonly rows = computed<WaitlistRow[]>(() => this.#entries().map((entry) => ({ entry, day: formatDay(entry.date) })));

  constructor() {
    void this.load();
  }

  // Also the Retry of the list
  async load(): Promise<void> {
    this.#loading.set(true);
    this.#error.set(null);
    try {
      this.#entries.set(await this.#api.waitlist());
    } catch (err) {
      this.#error.set(toAppError(err));
    } finally {
      this.#loading.set(false);
    }
  }

  // true when the entry is gone; not optimistic, the row goes when the server has removed it. A second click while one is on its way is ignored.
  async remove(id: string): Promise<boolean> {
    if (this.#removingId()) return false;
    this.#error.set(null);
    this.#removingId.set(id);
    try {
      await this.#api.leaveWaitlist(id);
      this.#entries.update((list) => list.filter((entry) => entry._id !== id));
      return true;
    } catch (err) {
      this.#error.set({ ...toAppError(err), temporary: false }); // pressing the same button again is the retry
      return false;
    } finally {
      this.#removingId.set(null);
    }
  }
}
