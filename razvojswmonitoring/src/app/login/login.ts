import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Auth } from '../auth';
import { porukaGreske } from '../utils';

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login {
  private auth = inject(Auth);
  private router = inject(Router);

  // Signali za formu
  email = signal('');
  lozinka = signal('');

  // Signali za prikaz greške i učitavanja
  greska = signal('');
  ucitavanje = signal(false);

  prijaviSe() {
    if (!this.email() || !this.lozinka() || this.ucitavanje()) return;

    this.greska.set('');
    this.ucitavanje.set(true);

    this.auth.login(this.email().trim(), this.lozinka()).subscribe({
      next: () => {
        this.ucitavanje.set(false);
        this.router.navigate(['/monitoring']);
      },
      error: (err) => {
        this.ucitavanje.set(false);
        // nalog studenta: poruka iz Auth; ostalo: ProblemDetail sa servera ili "server nije dostupan"
        this.greska.set(err instanceof Error ? err.message : porukaGreske(err, 'Prijava nije uspela. Proverite podatke.'));
      }
    });
  }
}
