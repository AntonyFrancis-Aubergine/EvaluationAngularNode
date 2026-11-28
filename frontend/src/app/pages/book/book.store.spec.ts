import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { appConfig } from '../../app.config';
import { environment } from '../../../environments/environment';
import { BookStore } from './book.store';

const doctor = { _id: 'd1', name: 'Dr. Test', specialty: 'General medicine', workStart: '09:00', workEnd: '17:00', slotMinutes: 30 };
const later = () => new Promise((resolve) => setTimeout(resolve));
const slotsOf = (time: string) => [{ time, startsAt: `2030-01-01T${time}:00.000Z`, available: true }];

describe('BookStore', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: 'p1', name: 'Asha', email: 'asha@clinic.test', role: 'patient', timezone: 'Asia/Kolkata' }),
    );
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting(), BookStore] });
  });

  const setup = () => {
    const store = TestBed.inject(BookStore);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne((r) => r.url === `${environment.apiUrl}/doctors`).flush([]); // the first list, asked for at start
    return { store, http };
  };

  // The Angular app checks a booking with the same contract as the API (clinicslot-shared) before it sends anything.
  it('does not send a booking whose date is empty, and says why', async () => {
    const { store, http } = setup();
    store.pickDoctor({ ...doctor, _id: '64b64b64b64b64b64b64b64b' }, '2030-01-01'); // a real-looking id, as the API sends
    http.expectOne((r) => r.url.includes('/availability')).flush([{ date: '2030-01-01', slots: slotsOf('10:00') }]);
    await later();
    store.chooseSlot(slotsOf('10:00')[0]);

    const booked = await store.book({ date: '', reason: '', patientId: '' });

    expect(booked).toBe(false);
    http.expectNone((r) => r.method === 'POST' && r.url === `${environment.apiUrl}/appointments`);
    expect(store.bookError()?.message).toContain('date');
  });

  it('shows the slots of the doctor you picked last, even if an earlier answer arrives late', async () => {
    const { store, http } = setup();

    store.pickDoctor({ ...doctor, _id: 'a'.repeat(24), name: 'Dr. A' }, '2030-01-01');
    store.pickDoctor({ ...doctor, _id: 'b'.repeat(24), name: 'Dr. B' }, '2030-01-01');
    const [first, second] = http.match((r) => r.url.includes('/availability'));
    second.flush([{ date: '2030-01-01', slots: slotsOf('11:00') }]);
    first.flush([{ date: '2030-01-01', slots: slotsOf('09:00') }]); // the late answer for Dr. A
    await later();

    expect(store.slots().map((s) => s.time)).toEqual(['11:00']);
  });

  it('clears the chosen slot and the list when the date is cleared', async () => {
    const { store, http } = setup();
    store.pickDoctor(doctor, '2030-01-01');
    http.expectOne((r) => r.url.includes('/availability')).flush([{ date: '2030-01-01', slots: slotsOf('10:00') }]);
    await later();
    store.chooseSlot(slotsOf('10:00')[0]);

    store.loadSlots('');

    expect(store.slot()).toBeNull();
    expect(store.slots()).toEqual([]);
    http.expectNone((r) => r.url.includes('/availability'));
  });

  it('shows an error when the patients list cannot be loaded for staff, with a way to try again', async () => {
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: 'u1', name: 'Desk', email: 'd@clinic.test', role: 'receptionist', timezone: 'Asia/Kolkata' }),
    );
    const { store, http } = setup();

    http.expectOne(`${environment.apiUrl}/users/patients`).flush('down', { status: 500, statusText: 'Server Error' });
    await later();

    expect(store.patientsError()).toMatchObject({ temporary: true });
  });
});
