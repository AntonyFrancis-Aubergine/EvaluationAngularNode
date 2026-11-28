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
