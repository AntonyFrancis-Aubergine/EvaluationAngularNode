import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

// An error shown where the action happened. A temporary failure (no connection, 5xx) gets a Retry button.
@Component({
  selector: 'app-alert',
  templateUrl: './alert.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlertComponent {
  readonly message = input.required<string>();
  readonly retryable = input(false);
  readonly retry = output();
}
