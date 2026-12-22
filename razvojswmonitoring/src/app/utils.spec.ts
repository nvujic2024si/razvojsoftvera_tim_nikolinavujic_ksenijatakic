import { HttpErrorResponse } from '@angular/common/http';
import { formatMinuta, formatOdbrojavanja, podrazumevaniTermin, porukaGreske, statusTermina } from './utils';
import { termin } from './testing/podaci';

describe('utils', () => {
  describe('statusTermina', () => {
    const pocetak = '2026-12-07T10:00:00';
    const kraj = '2026-12-07T12:00:00';
    const u = (vreme: string) => new Date(vreme).getTime();

    it('pre početka je PREDSTOJECI', () => {
      expect(statusTermina(pocetak, kraj, u('2026-12-07T09:59:59'))).toBe('PREDSTOJECI');
    });
    it('između početka i kraja je U_TOKU', () => {
      expect(statusTermina(pocetak, kraj, u('2026-12-07T11:00:00'))).toBe('U_TOKU');
    });
    it('posle kraja je ZAVRSEN', () => {
      expect(statusTermina(pocetak, kraj, u('2026-12-07T12:00:01'))).toBe('ZAVRSEN');
    });
  });

  describe('podrazumevaniTermin', () => {
    it('bira termin koji je u toku', () => {
      const t = [termin(1, -5, -4), termin(2, 24, 26), termin(3, -1, 1)];
      expect(podrazumevaniTermin(t, Date.now())?.terminId).toBe(3);
    });
    it('bez termina u toku bira najbliži predstojeći', () => {
      const t = [termin(1, -5, -4), termin(2, 48, 50), termin(3, 5, 7)];
      expect(podrazumevaniTermin(t, Date.now())?.terminId).toBe(3);
    });
    it('ako su svi završeni bira poslednji', () => {
      const t = [termin(1, -50, -48), termin(2, -5, -4)];
      expect(podrazumevaniTermin(t, Date.now())?.terminId).toBe(2);
    });
    it('za prazan spisak vraća null', () => {
      expect(podrazumevaniTermin([], Date.now())).toBeNull();
    });
  });

  describe('formatMinuta', () => {
    it('prikazuje minute', () => expect(formatMinuta(7)).toBe('7 min'));
    it('prikazuje sate i minute', () => expect(formatMinuta(75)).toBe('1 h 15 min'));
    it('zaokružuje prosek', () => expect(formatMinuta(32.6)).toBe('33 min'));
    it('za null vraća crticu', () => expect(formatMinuta(null)).toBe('—'));
  });

  describe('formatOdbrojavanja', () => {
    it('formatira h:mm:ss', () => expect(formatOdbrojavanja(3725000)).toBe('1:02:05'));
    it('ne ide ispod nule', () => expect(formatOdbrojavanja(-5000)).toBe('0:00:00'));
  });

  describe('porukaGreske', () => {
    it('server nedostupan', () => {
      expect(porukaGreske(new HttpErrorResponse({ status: 0 }))).toBe('Server nije dostupan.');
    });
    it('uzima detail iz ProblemDetail odgovora', () => {
      const err = new HttpErrorResponse({ status: 400, error: { detail: 'Neispravni podaci' } });
      expect(porukaGreske(err)).toBe('Neispravni podaci');
    });
    it('podrazumevana poruka kad detail ne postoji', () => {
      expect(porukaGreske(new HttpErrorResponse({ status: 500 }), 'Greška')).toBe('Greška');
    });
  });
});
