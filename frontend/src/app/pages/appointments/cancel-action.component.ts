import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

// "Cancel…", then an optional reason and a confirmation. It only says what the user chose; the page does the cancel.
@Component({
  selector: 'app-cancel-action',
  imports: [ReactiveFormsModule],
  templateUrl: './cancel-action.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CancelActionComponent {
  readonly sending = input(false);
  readonly confirm = output<string>();

  protected readonly asking = signal(false);
  protected readonly reason = new FormControl('', { nonNullable: true });

  protected onStart(): void {
    this.reason.reset();
    this.asking.set(true);
  }

  protected onConfirm(): void {
    this.confirm.emit(this.reason.value);
  }
}
