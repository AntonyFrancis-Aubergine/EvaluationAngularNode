import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { Slot } from '../../core/models';

@Component({
  selector: 'app-slot-picker',
  templateUrl: './slot-picker.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SlotPickerComponent {
  readonly slots = input.required<Slot[]>();
  readonly loading = input(false);
  readonly doctorName = input('');
  // startsAt of the chosen slot
  readonly chosenTime = input<string | null>(null);
  readonly pick = output<Slot>();
}
