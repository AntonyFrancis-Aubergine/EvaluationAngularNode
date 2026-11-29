import type { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';
import { patientGuard } from './core/patient.guard';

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
  {
    path: 'waitlist',
    canActivate: [authGuard, patientGuard],
    loadComponent: () => import('./pages/waitlist/waitlist.component').then((m) => m.WaitlistComponent),
  },
  { path: '', pathMatch: 'full', redirectTo: 'appointments' },
  { path: '**', redirectTo: 'appointments' },
];
