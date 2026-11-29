import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { PATIENT_WINDOW_DAYS } from 'clinicslot-shared';
import { AuthService } from '../../core/auth.service';
import { clinicDayPlus, clinicToday } from '../../core/format-time';
import type { Doctor, Slot } from '../../core/models';
import { AlertComponent } from '../../ui/alert.component';
import { BookStore } from './book.store';
import { DoctorListComponent } from './doctor-list.component';
import { SlotPickerComponent } from './slot-picker.component';

@Component({
  selector: 'app-book',
  imports: [ReactiveFormsModule, AlertComponent, DoctorListComponent, SlotPickerComponent],
  providers: [BookStore],
  templateUrl: './book.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookComponent {
  protected readonly store = inject(BookStore);
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly today = clinicToday();
  // A patient can book up to 30 clinic days ahead (rule 6); staff have no limit, so their picker has no maximum.
  protected readonly maxDate = this.auth.isStaff() ? null : clinicDayPlus(PATIENT_WINDOW_DAYS);

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly search = this.fb.control('');
  protected readonly form = this.fb.group({ patientId: '', date: this.today, reason: '' });
  private readonly patientId = toSignal(this.form.controls.patientId.valueChanges, { initialValue: '' });

  protected readonly chosenDoctorId = computed(() => this.store.doctor()?._id ?? null);
  protected readonly chosenSlotTime = computed(() => this.store.slot()?.startsAt ?? null);
  // The button needs a chosen slot, a patient for staff, and no booking already on its way
  protected readonly canBook = computed(
    () => !!this.store.slot() && !this.store.saving() && !(this.auth.isStaff() && !this.patientId()),
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.search.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe((q) => this.store.search(q));
    this.form.controls.date.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe((date) => this.store.loadSlots(date));
  }

  protected onPickDoctor(doctor: Doctor): void {
    this.store.pickDoctor(doctor, this.form.controls.date.value);
  }

  protected onPickSlot(slot: Slot): void {
    this.store.chooseSlot(slot);
  }

  protected onRetryDoctors(): void {
    this.store.retryDoctors();
  }

  protected onRetryPatients(): void {
    void this.store.loadPatients();
  }

  protected onRetrySlots(): void {
    this.store.loadSlots(this.form.controls.date.value);
  }

  protected async onBook(): Promise<void> {
    if (await this.store.book(this.form.getRawValue())) await this.router.navigate(['/appointments']);
  }

  protected async onJoinWaitlist(): Promise<void> {
    if (await this.store.joinWaitlist(this.form.controls.date.value)) await this.router.navigate(['/waitlist']);
  }
}
