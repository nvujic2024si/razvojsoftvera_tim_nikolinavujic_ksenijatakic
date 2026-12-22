import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Api } from './api';
import { Auth } from './auth';

describe('Auth', () => {
  const istice = () => new Date(Date.now() + 3600_000).toISOString();

  function napravi(odgovor: object = {}) {
    TestBed.configureTestingModule({
      providers: [{ provide: Api, useValue: { login: () => of(odgovor) } }]
    });
    return TestBed.inject(Auth);
  }

  beforeEach(() => localStorage.clear());

  it('nastavnik se prijavljuje i token se čuva', () => {
    const auth = napravi({ token: 'abc', istice: istice(), uloga: 'NASTAVNIK' });
    expect(auth.isLoggedIn()).toBe(false);
    auth.login('n@raf.rs', 'x').subscribe();
    expect(auth.isLoggedIn()).toBe(true);
    expect(auth.token).toBe('abc');
    expect(localStorage.getItem('token')).toBe('abc');
  });

  it('nalog studenta se odbija i token se ne čuva', () => {
    const auth = napravi({ token: 'abc', istice: istice(), uloga: 'STUDENT' });
    let poruka = '';
    auth.login('s@raf.rs', 'x').subscribe({ error: (e: Error) => (poruka = e.message) });
    expect(poruka).toContain('nastavnicima');
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('odjava briše token', () => {
    const auth = napravi({ token: 'abc', istice: istice(), uloga: 'NASTAVNIK' });
    auth.login('n@raf.rs', 'x').subscribe();
    auth.logout();
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('sačuvan token preživi ponovno pokretanje aplikacije', () => {
    localStorage.setItem('token', 'stari');
    localStorage.setItem('istice', istice());
    expect(napravi().token).toBe('stari');
  });

  it('istekao token se ne koristi', () => {
    localStorage.setItem('token', 'stari');
    localStorage.setItem('istice', new Date(Date.now() - 1000).toISOString());
    expect(napravi().isLoggedIn()).toBe(false);
  });
});
