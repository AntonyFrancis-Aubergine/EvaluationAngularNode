import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../environments/environment';
import { AppComponent } from './app.component';
import { AuthService } from './core/auth.service';
import { NotificationsStore } from './core/notifications.store';
import { settle } from './testing';

describe('AppComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideRouter([{ path: '**', children: [] }]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it('shows no header when nobody is logged in', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('header')).toBeNull();
  });

  // B2: the Waitlist page is for patients, so only they get the link
  it.each([
    ['patient', true],
    ['receptionist', false],
    ['admin', false],
  ])('the header link to the waitlist is shown to a %s: %s', (role, shown) => {
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: '1', name: 'Asha', email: 'asha@clinic.test', role, timezone: 'Asia/Kolkata' }),
    );
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('header nav a[href="/waitlist"]');
    expect(link !== null).toBe(shown);
  });

  it('shows the logged-in user and role in the header', () => {
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: '1', name: 'Asha', email: 'asha@clinic.test', role: 'patient', timezone: 'Asia/Kolkata' }),
    );
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    const who: HTMLElement = fixture.nativeElement.querySelector('header .who');
    expect(who.textContent).toContain('Asha');
    expect(who.textContent).toContain('patient');
  });

  // B3: patients get a bell in the header with the unread count (polled, D-029); staff never receive notifications.
  describe('notification bell', () => {
    const countUrl = `${environment.apiUrl}/notifications/unread-count`;
    const listUrl = `${environment.apiUrl}/notifications`;
    const note = (id: string, message: string, read = false) => ({
      _id: id,
      type: 'appointment_cancelled',
      message,
      appointment: 'a1',
      read,
      createdAt: '2030-01-01T04:30:00.000Z',
    });
    const bell = (page: HTMLElement) => page.querySelector<HTMLButtonElement>('header button[aria-label^="Notifications"]');
    const buttonWith = (page: HTMLElement, text: string) =>
      [...page.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);

    function loginAs(role: string, timezone = 'Asia/Kolkata') {
      localStorage.setItem(
        'clinicslot.user',
        JSON.stringify({ _id: 'p1', name: 'Asha', email: 'asha@clinic.test', role, timezone }),
      );
    }

    async function mount(count = 2) {
      loginAs('patient', 'Asia/Tokyo');
      const fixture = TestBed.createComponent(AppComponent);
      const http = TestBed.inject(HttpTestingController);
      await settle(fixture);
      await settle(fixture); // the bell is drawn in the first pass, the store starts asking in the next
      http.expectOne(countUrl).flush({ count });
      await settle(fixture);
      return { fixture, http, page: fixture.nativeElement as HTMLElement };
    }

    async function open(fixture: Awaited<ReturnType<typeof mount>>['fixture'], http: HttpTestingController, notes = [note('n1', 'First'), note('n2', 'Second', true)]) {
      bell(fixture.nativeElement)!.click();
      await settle(fixture);
      http.expectOne(listUrl).flush(notes);
      await settle(fixture);
    }

    afterEach(() => vi.useRealTimers());

    it('shows no bell when nobody is logged in', async () => {
      const fixture = TestBed.createComponent(AppComponent);
      await settle(fixture);

      expect(bell(fixture.nativeElement)).toBeNull();
    });

    it('shows no bell to staff, and asks for no notifications at all', async () => {
      loginAs('receptionist');
      const fixture = TestBed.createComponent(AppComponent);
      const http = TestBed.inject(HttpTestingController);
      await settle(fixture);

      expect(bell(fixture.nativeElement)).toBeNull();
      http.expectNone(countUrl);
    });

    it('does not ask for staff even when the store exists: only patients are notified', async () => {
      vi.useFakeTimers();
      loginAs('admin');
      const http = TestBed.inject(HttpTestingController);

      TestBed.inject(NotificationsStore);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(60000);

      http.expectNone(countUrl);
    });

    it('asks for the unread count when a patient is logged in, and shows it on the bell', async () => {
      const { page } = await mount(3);

      expect(bell(page)!.getAttribute('aria-label')).toBe('Notifications, 3 unread');
      expect(bell(page)!.textContent).toContain('3');
    });

    it('shows no number when nothing is unread', async () => {
      const { page } = await mount(0);

      expect(bell(page)!.getAttribute('aria-label')).toBe('Notifications');
      expect(bell(page)!.textContent).not.toMatch(/\d/);
    });

    it('asks again every 30 seconds', async () => {
      vi.useFakeTimers();
      loginAs('patient');
      const fixture = TestBed.createComponent(AppComponent);
      const http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);
      http.expectOne(countUrl).flush({ count: 0 });

      await vi.advanceTimersByTimeAsync(30000);
      http.expectOne(countUrl).flush({ count: 5 });
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(bell(fixture.nativeElement)!.getAttribute('aria-label')).toBe('Notifications, 5 unread');
    });

    it('stops asking after logout, and an answer that arrives late is not shown to the next person', async () => {
      vi.useFakeTimers();
      loginAs('patient');
      const fixture = TestBed.createComponent(AppComponent);
      const http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);
      const pending = http.expectOne(countUrl); // still on its way when the user logs out

      TestBed.inject(AuthService).logout();
      await vi.advanceTimersByTimeAsync(0);
      pending.flush({ count: 7 });
      await vi.advanceTimersByTimeAsync(90000);
      fixture.detectChanges();

      http.expectNone(countUrl);
      expect(bell(fixture.nativeElement)).toBeNull();

      // the next patient logs in: the old 7 must not be there, even before their own answer arrives
      const login = TestBed.inject(AuthService).login('rohan@clinic.test', 'password123');
      http
        .expectOne(`${environment.apiUrl}/auth/login`)
        .flush({ token: 't', user: { _id: 'p2', name: 'Rohan', email: 'rohan@clinic.test', role: 'patient', timezone: 'Asia/Kolkata' } });
      await login;
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(bell(fixture.nativeElement)!.getAttribute('aria-label')).toBe('Notifications');
      await vi.advanceTimersByTimeAsync(1); // the store has seen the new patient and starts asking
      http.expectOne(countUrl);
    });

    it('forgets the count and the list at logout: the next patient starts empty', async () => {
      const { fixture, http, page } = await mount(4);
      await open(fixture, http, [note('n1', 'Private to the first patient')]);
      expect(bell(page)!.getAttribute('aria-label')).toBe('Notifications, 1 unread');

      TestBed.inject(AuthService).logout();
      await settle(fixture);
      const login = TestBed.inject(AuthService).login('rohan@clinic.test', 'password123');
      http
        .expectOne(`${environment.apiUrl}/auth/login`)
        .flush({ token: 't', user: { _id: 'p2', name: 'Rohan', email: 'rohan@clinic.test', role: 'patient', timezone: 'Asia/Kolkata' } });
      await login;
      await settle(fixture);
      await settle(fixture);

      expect(bell(page)!.getAttribute('aria-label')).toBe('Notifications');
      bell(page)!.click();
      await settle(fixture);
      http.expectOne(`${environment.apiUrl}/notifications/unread-count`).flush({ count: 0 });
      http.expectOne(listUrl).flush([]);
      await settle(fixture);
      expect(page.textContent).not.toContain('Private to the first patient');
    });

    it('opens a list of the notifications when the bell is clicked, with unread ones that can be marked read', async () => {
      const { fixture, http, page } = await mount();

      await open(fixture, http);

      const items = [...page.querySelectorAll('[aria-label="Notification list"] li')];
      expect(items.map((li) => li.textContent)).toEqual([expect.stringContaining('First'), expect.stringContaining('Second')]);
      expect(items[0].textContent).toContain('Tue 1 Jan, 13:30'); // the time in the profile time zone (Tokyo)
      expect(items[0].textContent).toContain('Mark read');
      expect(items[1].textContent).not.toContain('Mark read');
    });

    it('shows a message as plain text, never as markup', async () => {
      const { fixture, http, page } = await mount();

      await open(fixture, http, [note('n1', '<b>bold</b><img src=x>')]);

      expect(page.querySelector('[aria-label="Notification list"]')!.textContent).toContain('<b>bold</b><img src=x>');
      expect(page.querySelector('[aria-label="Notification list"] b, [aria-label="Notification list"] img')).toBeNull();
    });

    it('says so when there are none', async () => {
      const { fixture, http, page } = await mount(0);

      await open(fixture, http, []);

      expect(page.textContent).toContain('No notifications yet.');
    });

    it('marks one as read from the answer, and the number on the bell goes down', async () => {
      const { fixture, http, page } = await mount(2);
      await open(fixture, http, [note('n1', 'First'), note('n2', 'Second')]);

      buttonWith(page, 'Mark read')!.click();
      const request = http.expectOne(`${listUrl}/n1/read`);
      expect(request.request.method).toBe('POST');
      request.flush(note('n1', 'First', true));
      await settle(fixture);

      expect(bell(page)!.getAttribute('aria-label')).toBe('Notifications, 1 unread');
      expect([...page.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Mark read')).toHaveLength(1);
    });

    it('marks all as read, and the number on the bell goes away', async () => {
      const { fixture, http, page } = await mount(2);
      await open(fixture, http, [note('n1', 'First'), note('n2', 'Second')]);

      buttonWith(page, 'Mark all read')!.click();
      const request = http.expectOne(`${listUrl}/read-all`);
      expect(request.request.method).toBe('POST');
      request.flush({ updated: 2 });
      await settle(fixture);

      expect(bell(page)!.getAttribute('aria-label')).toBe('Notifications');
      expect(buttonWith(page, 'Mark read')).toBeUndefined();
    });

    it('does nothing for a second click on Mark read while the first is on its way', async () => {
      const { fixture, http, page } = await mount(1);
      await open(fixture, http, [note('n1', 'First')]);

      const mark = buttonWith(page, 'Mark read')!;
      mark.click();
      mark.click();

      http.expectOne(`${listUrl}/n1/read`); // throws if there are two
    });

    it('offers Retry when the list cannot be loaded, and Retry loads it again', async () => {
      const { fixture, http, page } = await mount();
      bell(page)!.click();
      await settle(fixture);
      http.expectOne(listUrl).flush('down', { status: 500, statusText: 'Server Error' });
      await settle(fixture);
      expect(page.querySelector('[role="alert"]')).not.toBeNull();

      buttonWith(page, 'Retry')!.click();
      http.expectOne(listUrl).flush([note('n1', 'First')]);
      await settle(fixture);

      expect(page.querySelector('[role="alert"]')).toBeNull();
      expect(page.textContent).toContain('First');
    });

    it('closes with Escape, and with a second click on the bell', async () => {
      const { fixture, http, page } = await mount();
      await open(fixture, http);
      expect(page.querySelector('[aria-label="Notification list"]')).not.toBeNull();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(fixture);
      expect(page.querySelector('[aria-label="Notification list"]')).toBeNull();

      bell(page)!.click();
      await settle(fixture);
      http.expectOne(listUrl).flush([]);
      await settle(fixture);
      bell(page)!.click();
      await settle(fixture);
      expect(page.querySelector('[aria-label="Notification list"]')).toBeNull();
    });
  });
});
