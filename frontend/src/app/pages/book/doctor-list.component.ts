import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { Doctor } from '../../core/models';

@Component({
  selector: 'app-doctor-list',
  templateUrl: './doctor-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorListComponent {
  readonly doctors = input.required<Doctor[]>();
  readonly chosenId = input<string | null>(null);
  readonly pick = output<Doctor>();
}
