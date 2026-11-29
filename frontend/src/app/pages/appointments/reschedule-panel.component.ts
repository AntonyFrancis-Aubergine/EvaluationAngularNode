import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { Slot } from '../../core/models';
import { AlertComponent } from '../../ui/alert.component';
import { SlotPickerComponent } from '../book/slot-picker.component';
import type { RescheduleView } from './appointments.store';

// Pick a new date and one of the doctor's free times, then move the appointment. It only says what the user chose
// (a date, a time, move, close); the page does the work.
@Component({
  selector: 'app-reschedule-panel',
  imports: [ReactiveFormsModule, AlertComponent, SlotPickerComponent],
  templateUrl: './reschedule-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReschedulePanelComponent {
  readonly view = input.required<RescheduleView>();
  readonly dateChange = output<string>();
  readonly pick = output<Slot>();
  readonly retrySlots = output();
  readonly move = output();
  readonly dismiss = output();

  protected readonly date = new FormControl('', { nonNullable: true });
  protected readonly chosenDate = toSignal(this.date.valueChanges, { initialValue: '' });

  constructor() {
    this.date.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((date) => this.dateChange.emit(date));
  }

  protected onRetrySlots(): void {
    this.retrySlots.emit();
  }
}
