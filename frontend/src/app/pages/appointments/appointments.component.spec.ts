import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { appConfig } from '../../app.config';
import type { Appointment } from '../../core/models';
import { environment } from '../../../environments/environment';
import { AppointmentsComponent } from './appointments.component';
import { settle } from '../../testing';

const booked: Appointment = {
  _id: 'a1',
  doctor: { _id: 'd1', name: 'Dr. Test', specialty: 'General medicine', workStart: '09:00', workEnd: '17:00', slotMinutes: 30 },
  patient: { _id: 'p1', name: 'Asha', email: 'asha@clinic.test' },
  startsAt: '2030-01-01T05:30:00.000Z',
  endsAt: '2030-01-01T06:00:00.000Z',
  status: 'booked',
  reason: 'Follow-up',
};

const buttonWith = (page: HTMLElement, text: string) =>
  [...page.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);

describe('AppointmentsComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: 'p1', name: 'Asha', email: 'asha@clinic.test', role: 'patient', timezone: 'Asia/Kolkata' }),
    );
    TestBed.configureTestingModule({
      imports: [AppointmentsComponent],
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
  });

  it('shows the loaded appointments, and a cancel sends the typed reason and shows the new status', async () => {
    const fixture = TestBed.createComponent(AppointmentsComponent);
    const http = TestBed.inject(HttpTestingController);
    const page: HTMLElement = fixture.nativeElement;

    await settle(fixture);
    http.expectOne(`${environment.apiUrl}/appointments`).flush([booked]);
    await settle(fixture);
    expect(page.textContent).toContain('Dr. Test');

    buttonWith(page, 'Cancel…')!.click();
    await settle(fixture);

    const reasonInput = page.querySelector<HTMLInputElement>('input[aria-label="Reason for cancelling"]')!;
    reasonInput.value = 'Feeling better';
    reasonInput.dispatchEvent(new Event('input'));
    buttonWith(page, 'Cancel appointment')!.click();

    const cancel = http.expectOne(`${environment.apiUrl}/appointments/a1/cancel`);
    expect(cancel.request.body).toEqual({ reason: 'Feeling better' });
    cancel.flush({ ...booked, status: 'cancelled' });
    await settle(fixture);

    expect(page.textContent).toContain('cancelled');
    expect(buttonWith(page, 'Cancel…')).toBeUndefined();
  });

  // Business rule 3: outside the booking screen, times show in the user's profile time zone.
  // The same instant is shown for two users; whatever zone this machine is in, it matches at most one of them.
  it.each([
    ['America/New_York', /Mon 31 Dec, 23:30/],
    ['Asia/Tokyo', /Tue 1 Jan, 13:30/],
  ])('shows the appointment time in the profile time zone of a user in %s', async (timezone, expected) => {
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: 'p1', name: 'Asha', email: 'asha@clinic.test', role: 'patient', timezone }),
    );
    const fixture = TestBed.createComponent(AppointmentsComponent);
    const http = TestBed.inject(HttpTestingController);

    await settle(fixture);
    http
      .expectOne(`${environment.apiUrl}/appointments`)
      .flush([{ ...booked, startsAt: '2030-01-01T04:30:00.000Z', endsAt: '2030-01-01T05:00:00.000Z' }]);
    await settle(fixture);

    expect(fixture.nativeElement.querySelector('tbody td').textContent).toMatch(expected);
  });

  it('does not send a cancel reason longer than 500 characters, and says why', async () => {
    const fixture = TestBed.createComponent(AppointmentsComponent);
    const http = TestBed.inject(HttpTestingController);
    const page: HTMLElement = fixture.nativeElement;
    await settle(fixture);
    http.expectOne(`${environment.apiUrl}/appointments`).flush([booked]);
    await settle(fixture);

    buttonWith(page, 'Cancel…')!.click();
    await settle(fixture);
    const reasonInput = page.querySelector<HTMLInputElement>('input[aria-label="Reason for cancelling"]')!;
    reasonInput.value = 'a'.repeat(501);
    reasonInput.dispatchEvent(new Event('input'));
    buttonWith(page, 'Cancel appointment')!.click();
    await settle(fixture);

    http.expectNone(`${environment.apiUrl}/appointments/a1/cancel`);
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('reason');
  });

  describe('polling and cancelling', () => {
    const listUrl = `${environment.apiUrl}/appointments`;
    afterEach(() => vi.useRealTimers());

    it('stops polling when the page is destroyed', async () => {
      vi.useFakeTimers();
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      http.expectOne(listUrl).flush([booked]);

      await vi.advanceTimersByTimeAsync(15000);
      http.expectOne(listUrl).flush([booked]); // still polling while the page is open
      fixture.destroy();
      await vi.advanceTimersByTimeAsync(45000);

      http.expectNone(listUrl);
    });

    it('keeps polling after a failed request, and clears the error when one succeeds', async () => {
      vi.useFakeTimers();
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const http = TestBed.inject(HttpTestingController);
      const page: HTMLElement = fixture.nativeElement;
      fixture.detectChanges();
      http.expectOne(listUrl).flush('down', { status: 500, statusText: 'Server Error' });
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(page.querySelector('[role="alert"]')).not.toBeNull();

      await vi.advanceTimersByTimeAsync(15000);
      http.expectOne(listUrl).flush([booked]);
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(page.textContent).toContain('Dr. Test');
      expect(page.querySelector('[role="alert"]')).toBeNull();
    });

    it('does not offer Cancel on an appointment that has already started', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const http = TestBed.inject(HttpTestingController);
      await settle(fixture);
      http.expectOne(listUrl).flush([{ ...booked, startsAt: '2020-01-01T05:30:00.000Z', endsAt: '2020-01-01T06:00:00.000Z' }]);
      await settle(fixture);

      expect(buttonWith(fixture.nativeElement, 'Cancel…')).toBeUndefined();
    });

    it('sends a cancel once, however many times the button is clicked', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const http = TestBed.inject(HttpTestingController);
      await settle(fixture);
      http.expectOne(listUrl).flush([booked]);
      await settle(fixture);

      const page: HTMLElement = fixture.nativeElement;
      buttonWith(page, 'Cancel…')!.click();
      await settle(fixture);
      const confirm = buttonWith(page, 'Cancel appointment')!;
      confirm.click();
      confirm.click();

      http.expectOne(`${listUrl}/a1/cancel`); // throws if there are two
    });
  });

  // The reasons are private to the patient and staff (rule 7); the list shows both, so neither side has to remember them.
  describe('reasons', () => {
    const listUrl = `${environment.apiUrl}/appointments`;
    const reasonCells = (page: HTMLElement) =>
      [...page.querySelectorAll('tbody tr')].map((row) => row.querySelector('[data-column="reason"]')?.textContent?.trim());

    async function showList(appointments: Appointment[]) {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const http = TestBed.inject(HttpTestingController);
      await settle(fixture);
      http.expectOne(listUrl).flush(appointments);
      await settle(fixture);
      return { fixture, http, page: fixture.nativeElement as HTMLElement };
    }

    it('shows the visit reason of a booked appointment under a Reason column, and a dash when there is none', async () => {
      const { page } = await showList([booked, { ...booked, _id: 'a2', reason: '', startsAt: '2030-01-02T05:30:00.000Z' }]);

      expect([...page.querySelectorAll('th')].map((th) => th.textContent?.trim())).toContain('Reason');
      expect(reasonCells(page)).toEqual(['Follow-up', '—']);
    });

    it('shows why an appointment was cancelled, or just Cancelled when no reason was given', async () => {
      const { page } = await showList([
        { ...booked, _id: 'a2', status: 'cancelled', cancelReason: 'Moved away' },
        { ...booked, _id: 'a3', status: 'cancelled', startsAt: '2030-01-03T05:30:00.000Z' },
      ]);

      expect(reasonCells(page)).toEqual(['Cancelled: Moved away', 'Cancelled']);
    });

    it('shows the reason that was just typed after a cancel', async () => {
      const { fixture, http, page } = await showList([booked]);
      buttonWith(page, 'Cancel…')!.click();
      await settle(fixture);
      const input = page.querySelector<HTMLInputElement>('input[aria-label="Reason for cancelling"]')!;
      input.value = 'Feeling better';
      input.dispatchEvent(new Event('input'));
      buttonWith(page, 'Cancel appointment')!.click();

      http.expectOne(`${listUrl}/a1/cancel`).flush({ ...booked, status: 'cancelled', cancelReason: 'Feeling better' });
      await settle(fixture);

      expect(reasonCells(page)).toEqual(['Cancelled: Feeling better']);
    });

    it('shows a reason as plain text, never as markup', async () => {
      const { page } = await showList([{ ...booked, reason: '<b>bold</b><img src=x>' }]);

      expect(reasonCells(page)).toEqual(['<b>bold</b><img src=x>']);
      expect(page.querySelector('tbody b, tbody img')).toBeNull();
    });
  });

  // B1: the "Reschedule…" action picks a new free time and moves the appointment, which keeps its id.
  describe('rescheduling', () => {
    const listUrl = `${environment.apiUrl}/appointments`;
    const availabilityUrl = `${environment.apiUrl}/doctors/d1/availability`;
    const slots = [
      { time: '10:00', startsAt: '2030-01-02T04:30:00.000Z', available: true },
      { time: '10:30', startsAt: '2030-01-02T05:00:00.000Z', available: true },
    ];
    const moved = { ...booked, startsAt: '2030-01-02T05:00:00.000Z', endsAt: '2030-01-02T05:30:00.000Z' };

    // Opens the list with one appointment, then the reschedule panel and a chosen date; answers the free-times request.
    async function openPanel(fixture: ReturnType<typeof TestBed.createComponent<AppointmentsComponent>>, appointment = booked) {
      const http = TestBed.inject(HttpTestingController);
      const page: HTMLElement = fixture.nativeElement;
      await settle(fixture);
      http.expectOne(listUrl).flush([appointment]);
      await settle(fixture);
      buttonWith(page, 'Reschedule…')!.click();
      await settle(fixture);
      const date = page.querySelector<HTMLInputElement>('input[aria-label="New date"]')!;
      date.value = '2030-01-02';
      date.dispatchEvent(new Event('input'));
      date.dispatchEvent(new Event('change'));
      await settle(fixture);
      http.expectOne((r) => r.url === availabilityUrl && r.params.get('date') === '2030-01-02').flush([{ date: '2030-01-02', slots }]);
      await settle(fixture);
      return { http, page };
    }

    it('sends the chosen date and time, then shows the new time on the same appointment', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const { http, page } = await openPanel(fixture);
      expect(page.textContent).toContain('Tue 1 Jan, 11:00');

      buttonWith(page, '10:30')!.click();
      await settle(fixture);
      buttonWith(page, 'Move appointment')!.click();

      const move = http.expectOne(`${listUrl}/a1/reschedule`);
      expect(move.request.method).toBe('POST');
      expect(move.request.body).toEqual({ date: '2030-01-02', time: '10:30' });
      move.flush(moved);
      await settle(fixture);

      expect(page.textContent).toContain('Wed 2 Jan, 10:30');
      expect(page.textContent).not.toContain('Tue 1 Jan, 11:00');
      expect(page.querySelectorAll('tbody tr').length).toBe(1);
      expect(page.querySelector('input[aria-label="New date"]')).toBeNull(); // the panel closed
      expect(buttonWith(page, 'Reschedule…')).toBeDefined();
    });

    it('does not move anything until a time is chosen', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const { http, page } = await openPanel(fixture);

      buttonWith(page, 'Move appointment')?.click();
      await settle(fixture);

      http.expectNone(`${listUrl}/a1/reschedule`);
    });

    it('keeps the Move button disabled until a time is chosen', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const { page } = await openPanel(fixture);
      expect(buttonWith(page, 'Move appointment')!.disabled).toBe(true);

      buttonWith(page, '10:30')!.click();
      await settle(fixture);

      expect(buttonWith(page, 'Move appointment')!.disabled).toBe(false);
    });

    it('says the slot has just been taken, keeps the appointment where it was, and keeps the picker open', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const { http, page } = await openPanel(fixture);
      buttonWith(page, '10:30')!.click();
      await settle(fixture);
      buttonWith(page, 'Move appointment')!.click();

      http
        .expectOne(`${listUrl}/a1/reschedule`)
        .flush({ error: { code: 'SLOT_TAKEN', message: 'That slot has just been taken.' } }, { status: 409, statusText: 'Conflict' });
      await settle(fixture);

      expect(page.querySelector('[role="alert"]')?.textContent).toContain('That slot has just been taken.');
      expect(page.textContent).toContain('Tue 1 Jan, 11:00');
      expect(page.textContent).not.toContain('Wed 2 Jan');
      expect(page.querySelector('input[aria-label="New date"]')).not.toBeNull();
      // the free times are asked for again, so the taken one shows as taken
      http
        .expectOne((r) => r.url === availabilityUrl)
        .flush([{ date: '2030-01-02', slots: [slots[0], { ...slots[1], available: false }] }]);
      await settle(fixture);
      expect(buttonWith(page, '10:30')!.disabled).toBe(true);
    });

    it('sends the move once, however many times the button is clicked', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const { http, page } = await openPanel(fixture);
      buttonWith(page, '10:00')!.click();
      await settle(fixture);

      const move = buttonWith(page, 'Move appointment')!;
      move.click();
      move.click();

      http.expectOne(`${listUrl}/a1/reschedule`); // throws if there are two
    });

    it('asks the free times of the appointment\u2019s own doctor', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const { page } = await openPanel(fixture);

      expect(buttonWith(page, '10:00')).toBeDefined();
      expect(buttonWith(page, '10:30')).toBeDefined();
    });

    it('does not offer Reschedule on a cancelled appointment or on one that has already started', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const http = TestBed.inject(HttpTestingController);
      await settle(fixture);
      http.expectOne(listUrl).flush([
        { ...booked, _id: 'a2', status: 'cancelled' },
        { ...booked, _id: 'a3', startsAt: '2020-01-01T05:30:00.000Z', endsAt: '2020-01-01T06:00:00.000Z' },
      ]);
      await settle(fixture);

      expect(buttonWith(fixture.nativeElement, 'Reschedule…')).toBeUndefined();
    });

    it('can be closed without moving anything', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const { http, page } = await openPanel(fixture);

      buttonWith(page, 'Keep it')!.click();
      await settle(fixture);

      expect(page.querySelector('input[aria-label="New date"]')).toBeNull();
      http.expectNone(`${listUrl}/a1/reschedule`);
    });
  });

  // Skill rule: a temporary failure (no connection, 5xx) offers Retry; a permanent one (4xx) says what is wrong and offers nothing to retry.
  describe('retry', () => {
    const listUrl = `${environment.apiUrl}/appointments`;
    const retryButton = (page: HTMLElement) =>
      [...page.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Retry');

    it('offers Retry after a server error, and Retry loads the list again', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const http = TestBed.inject(HttpTestingController);
      const page: HTMLElement = fixture.nativeElement;
      await settle(fixture);
      http.expectOne(listUrl).flush('down', { status: 500, statusText: 'Server Error' });
      await settle(fixture);
      expect(retryButton(page)).toBeDefined();

      retryButton(page)!.click();
      http.expectOne(listUrl).flush([booked]);
      await settle(fixture);

      expect(page.textContent).toContain('Dr. Test');
      expect(page.querySelector('[role="alert"]')).toBeNull();
      expect(retryButton(page)).toBeUndefined();
    });

    it('offers Retry when the server cannot be reached', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const http = TestBed.inject(HttpTestingController);
      await settle(fixture);
      http.expectOne(listUrl).error(new ProgressEvent('error'));
      await settle(fixture);

      expect(retryButton(fixture.nativeElement)).toBeDefined();
    });

    it('offers no Retry for a permanent failure, only what the server said', async () => {
      const fixture = TestBed.createComponent(AppointmentsComponent);
      const http = TestBed.inject(HttpTestingController);
      const page: HTMLElement = fixture.nativeElement;
      await settle(fixture);
      http
        .expectOne(listUrl)
        .flush({ error: { code: 'FORBIDDEN', message: 'You cannot see these.' } }, { status: 403, statusText: 'Forbidden' });
      await settle(fixture);

      expect(page.querySelector('[role="alert"]')?.textContent).toContain('You cannot see these.');
      expect(retryButton(page)).toBeUndefined();
    });
  });
});
