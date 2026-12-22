import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from './environments/environment';
import { Auth } from './auth';

// Izvršava se za svaki HTTP zahtev: dodaje JWT u Authorization header,
// a ako server odgovori sa 401 (token istekao), odjavljuje korisnika.
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  const router = inject(Router);

  const zaNasServer = req.url.startsWith(environment.apiUrl);
  const jeLogin = req.url.endsWith('/auth/login');

  const zahtev = zaNasServer && auth.token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${auth.token}` } })
    : req;

  return next(zahtev).pipe(
    catchError(err => {
      if (err.status === 401 && zaNasServer && !jeLogin) {
        auth.logout();
        router.navigate(['/login']);
      }
      return throwError(() => err);
    })
  );
};
