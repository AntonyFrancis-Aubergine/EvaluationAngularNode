import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import type { Appointment, DayAvailability, Doctor, NewAppointment, User } from './models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  doctors(q = ''): Observable<Doctor[]> {
    const params = q ? new HttpParams().set('q', q) : undefined;
    return this.http.get<Doctor[]>(`${this.base}/doctors`, { params });
  }

  availability(doctorId: string, date: string): Observable<DayAvailability[]> {
    const params = new HttpParams().set('date', date);
    return this.http.get<DayAvailability[]>(`${this.base}/doctors/${doctorId}/availability`, { params });
  }

  patients(): Observable<Pick<User, '_id' | 'name' | 'email'>[]> {
    return this.http.get<Pick<User, '_id' | 'name' | 'email'>[]>(`${this.base}/users/patients`);
  }

  appointments(): Observable<Appointment[]> {
    return this.http.get<Appointment[]>(`${this.base}/appointments`);
  }

  book(body: NewAppointment): Observable<Appointment> {
    return this.http.post<Appointment>(`${this.base}/appointments`, body);
  }

  cancel(id: string, reason: string): Observable<Appointment> {
    return this.http.post<Appointment>(`${this.base}/appointments/${id}/cancel`, { reason });
  }
}
