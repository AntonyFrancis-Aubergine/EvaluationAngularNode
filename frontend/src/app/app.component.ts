import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    @if (auth.user(); as user) {
      <header class="bar">
        <a class="brand" routerLink="/appointments">ClinicSlot</a>
        <nav>
          <a routerLink="/appointments" routerLinkActive="active">Appointments</a>
          <a routerLink="/book" routerLinkActive="active">Book</a>
        </nav>
        <div class="who">
          <span>{{ user.name }} <small>({{ user.role }})</small></span>
          <button type="button" class="link" (click)="auth.logout()">Log out</button>
        </div>
      </header>
    }
    <main><router-outlet /></main>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: `
    .bar { display: flex; align-items: center; gap: 2rem; padding: 0.75rem 1.5rem; border-bottom: 1px solid var(--line); background: var(--surface); }
    .brand { font-weight: 700; color: var(--ink); text-decoration: none; letter-spacing: -0.01em; }
    nav { display: flex; gap: 1.25rem; flex: 1; }
    nav a { color: var(--muted); text-decoration: none; padding: 0.25rem 0; border-bottom: 2px solid transparent; }
    nav a.active { color: var(--ink); border-color: var(--accent); }
    .who { display: flex; align-items: center; gap: 0.75rem; color: var(--muted); }
    main { max-width: 960px; margin: 0 auto; padding: 2rem 1.5rem; }
  `,
})
export class AppComponent {
  readonly auth = inject(AuthService);
}
