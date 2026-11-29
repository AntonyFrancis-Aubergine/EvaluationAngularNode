import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NotificationsStore } from '../core/notifications.store';
import { NotificationListComponent } from './notification-list.component';

// The bell in the header, with the unread count. Opening it loads the list. It lives in the header, on every page,
// so it uses the store that lasts the whole session (D-030) instead of one provided by a page.
@Component({
  selector: 'app-notification-bell',
  imports: [NotificationListComponent],
  templateUrl: './notification-bell.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'onEscape()' },
})
export class NotificationBellComponent {
  protected readonly store = inject(NotificationsStore);
  protected readonly open = signal(false);
  protected readonly label = computed(() =>
    this.store.count() > 0 ? `Notifications, ${this.store.count()} unread` : 'Notifications',
  );
  protected readonly hasUnread = computed(() => this.store.rows().some((row) => !row.read));

  protected onToggle(): void {
    const opening = !this.open();
    this.open.set(opening);
    if (opening) void this.store.load();
  }

  protected onEscape(): void {
    this.open.set(false);
  }

  protected onRetry(): void {
    void this.store.load();
  }

  protected onMarkRead(id: string): void {
    void this.store.markRead(id);
  }

  protected onMarkAll(): void {
    void this.store.markAllRead();
  }
}
