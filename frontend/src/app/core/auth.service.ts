import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { errorMessage } from './error-message';
import type { User } from './models';

const TOKEN_KEY = 'clinicslot.token';
const USER_KEY = 'clinicslot.user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  readonly #loginError = signal('');
  readonly loginError = this.#loginError.asReadonly();
  readonly #user = signal<User | null>(this.readStoredUser());
  readonly user = this.#user.asReadonly();
  readonly isStaff = computed(() => {
    const role = this.user()?.role;
    return role === 'receptionist' || role === 'admin';
  });

  get token(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  // true when logged in; on failure sets loginError and returns false
  async login(email: string, password: string): Promise<boolean> {
    this.#loginError.set('');
    try {
      const { token, user } = await firstValueFrom(
        this.http.post<{ token: string; user: User }>(`${environment.apiUrl}/auth/login`, { email, password }),
      );
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      this.#user.set(user);
      return true;
    } catch (err) {
      this.#loginError.set(errorMessage(err));
      return false;
    }
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.#user.set(null);
    this.#loginError.set('');
    this.router.navigate(['/login']);
  }

  private readStoredUser(): User | null {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as User;
    } catch {
      // A stored user that is not valid JSON (an old or hand-edited entry) means: not logged in, not a crash at startup
      return null;
    }
  }
}
