import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { Auth } from './auth';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  private router = inject(Router);
  private auth = inject(Auth);

  protected isLoggedIn = this.auth.isLoggedIn;
  protected email = this.auth.email;

  odjaviSe() {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
