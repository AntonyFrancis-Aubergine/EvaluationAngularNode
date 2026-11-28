import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { appConfig } from '../../app.config';
import type { Appointment } from '../../core/models';
import { environment } from '../../../environments/environment';
import { AppointmentsComponent } from './appointments.component';

const booked: Appointment = {
  _id: 'a1',
  doctor: { _id: 'd1', name: 'Dr. Test', specialty: 'General medicine', workStart: '09:00', workEnd: '17:00', slotMinutes: 30 },
  patient: { _id: 'p1', name: 'Asha', email: 'asha@clinic.test' },
  startsAt: '2030-01-01T05:30:00.000Z',
  endsAt: '2030-01-01T06:00:00.000Z',
  status: 'booked',
  reason: 'Follow-up',
};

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

    await fixture.whenStable();
    http.expectOne(`${environment.apiUrl}/appointments`).flush([booked]);
    await fixture.whenStable();
    expect(page.textContent).toContain('Dr. Test');

    page.querySelector<HTMLButtonElement>('button.secondary')!.click();
    await fixture.whenStable();

    const reasonInput = page.querySelector<HTMLInputElement>('input[aria-label="Reason for cancelling"]')!;
    reasonInput.value = 'Feeling better';
    reasonInput.dispatchEvent(new Event('input'));
    page.querySelector<HTMLButtonElement>('button.danger')!.click();

    const cancel = http.expectOne(`${environment.apiUrl}/appointments/a1/cancel`);
    expect(cancel.request.body).toEqual({ reason: 'Feeling better' });
    cancel.flush({ ...booked, status: 'cancelled' });
    await fixture.whenStable();

    expect(page.textContent).toContain('cancelled');
    expect(page.querySelector('button.secondary')).toBeNull();
  });
});
