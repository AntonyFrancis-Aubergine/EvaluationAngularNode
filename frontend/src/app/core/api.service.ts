import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import type { RescheduleBody, WaitlistBody } from 'clinicslot-shared';
import type { Appointment, AppNotification, DayAvailability, Doctor, NewAppointment, User, WaitlistEntry } from './models';

// Every call to the API, as a Promise: a request is one answer, so it needs no stream.
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  doctors(q = ''): Promise<Doctor[]> {
    const params = q ? new HttpParams().set('q', q) : undefined;
    return firstValueFrom(this.http.get<Doctor[]>(`${this.base}/doctors`, { params }));
  }

  availability(doctorId: string, date: string): Promise<DayAvailability[]> {
    const params = new HttpParams().set('date', date);
    return firstValueFrom(this.http.get<DayAvailability[]>(`${this.base}/doctors/${doctorId}/availability`, { params }));
  }

  patients(): Promise<Pick<User, '_id' | 'name' | 'email'>[]> {
    return firstValueFrom(this.http.get<Pick<User, '_id' | 'name' | 'email'>[]>(`${this.base}/users/patients`));
  }

  appointments(): Promise<Appointment[]> {
    return firstValueFrom(this.http.get<Appointment[]>(`${this.base}/appointments`));
  }

  book(body: NewAppointment): Promise<Appointment> {
    return firstValueFrom(this.http.post<Appointment>(`${this.base}/appointments`, body));
  }

  cancel(id: string, reason: string): Promise<Appointment> {
    return firstValueFrom(this.http.post<Appointment>(`${this.base}/appointments/${id}/cancel`, { reason }));
  }

  reschedule(id: string, body: RescheduleBody): Promise<Appointment> {
    return firstValueFrom(this.http.post<Appointment>(`${this.base}/appointments/${id}/reschedule`, body));
  }

  unreadNotifications(): Promise<{ count: number }> {
    return firstValueFrom(this.http.get<{ count: number }>(`${this.base}/notifications/unread-count`));
  }

  notifications(): Promise<AppNotification[]> {
    return firstValueFrom(this.http.get<AppNotification[]>(`${this.base}/notifications`));
  }

  markNotificationRead(id: string): Promise<AppNotification> {
    return firstValueFrom(this.http.post<AppNotification>(`${this.base}/notifications/${id}/read`, {}));
  }

  markAllNotificationsRead(): Promise<{ updated: number }> {
    return firstValueFrom(this.http.post<{ updated: number }>(`${this.base}/notifications/read-all`, {}));
  }

  joinWaitlist(body: WaitlistBody): Promise<WaitlistEntry> {
    return firstValueFrom(this.http.post<WaitlistEntry>(`${this.base}/waitlist`, body));
  }

  waitlist(): Promise<WaitlistEntry[]> {
    return firstValueFrom(this.http.get<WaitlistEntry[]>(`${this.base}/waitlist`));
  }

  leaveWaitlist(id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${this.base}/waitlist/${id}`));
  }
}
