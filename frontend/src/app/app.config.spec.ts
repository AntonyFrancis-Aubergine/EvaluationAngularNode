import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { appConfig } from './app.config';
import { AuthService } from './core/auth.service';
import { settle } from './testing';
import { environment } from '../environments/environment';

describe('app config', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
  });

  it('updates the screen when a signal changes, without zone.js and without a manual detectChanges', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    await settle(fixture);
    expect(fixture.nativeElement.querySelector('header')).toBeNull();

    void TestBed.inject(AuthService).login('asha@clinic.test', 'password123');
    TestBed.inject(HttpTestingController)
      .expectOne(`${environment.apiUrl}/auth/login`)
      .flush({ token: 't', user: { _id: '1', name: 'Asha', email: 'asha@clinic.test', role: 'patient', timezone: 'Asia/Kolkata' } });
    await settle(fixture);

    expect(fixture.nativeElement.querySelector('header .who')?.textContent).toContain('Asha');
  });
});
