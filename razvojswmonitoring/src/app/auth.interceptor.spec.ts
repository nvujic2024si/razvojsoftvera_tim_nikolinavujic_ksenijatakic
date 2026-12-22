import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { Auth } from './auth';
import { authInterceptor } from './auth.interceptor';
import { environment } from './environments/environment';

describe('authInterceptor', () => {
  let http: HttpClient;
  let kontroler: HttpTestingController;
  const auth = { token: 'jwt-token' as string | null, logout: vi.fn() };

  beforeEach(() => {
    auth.token = 'jwt-token';
    auth.logout.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: Auth, useValue: auth }
      ]
    });
    http = TestBed.inject(HttpClient);
    kontroler = TestBed.inject(HttpTestingController);
  });

  afterEach(() => kontroler.verify());

  it('dodaje Bearer token na zahteve ka našem serveru', () => {
    http.get(`${environment.apiUrl}/termin/all`).subscribe();
    const req = kontroler.expectOne(`${environment.apiUrl}/termin/all`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer jwt-token');
    req.flush([]);
  });

  it('ne šalje token na tuđe adrese', () => {
    http.get('https://example.com/podaci').subscribe();
    const req = kontroler.expectOne('https://example.com/podaci');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('na 401 odjavljuje korisnika i vodi na login', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    http.get(`${environment.apiUrl}/termin/all`).subscribe({ error: () => undefined });
    kontroler.expectOne(`${environment.apiUrl}/termin/all`).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('pogrešna lozinka (401 na loginu) ne odjavljuje ništa', () => {
    http.post(`${environment.apiUrl}/auth/login`, {}).subscribe({ error: () => undefined });
    kontroler.expectOne(`${environment.apiUrl}/auth/login`).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.logout).not.toHaveBeenCalled();
  });
});
