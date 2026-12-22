import { Routes } from '@angular/router';
import { Login } from './login/login';
import { Monitoring } from './monitoring/monitoring';
import { authGuard, guestGuard } from './auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'monitoring', pathMatch: 'full' },
  { path: 'login', component: Login, canActivate: [guestGuard] },
  // /monitoring otvara termin koji je u toku, a /monitoring/5 tačno termin 5 (može da se podeli kao link)
  { path: 'monitoring', component: Monitoring, canActivate: [authGuard] },
  { path: 'monitoring/:id', component: Monitoring, canActivate: [authGuard] },
  { path: '**', redirectTo: 'monitoring' }
];
