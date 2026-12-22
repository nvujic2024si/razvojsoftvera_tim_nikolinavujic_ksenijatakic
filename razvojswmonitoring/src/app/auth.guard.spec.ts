import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { Auth } from './auth';
import { authGuard, guestGuard } from './auth.guard';

describe('guards', () => {
  const prijavljen = signal(false);
  const pokreni = (guard: typeof authGuard) =>
    TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));

  beforeEach(() => {
    prijavljen.set(false);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: Auth, useValue: { isLoggedIn: prijavljen } }]
    });
  });

  it('authGuard: neprijavljenog šalje na /login', () => {
    const rezultat = pokreni(authGuard) as UrlTree;
    expect(rezultat.toString()).toBe('/login');
  });

  it('authGuard: prijavljenog propušta', () => {
    prijavljen.set(true);
    expect(pokreni(authGuard)).toBe(true);
  });

  it('guestGuard: prijavljenog sa login stranice šalje na monitoring', () => {
    prijavljen.set(true);
    expect((pokreni(guestGuard) as UrlTree).toString()).toBe('/monitoring');
  });

  it('guestGuard: neprijavljenog propušta na login', () => {
    expect(pokreni(guestGuard)).toBe(true);
  });
});
