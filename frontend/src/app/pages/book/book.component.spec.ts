import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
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

    fixture.componentInstance.pickDoctor(doctor);
    http
      .expectOne((r) => r.url === `${environment.apiUrl}/doctors/d1/availability`)
      .flush([{ date: '2030-01-01', slots: [{ time: '10:00', startsAt: '2030-01-01T04:30:00.000Z', available: true }] }]);
    await fixture.whenStable();

    expect(page.textContent).toContain('Times are clinic time');
    expect(page.querySelector('button.slot')!.textContent!.trim()).toBe('10:00');
  });
});
