// Tipovi odgovaraju JSON-u koji vraća Spring Boot server

export type Uloga = 'STUDENT' | 'NASTAVNIK';
export type TipProvere = 'KOLOKVIJUM' | 'ISPIT';
export type StatusStudenta = 'NIJE_PREUZEO' | 'U_IZRADI' | 'PREDAT';
export type StatusTermina = 'PREDSTOJECI' | 'U_TOKU' | 'ZAVRSEN';

export interface LoginOdgovor {
  token: string;
  istice: string; // Instant, ISO string
  uloga: Uloga;
}

export interface Predmet {
  predmetId: number;
  nazivPredmeta: string;
  kodPredmeta: string;
}

export interface Rok {
  rokId: number;
  nazivRoka: string;
  godina: number;
}

export interface Provera {
  proveraId: number;
  tipProvere: TipProvere;
  predmet: Predmet;
  rok: Rok;
}

// LocalDateTime sa servera stiže kao "2026-12-07T10:30:00" (bez vremenske zone)
export interface Termin {
  terminId: number;
  ucionica: string;
  vremePocetka: string;
  vremeZavrsetka: string;
  provera: Provera;
}

export interface Korisnik {
  korisnikId: number;
  ime: string;
  prezime: string;
  brojIndeksa: string | null;
  uloga: Uloga;
  email: string;
}

export interface StatusStudentaRed {
  student: Korisnik;
  grupa: string;
  status: StatusStudenta;
  vremePreuzimanja: string | null;
  vremePredaje: string | null;
  trajanjeMinuta: number | null; // samo kad je rad predat
}

export interface MonitoringTermina {
  terminId: number;
  ucionica: string;
  vremePocetka: string;
  vremeZavrsetka: string;
  ukupnoPrijavljenih: number;
  ukupnoPreuzeto: number;
  ukupnoPredato: number;
  prosecnoVremeIzradeMinuta: number | null; // null dok niko nije predao
  studenti: StatusStudentaRed[];
}
