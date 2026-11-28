import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { appConfig } from '../../app.config';
import { environment } from '../../../environments/environment';
import { BookComponent } from './book.component';

const doctor = { _id: 'd1', name: 'Dr. Test', specialty: 'General medicine', workStart: '09:00', workEnd: '17:00', slotMinutes: 30 };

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

  // Business rule 3: the booking screen shows clinic time, whatever the user's profile time zone is.
  it('shows slot times as clinic time, not in the profile time zone', async () => {
    const fixture = TestBed.createComponent(BookComponent);
    const http = TestBed.inject(HttpTestingController);
    const page: HTMLElement = fixture.nativeElement;
    fixture.detectChanges(); // the page is shown (ngOnInit has run) before anyone clicks

    fixture.componentInstance.pickDoctor(doctor);
    http
      .expectOne((r) => r.url === `${environment.apiUrl}/doctors/d1/availability`)
      .flush([{ date: '2030-01-01', slots: [{ time: '10:00', startsAt: '2030-01-01T04:30:00.000Z', available: true }] }]);
    await fixture.whenStable();

    expect(page.textContent).toContain('Times are clinic time');
    expect(page.querySelector('button.slot')!.textContent!.trim()).toBe('10:00');
  });

  // Business rule 6: a patient cannot book more than 30 days ahead, so the date picker stops there (clinic days).
  const clinicDayPlus30 = () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const day = new Date(`${today}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + 30);
    return day.toISOString().slice(0, 10);
  };
  const openWithDoctor = async (role: string) => {
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: 'u1', name: 'Test', email: 'u@clinic.test', role, timezone: 'Asia/Kolkata' }),
    );
    const fixture = TestBed.createComponent(BookComponent);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    fixture.componentInstance.pickDoctor(doctor);
    http
      .expectOne((r) => r.url === `${environment.apiUrl}/doctors/d1/availability`)
      .flush([{ date: '2030-01-01', slots: [] }]);
    await fixture.whenStable();
    return fixture.nativeElement.querySelector('#date') as HTMLInputElement;
  };

  it('stops a patient from picking a date more than 30 days ahead', async () => {
    const input = await openWithDoctor('patient');

    expect(input.max).toBe(clinicDayPlus30());
  });

  // Guard: staff have no limit, so their picker has no maximum (passed before the fix too).
  it('lets staff pick any later date', async () => {
    const input = await openWithDoctor('receptionist');

    expect(input.max).toBe('');
  });

  // The Angular app checks a booking with the same contract as the API (clinicslot-shared) before it sends anything.
  it('does not send a booking whose date is empty, and says why', async () => {
    const fixture = TestBed.createComponent(BookComponent);
    const http = TestBed.inject(HttpTestingController);
    const component = fixture.componentInstance;
    component.doctor.set({ ...doctor, _id: '64b64b64b64b64b64b64b64b' }); // a real-looking id, as the API sends
    component.slot.set({ time: '10:00', startsAt: '2030-01-01T04:30:00.000Z', available: true });
    component.date = '';

    component.book();
    await fixture.whenStable();

    http.expectNone((r) => r.method === 'POST' && r.url === `${environment.apiUrl}/appointments`);
    expect(component.error()).toContain('date');
  });

  describe('slots and patients', () => {
    const slotsOf = (time: string) => [{ time, startsAt: `2030-01-01T${time}:00.000Z`, available: true }];

    it('shows the slots of the doctor you picked last, even if an earlier answer arrives late', async () => {
      const fixture = TestBed.createComponent(BookComponent);
      const http = TestBed.inject(HttpTestingController);
      const component = fixture.componentInstance;
      fixture.detectChanges();
      component.date = '2030-01-01';

      component.pickDoctor({ ...doctor, _id: 'a'.repeat(24), name: 'Dr. A' });
      component.pickDoctor({ ...doctor, _id: 'b'.repeat(24), name: 'Dr. B' });
      const [first, second] = http.match((r) => r.url.includes('/availability'));
      second.flush([{ date: '2030-01-01', slots: slotsOf('11:00') }]);
      if (!first.cancelled) first.flush([{ date: '2030-01-01', slots: slotsOf('09:00') }]); // the late answer for Dr. A
      await fixture.whenStable();

      expect(component.slots().map((s) => s.time)).toEqual(['11:00']);
    });

    it('clears the chosen slot and the list when the date is cleared', async () => {
      const fixture = TestBed.createComponent(BookComponent);
      const component = fixture.componentInstance;
      component.doctor.set(doctor);
      component.slots.set(slotsOf('10:00'));
      component.slot.set(slotsOf('10:00')[0]);
      component.date = '';

      component.loadSlots();
      await fixture.whenStable();

      expect(component.slot()).toBeNull();
      expect(component.slots()).toEqual([]);
    });

    it('shows an error when the patients list cannot be loaded for staff', async () => {
      localStorage.setItem(
        'clinicslot.user',
        JSON.stringify({ _id: 'u1', name: 'Desk', email: 'd@clinic.test', role: 'receptionist', timezone: 'Asia/Kolkata' }),
      );
      const fixture = TestBed.createComponent(BookComponent);
      const http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();

      http.expectOne(`${environment.apiUrl}/users/patients`).flush('down', { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();

      expect(fixture.componentInstance.error()).not.toBe('');
    });
  });

  // Skill rule: a temporary failure (no connection, 5xx) offers Retry, and Retry asks again for the same thing.
  describe('retry', () => {
    const doctorsUrl = `${environment.apiUrl}/doctors`;
    const availability = (r: { url: string }) => r.url === `${doctorsUrl}/d1/availability`;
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
