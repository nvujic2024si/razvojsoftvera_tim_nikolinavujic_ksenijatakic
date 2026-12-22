import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, map } from 'rxjs';
import { Api } from './api';

const KEY_TOKEN = 'token';
const KEY_ULOGA = 'uloga';
const KEY_ISTICE = 'istice';
const KEY_EMAIL = 'email';

@Injectable({
  providedIn: 'root'
})
export class Auth {
  private api = inject(Api);

  // stanje prijave pamtimo u localStorage, da prijava preživi osvežavanje stranice
  private tokenState = signal<string | null>(this.procitajToken());
  private emailState = signal<string>(localStorage.getItem(KEY_EMAIL) ?? '');

  readonly email = this.emailState.asReadonly();
  readonly isLoggedIn = computed(() => this.tokenState() !== null);

  get token(): string | null {
    return this.tokenState();
  }

  // Monitoring je samo za nastavnike: nalog studenta se odbija i token se ne čuva.
  login(email: string, lozinka: string): Observable<void> {
    return this.api.login(email, lozinka).pipe(
      map(odgovor => {
        if (odgovor.uloga !== 'NASTAVNIK') {
          throw new Error('Monitoring je dostupan samo nastavnicima.');
        }
        localStorage.setItem(KEY_TOKEN, odgovor.token);
        localStorage.setItem(KEY_ULOGA, odgovor.uloga);
        localStorage.setItem(KEY_ISTICE, odgovor.istice);
        localStorage.setItem(KEY_EMAIL, email);
        this.tokenState.set(odgovor.token);
        this.emailState.set(email);
      })
    );
  }

  logout(): void {
    [KEY_TOKEN, KEY_ULOGA, KEY_ISTICE, KEY_EMAIL].forEach(k => localStorage.removeItem(k));
    this.tokenState.set(null);
    this.emailState.set('');
  }

  // vraća sačuvani token samo ako nije istekao
  private procitajToken(): string | null {
    const token = localStorage.getItem(KEY_TOKEN);
    const istice = localStorage.getItem(KEY_ISTICE);
    if (!token || !istice || new Date(istice).getTime() <= Date.now()) {
      return null;
    }
    return token;
  }
}
