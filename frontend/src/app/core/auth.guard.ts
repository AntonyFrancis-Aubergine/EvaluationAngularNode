import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  // FIXME(frontend refactor): the login page is not told where the visitor was going (no returnUrl).
  return auth.user() ? true : inject(Router).createUrlTree(['/login']);
};
