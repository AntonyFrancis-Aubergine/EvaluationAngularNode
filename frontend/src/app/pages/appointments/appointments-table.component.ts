import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CancelActionComponent } from './cancel-action.component';
import type { AppointmentRow } from './appointments.store';

export interface CancelRequest {
  id: string;
  reason: string;
}

@Component({
  selector: 'app-appointments-table',
  imports: [RouterLink, CancelActionComponent],
  templateUrl: './appointments-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentsTableComponent {
  readonly rows = input.required<AppointmentRow[]>();
  readonly showPatient = input(false);
  readonly cancellingId = input<string | null>(null);
  readonly cancelRequest = output<CancelRequest>();
}
