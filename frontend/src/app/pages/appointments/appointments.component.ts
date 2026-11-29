import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { AlertComponent } from '../../ui/alert.component';
import { AppointmentsTableComponent } from './appointments-table.component';
import type { CancelRequest } from './appointments-table.component';
import { AppointmentsStore } from './appointments.store';

@Component({
  selector: 'app-appointments',
  imports: [AlertComponent, AppointmentsTableComponent],
  providers: [AppointmentsStore],
  templateUrl: './appointments.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentsComponent {
  protected readonly store = inject(AppointmentsStore);
  protected readonly auth = inject(AuthService);

  protected onRetry(): void {
    void this.store.load();
  }

  protected onCancel(request: CancelRequest): void {
    void this.store.cancel(request.id, request.reason);
  }

  protected onMove(): void {
    void this.store.move();
  }
}
