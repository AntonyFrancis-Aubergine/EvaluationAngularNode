import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { appConfig } from '../app.config';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  });

  it('starts with no user when the stored user is not valid JSON, instead of failing at startup', () => {
    localStorage.setItem('clinicslot.user', '{not json');

    const auth = TestBed.inject(AuthService);

    expect(auth.user()).toBeNull();
  });

  // Guard: a stored user is still read (passed before the fix too).
  it('reads a stored user', () => {
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: 'u1', name: 'Asha', email: 'a@clinic.test', role: 'patient', timezone: 'Asia/Kolkata' }),
    );

    expect(TestBed.inject(AuthService).user()?.name).toBe('Asha');
  });
});
