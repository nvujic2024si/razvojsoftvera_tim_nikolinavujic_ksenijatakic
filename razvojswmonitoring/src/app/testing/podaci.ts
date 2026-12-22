import { MonitoringTermina, Termin } from '../models';

// pomoćni podaci za testove
export function lt(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export const sat = (h: number) => lt(new Date(Date.now() + h * 3600_000));

export function termin(id: number, od: number, doH: number, ucionica = '301'): Termin {
  return {
    terminId: id,
    ucionica,
    vremePocetka: sat(od),
    vremeZavrsetka: sat(doH),
    provera: {
      proveraId: 1,
      tipProvere: 'KOLOKVIJUM',
      predmet: { predmetId: 1, nazivPredmeta: 'Programiranje 1', kodPredmeta: 'P1' },
      rok: { rokId: 1, nazivRoka: 'Prvi kolokvijum', godina: 2026 }
    }
  };
}

export function monitoring(): MonitoringTermina {
  const student = (id: number, ime: string, prezime: string, indeks: string) =>
    ({ korisnikId: id, ime, prezime, brojIndeksa: indeks, uloga: 'STUDENT' as const, email: `${ime}@raf.rs` });
  return {
    terminId: 1,
    ucionica: '301',
    vremePocetka: sat(-1),
    vremeZavrsetka: sat(1),
    ukupnoPrijavljenih: 3,
    ukupnoPreuzeto: 2,
    ukupnoPredato: 1,
    prosecnoVremeIzradeMinuta: 42,
    studenti: [
      { student: student(2, 'Ana', 'Anić', 'RN 23/2024'), grupa: 'A', status: 'PREDAT',
        vremePreuzimanja: sat(-0.9), vremePredaje: sat(-0.2), trajanjeMinuta: 42 },
      { student: student(3, 'Petar', 'Petrović', 'RN 24/2024'), grupa: 'A', status: 'U_IZRADI',
        vremePreuzimanja: sat(-0.5), vremePredaje: null, trajanjeMinuta: null },
      { student: student(4, 'Mila', 'Milić', 'RN 25/2024'), grupa: 'B', status: 'NIJE_PREUZEO',
        vremePreuzimanja: null, vremePredaje: null, trajanjeMinuta: null }
    ]
  };
}
