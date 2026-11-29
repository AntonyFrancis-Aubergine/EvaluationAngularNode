import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { WaitlistRow } from './waitlist.store';

@Component({
  selector: 'app-waitlist-table',
  templateUrl: './waitlist-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitlistTableComponent {
  readonly rows = input.required<WaitlistRow[]>();
  readonly removingId = input<string | null>(null);
  readonly remove = output<string>();
}
