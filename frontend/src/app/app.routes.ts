import type { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent) },
  {
    path: 'book',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/book/book.component').then((m) => m.BookComponent),
  },
  {
    path: 'appointments',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/appointments/appointments.component').then((m) => m.AppointmentsComponent),
  },
  { path: '', pathMatch: 'full', redirectTo: 'appointments' },
  { path: '**', redirectTo: 'appointments' },
];
