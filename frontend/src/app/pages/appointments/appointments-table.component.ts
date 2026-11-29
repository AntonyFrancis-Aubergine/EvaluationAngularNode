import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Slot } from '../../core/models';
import type { AppointmentRow } from './appointments.store';
import type { RescheduleView } from './reschedule.store';
import { CancelActionComponent } from './cancel-action.component';
import { ReschedulePanelComponent } from './reschedule-panel.component';

export interface CancelRequest {
  id: string;
  reason: string;
}

@Component({
  selector: 'app-appointments-table',
  imports: [RouterLink, CancelActionComponent, ReschedulePanelComponent],
  templateUrl: './appointments-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentsTableComponent {
  readonly rows = input.required<AppointmentRow[]>();
  readonly showPatient = input(false);
  readonly cancellingId = input<string | null>(null);
  readonly cancelRequest = output<CancelRequest>();
  // The open Reschedule panel, if any, and what the user does in it
  readonly reschedule = input<RescheduleView | null>(null);
  readonly rescheduleOpen = output<string>();
  readonly rescheduleDate = output<string>();
  readonly reschedulePick = output<Slot>();
  readonly rescheduleRetry = output();
  readonly rescheduleMove = output();
  readonly rescheduleClose = output();
}
