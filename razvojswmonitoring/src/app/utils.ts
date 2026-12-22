import { HttpErrorResponse } from '@angular/common/http';
import { StatusTermina, Termin } from './models';

// "2026-12-07T10:30:00" -> ms. Bez oznake zone JavaScript to tumači kao lokalno vreme,
// isto kao što server čuva LocalDateTime.
export function uMillis(vreme: string): number {
  return new Date(vreme).getTime();
}

export function statusTermina(pocetak: string, kraj: string, now: number): StatusTermina {
  if (now < uMillis(pocetak)) return 'PREDSTOJECI';
  if (now > uMillis(kraj)) return 'ZAVRSEN';
  return 'U_TOKU';
}

// Termin koji treba otvoriti kad korisnik uđe na /monitoring bez izabranog termina:
// onaj koji je u toku, inače najbliži predstojeći, inače poslednji završeni.
export function podrazumevaniTermin(termini: Termin[], now: number): Termin | null {
  const po = (s: StatusTermina) => termini.filter(t => statusTermina(t.vremePocetka, t.vremeZavrsetka, now) === s);
  const utoku = po('U_TOKU').sort((a, b) => uMillis(a.vremeZavrsetka) - uMillis(b.vremeZavrsetka));
  if (utoku.length) return utoku[0];
  const predstojeci = po('PREDSTOJECI').sort((a, b) => uMillis(a.vremePocetka) - uMillis(b.vremePocetka));
  if (predstojeci.length) return predstojeci[0];
  const zavrseni = po('ZAVRSEN').sort((a, b) => uMillis(b.vremePocetka) - uMillis(a.vremePocetka));
  return zavrseni[0] ?? null;
}

// 75 -> "1 h 15 min", 7 -> "7 min"
export function formatMinuta(minuta: number | null | undefined): string {
  if (minuta === null || minuta === undefined) return '—';
  const ukupno = Math.round(minuta);
  const sati = Math.floor(ukupno / 60);
  const min = ukupno % 60;
  return sati > 0 ? `${sati} h ${String(min).padStart(2, '0')} min` : `${min} min`;
}

// 3725000 -> "1:02:05"
export function formatOdbrojavanja(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sek = s % 60;
  const dvocifreno = (n: number) => String(n).padStart(2, '0');
  return `${h}:${dvocifreno(m)}:${dvocifreno(sek)}`;
}

// Server vraća ProblemDetail ({ detail: "..." }); status 0 znači da server uopšte nije odgovorio
export function porukaGreske(err: unknown, podrazumevana = 'Došlo je do greške.'): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Server nije dostupan.';
    const detail = err.error?.detail;
    if (typeof detail === 'string' && detail.length > 0) return detail;
  }
  return podrazumevana;
}
