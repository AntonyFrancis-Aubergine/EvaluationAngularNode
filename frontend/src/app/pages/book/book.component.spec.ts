import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { appConfig } from '../../app.config';
import { environment } from '../../../environments/environment';
import { BookComponent } from './book.component';
import { settle } from '../../testing';

// A real-looking id, as the API sends: the booking contract checks it
const doctor = { _id: '64b64b64b64b64b64b64b64b', name: 'Dr. Test', specialty: 'General medicine', workStart: '09:00', workEnd: '17:00', slotMinutes: 30 };
const doctorsUrl = `${environment.apiUrl}/doctors`;
const availabilityUrl = `${doctorsUrl}/${doctor._id}/availability`;

const buttonWith = (page: HTMLElement, text: string) =>
  [...page.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text));

describe('BookComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    // A patient whose profile time zone is not the clinic's
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: 'p1', name: 'Asha', email: 'asha@clinic.test', role: 'patient', timezone: 'America/New_York' }),
    );
    TestBed.configureTestingModule({
      imports: [BookComponent],
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
  });

  // Opens the page and the doctor's day, and answers the free-times request with the given slots
  const openDoctor = async (slots: { time: string; startsAt: string; available: boolean }[] = []) => {
    const fixture = TestBed.createComponent(BookComponent);
    const http = TestBed.inject(HttpTestingController);
    const page: HTMLElement = fixture.nativeElement;
    await settle(fixture);
    http.expectOne((r) => r.url === doctorsUrl).flush([doctor]);
    await settle(fixture);
    buttonWith(page, 'Dr. Test')!.click();
    http.expectOne((r) => r.url === availabilityUrl).flush([{ date: '2030-01-01', slots }]);
    await settle(fixture);
    return { fixture, http, page };
  };

  // Business rule 3: the booking screen shows clinic time, whatever the user's profile time zone is.
  it('shows slot times as clinic time, not in the profile time zone', async () => {
    const { page } = await openDoctor([{ time: '10:00', startsAt: '2030-01-01T04:30:00.000Z', available: true }]);

    expect(page.textContent).toContain('Times are clinic time');
    expect(buttonWith(page, '10:00')).toBeDefined();
  });

  // Business rule 6: a patient cannot book more than 30 days ahead, so the date picker stops there (clinic days).
  const clinicDayPlus30 = () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const day = new Date(`${today}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + 30);
    return day.toISOString().slice(0, 10);
  };
  const dateInputFor = async (role: string) => {
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: 'u1', name: 'Test', email: 'u@clinic.test', role, timezone: 'Asia/Kolkata' }),
    );
    const { page } = await openDoctor();
    return page.querySelector<HTMLInputElement>('#date')!;
  };

  it('stops a patient from picking a date more than 30 days ahead', async () => {
    expect((await dateInputFor('patient')).max).toBe(clinicDayPlus30());
  });

  // Guard: staff have no limit, so their picker has no maximum (passed before the fix too).
  it('lets staff pick any later date', async () => {
    expect((await dateInputFor('receptionist')).max).toBe('');
  });

  it('chooses a slot, books it with the clinic date and time, and opens the appointments', async () => {
    const { fixture, http, page } = await openDoctor([{ time: '10:00', startsAt: '2030-01-01T04:30:00.000Z', available: true }]);
    expect(buttonWith(page, 'Book appointment')!.disabled).toBe(true); // no slot chosen yet

    buttonWith(page, '10:00')!.click();
    await settle(fixture);
    const reason = page.querySelector<HTMLTextAreaElement>('#reason')!;
    reason.value = 'Check-up';
    reason.dispatchEvent(new Event('input'));
    buttonWith(page, 'Book appointment')!.click();

    const post = http.expectOne((r) => r.method === 'POST' && r.url === `${environment.apiUrl}/appointments`);
    expect(post.request.body).toMatchObject({ doctorId: doctor._id, time: '10:00', reason: 'Check-up' });
  });

  // Skill rule: a temporary failure (no connection, 5xx) offers Retry, and Retry asks again for the same thing.
  describe('retry', () => {
    const doctorsUrl = `${environment.apiUrl}/doctors`;
    const availability = (r: { url: string }) => r.url === `${doctorsUrl}/${doctor._id}/availability`;
    const buttonWith = (page: HTMLElement, text: string) =>
      [...page.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text));
    afterEach(() => vi.useRealTimers());

    const open = async () => {
      vi.useFakeTimers();
      const fixture = TestBed.createComponent(BookComponent);
      const http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(250); // the doctor search waits for a quiet moment before it asks
      return { fixture, http, page: fixture.nativeElement as HTMLElement };
    };
    const settle = async (fixture: { detectChanges(): void }) => {
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
    };

    it('offers Retry when the doctors cannot be loaded, and Retry loads them again', async () => {
      const { fixture, http, page } = await open();
      http.expectOne((r) => r.url === doctorsUrl).flush('down', { status: 500, statusText: 'Server Error' });
      await settle(fixture);
      expect(buttonWith(page, 'Retry')).toBeDefined();

      buttonWith(page, 'Retry')!.click();
      http.expectOne((r) => r.url === doctorsUrl).flush([doctor]);
      await settle(fixture);

      expect(page.textContent).toContain('Dr. Test');
      expect(page.querySelector('[role="alert"]')).toBeNull();
    });

    it('offers Retry when the free times cannot be loaded, and Retry loads them again', async () => {
      const { fixture, http, page } = await open();
      http.expectOne((r) => r.url === doctorsUrl).flush([doctor]);
      await settle(fixture);
      buttonWith(page, 'Dr. Test')!.click();
      http.expectOne(availability).flush('down', { status: 503, statusText: 'Unavailable' });
      await settle(fixture);
      expect(buttonWith(page, 'Retry')).toBeDefined();

      buttonWith(page, 'Retry')!.click();
      http
        .expectOne(availability)
        .flush([{ date: '2030-01-01', slots: [{ time: '10:00', startsAt: '2030-01-01T04:30:00.000Z', available: true }] }]);
      await settle(fixture);

      expect(buttonWith(page, '10:00')).toBeDefined();
      expect(page.querySelector('[role="alert"]')).toBeNull();
    });

    it('offers no Retry for a permanent failure', async () => {
      const { fixture, http, page } = await open();
      http.expectOne((r) => r.url === doctorsUrl).flush([doctor]);
      await settle(fixture);
      buttonWith(page, 'Dr. Test')!.click();
      http
        .expectOne(availability)
        .flush({ error: { code: 'VALIDATION', message: 'That date is outside the booking window.' } }, { status: 400, statusText: 'Bad Request' });
      await settle(fixture);

      expect(page.querySelector('[role="alert"]')?.textContent).toContain('booking window');
      expect(buttonWith(page, 'Retry')).toBeUndefined();
    });
  });
});
