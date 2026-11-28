import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { Router } from '@angular/router';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { appConfig } from '../app.config';
import { authGuard } from './auth.guard';

describe('authGuard', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  });

  const run = (url: string) =>
    TestBed.runInInjectionContext(() => authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));

  it('sends a visitor to the login page and remembers where they were going', () => {
    const result = run('/book');

    expect(TestBed.inject(Router).serializeUrl(result as never)).toBe('/login?returnUrl=%2Fbook');
  });

  it('lets a logged-in user through', () => {
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: 'p1', name: 'Asha', email: 'asha@clinic.test', role: 'patient', timezone: 'Asia/Kolkata' }),
    );

    expect(run('/book')).toBe(true);
  });
});
