import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it('shows no header when nobody is logged in', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('header')).toBeNull();
  });

  it('shows the logged-in user and role in the header', () => {
    localStorage.setItem(
      'clinicslot.user',
      JSON.stringify({ _id: '1', name: 'Asha', email: 'asha@clinic.test', role: 'patient', timezone: 'Asia/Kolkata' }),
    );
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    const who: HTMLElement = fixture.nativeElement.querySelector('header .who');
    expect(who.textContent).toContain('Asha');
    expect(who.textContent).toContain('patient');
  });
});
