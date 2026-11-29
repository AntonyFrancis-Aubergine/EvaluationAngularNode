import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AlertComponent } from '../../ui/alert.component';
import { WaitlistTableComponent } from './waitlist-table.component';
import { WaitlistStore } from './waitlist.store';

@Component({
  selector: 'app-waitlist',
  imports: [AlertComponent, WaitlistTableComponent],
  providers: [WaitlistStore],
  templateUrl: './waitlist.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitlistComponent {
  protected readonly store = inject(WaitlistStore);

  protected onRetry(): void {
    void this.store.load();
  }

  protected onRemove(id: string): void {
    void this.store.remove(id);
  }
}
