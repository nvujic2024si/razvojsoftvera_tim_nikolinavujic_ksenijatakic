import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { Api } from '../api';
import { monitoring, termin } from '../testing/podaci';
import { Monitoring } from './monitoring';

describe('Monitoring', () => {
  let fixture: ComponentFixture<Monitoring>;
  const api = { getSviTermini: vi.fn(), getMonitoringZaTermin: vi.fn() };

  async function pokreni(id: string | null = '1') {
    await TestBed.configureTestingModule({
      imports: [Monitoring],
      providers: [
        provideRouter([]),
        { provide: Api, useValue: api },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap(id ? { id } : {})) } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(Monitoring);
    // prvi zahtev kreće iz tajmera (timer(0)), pa čekamo jedan krug
    await new Promise(r => setTimeout(r, 30));
    await fixture.whenStable();
  }

  const tekst = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const redovi = () => fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLElement>;

  beforeEach(() => {
    api.getSviTermini.mockReset().mockReturnValue(of([termin(1, -1, 1)]));
    api.getMonitoringZaTermin.mockReset().mockReturnValue(of(monitoring()));
  });

  it('prikazuje brojeve preuzetih i predatih radova i prosečno vreme', async () => {
    await pokreni();
    expect(api.getMonitoringZaTermin).toHaveBeenCalledWith(1);
    const kartice = Array.from(fixture.nativeElement.querySelectorAll('.stat-card') as NodeListOf<HTMLElement>)
      .map(k => [k.querySelector('h2')!.textContent!.trim(), k.querySelector('.stat-broj')!.textContent!.replace(/\s+/g, ' ').trim()]);
    expect(kartice[0]).toEqual(['Prijavljeni', '3']);
    expect(kartice[1]).toEqual(['Preuzeli', '2 / 3']);
    expect(kartice[2]).toEqual(['Predali', '1 / 3']);
    expect(kartice[3]).toEqual(['Prosečno vreme izrade', '42 min']);
  });

  it('prikazuje status svakog studenta (u izradi, predat rad)', async () => {
    await pokreni();
    expect(redovi().length).toBe(3);
    expect(tekst()).toContain('Predat rad');
    expect(tekst()).toContain('U izradi');
    expect(tekst()).toContain('Nije preuzeo');
  });

  it('filter po statusu sužava spisak', async () => {
    await pokreni();
    fixture.componentInstance.filter.set('U_IZRADI');
    await fixture.whenStable();
    expect(redovi().length).toBe(1);
    expect(redovi()[0].textContent).toContain('Petrović');
  });

  it('pretraga traži po imenu i indeksu', async () => {
    await pokreni();
    fixture.componentInstance.pretraga.set('rn 25');
    await fixture.whenStable();
    expect(redovi().length).toBe(1);
    expect(redovi()[0].textContent).toContain('Milić');
  });

  it('osvežava podatke sam, bez ručnog učitavanja', async () => {
    vi.useFakeTimers();
    try {
      await TestBed.configureTestingModule({
        imports: [Monitoring],
        providers: [
          provideRouter([]),
          { provide: Api, useValue: api },
          { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: '1' })) } }
        ]
      }).compileComponents();
      TestBed.createComponent(Monitoring);
      await vi.advanceTimersByTimeAsync(1);
      expect(api.getMonitoringZaTermin).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(5000);
      expect(api.getMonitoringZaTermin).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(5000);
      expect(api.getMonitoringZaTermin).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('kad server padne zadržava poslednje podatke i javlja da nema veze', async () => {
    await pokreni();
    api.getMonitoringZaTermin.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    fixture.componentInstance.osvezi();
    await fixture.whenStable();
    expect(fixture.componentInstance.nemaVeze()).toBe(true);
    expect(redovi().length).toBe(3);
    expect(tekst()).toContain('Nema veze sa serverom');
  });

  it('nepostojeći termin (404) prikazuje poruku servera', async () => {
    api.getMonitoringZaTermin.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: { detail: 'Ne postoji Termin sa id: 1' } })));
    await pokreni();
    expect(tekst()).toContain('Ne postoji Termin sa id: 1');
  });

  it('bez izabranog termina otvara onaj koji je u toku', async () => {
    api.getSviTermini.mockReturnValue(of([termin(1, -50, -48), termin(2, -1, 1), termin(3, 24, 26)]));
    await TestBed.configureTestingModule({
      imports: [Monitoring],
      providers: [
        provideRouter([]),
        { provide: Api, useValue: api },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({})) } }
      ]
    }).compileComponents();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.createComponent(Monitoring);
    await new Promise(r => setTimeout(r, 10));
    expect(navigate).toHaveBeenCalledWith(['/monitoring', 2], { replaceUrl: true });
  });

  it('bez ijednog termina nudi pravljenje prvog', async () => {
    api.getSviTermini.mockReturnValue(of([]));
    await pokreni(null);
    expect(tekst()).toContain('Napravi prvi termin');
  });
});
