import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from './environments/environment';
import { LoginOdgovor, MonitoringTermina, Termin } from './models';

// Jedino mesto gde se zove REST API. JWT dodaje auth interceptor, pa ovde nema headers.
@Injectable({
  providedIn: 'root'
})
export class Api {
  private http = inject(HttpClient);
  private apiUrl = environment.apiUrl;

  login(email: string, lozinka: string): Observable<LoginOdgovor> {
    return this.http.post<LoginOdgovor>(`${this.apiUrl}/auth/login`, { email, lozinka });
  }

  getSviTermini(): Observable<Termin[]> {
    return this.http.get<Termin[]>(`${this.apiUrl}/termin/all`);
  }

  getMonitoringZaTermin(terminId: number): Observable<MonitoringTermina> {
    return this.http.get<MonitoringTermina>(`${this.apiUrl}/monitoring/termin/${terminId}`);
  }
}
