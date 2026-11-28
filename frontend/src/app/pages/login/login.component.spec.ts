import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { environment } from '../../../environments/environment';
import { settle } from '../../testing';

describe('LoginComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  });

  const logIn = async (url: string) => {
    const harness = await RouterTestingHarness.create(url);
    const page: HTMLElement = harness.routeNativeElement!;
    const set = (id: string, value: string) => {
      const input = page.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    set('email', 'asha@clinic.test');
    set('password', 'password123');
    page.querySelector('form')!.dispatchEvent(new Event('submit'));
    TestBed.inject(HttpTestingController)
      .expectOne(`${environment.apiUrl}/auth/login`)
      .flush({ token: 't', user: { _id: 'p1', name: 'Asha', email: 'asha@clinic.test', role: 'patient', timezone: 'Asia/Kolkata' } });
    await settle(harness.fixture);
  };

  it('takes the user back to the page they were going to', async () => {
    await logIn('/login?returnUrl=%2Fbook');

    expect(TestBed.inject(Router).url).toBe('/book');
  });

  it('opens the appointments after a plain login', async () => {
    await logIn('/login');

    expect(TestBed.inject(Router).url).toBe('/appointments');
  });

  // The router would end up on /appointments anyway (its catch-all route), so look at where login asks it to go
  it.each(['https%3A%2F%2Fevil.example%2F', '%2F%2Fevil.example%2F'])('ignores a returnUrl that points to another site (%s)', async (returnUrl) => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    await logIn(`/login?returnUrl=${returnUrl}`);

    expect(navigate).toHaveBeenLastCalledWith('/appointments');
  });
});
