import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { Auth } from './auth';

// stranice za prijavljene: ako nije prijavljen, guard vraća UrlTree i router ga šalje na /login
export const authGuard: CanActivateFn = () => {
  return inject(Auth).isLoggedIn() ? true : inject(Router).createUrlTree(['/login']);
};

// login stranica: već prijavljen korisnik ide pravo na monitoring
export const guestGuard: CanActivateFn = () => {
  return inject(Auth).isLoggedIn() ? inject(Router).createUrlTree(['/monitoring']) : true;
};
