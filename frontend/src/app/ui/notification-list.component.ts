import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { AppError } from '../core/error-message';
import type { NotificationRow } from '../core/notifications.store';
import { AlertComponent } from './alert.component';

// The panel under the bell: the notifications, newest first. It only says what the user chose; the store does the work.
@Component({
  selector: 'app-notification-list',
  imports: [AlertComponent],
  templateUrl: './notification-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationListComponent {
  readonly rows = input.required<NotificationRow[]>();
  readonly loading = input(false);
  readonly error = input<AppError | null>(null);
  readonly markingId = input<string | null>(null);
  readonly markingAll = input(false);
  readonly hasUnread = input(false);
  readonly retry = output();
  readonly markRead = output<string>();
  readonly markAll = output();
}
