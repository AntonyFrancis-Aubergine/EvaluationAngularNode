import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { environment } from '../../../environments/environment';
import { settle } from '../../testing';

const doctor = { _id: 'd1', name: 'Dr. Test', specialty: 'General medicine' };
const entry = (id: string, date: string) => ({ _id: id, doctor, date, createdAt: '2029-12-01T00:00:00.000Z' });
const listUrl = `${environment.apiUrl}/waitlist`;
const buttonWith = (page: HTMLElement, text: string) =>
  [...page.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);

// B2: the patient's waitlist page: the entries, and a way to leave each one.
describe('WaitlistComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  });

  const logIn = (role: string) =>
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: 'p1', name: 'Asha', email: 'asha@clinic.test', role, timezone: 'Asia/Kolkata' }),
    );

  const open = async (entries = [entry('w1', '2030-01-01'), entry('w2', '2030-01-05')]) => {
    logIn('patient');
    const harness = await RouterTestingHarness.create('/waitlist');
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(listUrl).flush(entries);
    await settle(harness.fixture);
    return { harness, http, page: harness.routeNativeElement as HTMLElement };
  };

  it('lists the entries with the doctor and the day', async () => {
    const { page } = await open();

    const rows = [...page.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Dr. Test');
    expect(rows[0].textContent).toContain('Tue 1 Jan 2030');
    expect(rows[1].textContent).toContain('Sat 5 Jan 2030');
  });

  it('says so when the patient is on no waitlist', async () => {
    const { page } = await open([]);

    expect(page.textContent).toContain('You are not on any waitlist.');
  });

  it('removes an entry from the list once the server has removed it', async () => {
    const { harness, http, page } = await open();

    buttonWith(page, 'Remove')!.click();
    const request = http.expectOne(`${listUrl}/w1`);
    expect(request.request.method).toBe('DELETE');
    expect(page.textContent).toContain('Tue 1 Jan 2030'); // not before the answer
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle(harness.fixture);

    expect(page.textContent).not.toContain('Tue 1 Jan 2030');
    expect(page.textContent).toContain('Sat 5 Jan 2030');
  });

  it('sends the removal once, however many times the button is clicked', async () => {
    const { http, page } = await open();

    const remove = buttonWith(page, 'Remove')!;
    remove.click();
    remove.click();

    http.expectOne(`${listUrl}/w1`); // throws if there are two
  });

  it('shows what the server said when the removal fails, and keeps the entry', async () => {
    const { harness, http, page } = await open();

    buttonWith(page, 'Remove')!.click();
    http
      .expectOne(`${listUrl}/w1`)
      .flush({ error: { code: 'NOT_FOUND', message: 'Waitlist entry not found.' } }, { status: 404, statusText: 'Not Found' });
    await settle(harness.fixture);

    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Waitlist entry not found.');
    expect(page.textContent).toContain('Tue 1 Jan 2030');
  });

  it('offers Retry when the list cannot be loaded, and Retry loads it again', async () => {
    logIn('patient');
    const harness = await RouterTestingHarness.create('/waitlist');
    const http = TestBed.inject(HttpTestingController);
    const page = harness.routeNativeElement as HTMLElement;
    http.expectOne(listUrl).flush('down', { status: 500, statusText: 'Server Error' });
    await settle(harness.fixture);
    expect(buttonWith(page, 'Retry')).toBeDefined();

    buttonWith(page, 'Retry')!.click();
    http.expectOne(listUrl).flush([entry('w1', '2030-01-01')]);
    await settle(harness.fixture);

    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.textContent).toContain('Dr. Test');
  });

  it('sends staff back to the appointments: the waitlist is for patients', async () => {
    logIn('receptionist');

    await RouterTestingHarness.create('/waitlist');

    expect(TestBed.inject(Router).url).toBe('/appointments');
  });
});
