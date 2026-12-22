import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Api } from './api';
import { environment } from './environments/environment';

describe('Api', () => {
  let api: Api;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(Api);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('login šalje email i lozinku', () => {
    api.login('a@raf.rs', 'tajna').subscribe();
    const req = http.expectOne(`${environment.apiUrl}/auth/login`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'a@raf.rs', lozinka: 'tajna' });
    req.flush({});
  });

  it('monitoring čita podatke za izabrani termin', () => {
    api.getMonitoringZaTermin(7).subscribe();
    const req = http.expectOne(`${environment.apiUrl}/monitoring/termin/7`);
    expect(req.request.method).toBe('GET');
    req.flush({});
  });
});
