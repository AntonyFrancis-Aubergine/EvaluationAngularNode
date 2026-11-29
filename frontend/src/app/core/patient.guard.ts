import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';

// For pages that only patients use (the waitlist): anyone else goes to the appointments
export const patientGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.user()?.role === 'patient' ? true : inject(Router).createUrlTree(['/appointments']);
};
