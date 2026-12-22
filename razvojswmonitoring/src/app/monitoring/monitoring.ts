import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, Subject, catchError, map, merge, switchMap, takeWhile, tap, timer } from 'rxjs';
import { Api } from '../api';
import { Clock } from '../clock';
import { environment } from '../environments/environment';
import { MonitoringTermina, StatusStudenta, StatusStudentaRed, StatusTermina, Termin } from '../models';
import { TrajanjePipe } from '../pipes/trajanje-pipe';
import { StatusBadge } from '../status-badge/status-badge';
import {
  formatMinuta, formatOdbrojavanja, podrazumevaniTermin, porukaGreske, statusTermina, uMillis
} from '../utils';

type Filter = 'SVI' | StatusStudenta;

interface GrupaTermina {
  naslov: string;
  termini: Termin[];
}

@Component({
  selector: 'app-monitoring',
  imports: [DatePipe, StatusBadge, TrajanjePipe],
  templateUrl: './monitoring.html',
  styleUrl: './monitoring.css'
})
export class Monitoring {
  private api = inject(Api);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private now = inject(Clock).now;

  protected readonly pollingSekundi = environment.pollingMs / 1000;

  sviTermini = signal<Termin[]>([]);
  terminiUcitani = signal(false);
  terminId = signal<number | null>(null);

  podaci = signal<MonitoringTermina | null>(null);
  ucitavanje = signal(true);
  // trajna greška (npr. termin ne postoji): tada prestajemo da osvežavamo
  greska = signal('');
  // privremena greška: server trenutno ne odgovara, a prikazujemo poslednje poznate podatke
  nemaVeze = signal(false);
  poslednjeOsvezavanje = signal<Date | null>(null);

  filter = signal<Filter>('SVI');
  pretraga = signal('');
  // studenti čiji se status upravo promenio (red kratko zasvetli)
  promenjeni = signal<ReadonlySet<number>>(new Set());

  readonly filteri: { vrednost: Filter; labela: string }[] = [
    { vrednost: 'SVI', labela: 'Svi' },
    { vrednost: 'NIJE_PREUZEO', labela: 'Nije preuzeo' },
    { vrednost: 'U_IZRADI', labela: 'U izradi' },
    { vrednost: 'PREDAT', labela: 'Predat rad' }
  ];

  // dugme "Osveži" ubacuje događaj u isti tok kao i tajmer
  private rucnoOsvezavanje = new Subject<void>();
  private prethodniStatusi = new Map<number, StatusStudenta>();
  private nePostoji = false;

  constructor() {
    this.route.paramMap.pipe(
      map(params => (params.get('id') === null ? null : Number(params.get('id')))),
      tap(id => this.resetuj(id)),
      // promena :id prekida stari tok (i njegov tajmer) i pokreće novi
      switchMap(id => id === null ? EMPTY : merge(timer(0, environment.pollingMs), this.rucnoOsvezavanje).pipe(
        takeWhile(() => !this.nePostoji),
        // switchMap: ako prethodni zahtev još traje, otkazuje se kad krene sledeći
        switchMap(() => this.api.getMonitoringZaTermin(id).pipe(
          // greška gasi samo ovaj zahtev, a ne i tajmer, pa sledeći pokušaj i dalje kreće
          catchError((err: HttpErrorResponse) => {
            this.obradiGresku(err);
            return EMPTY;
          })
        ))
      )),
      takeUntilDestroyed()
    ).subscribe(podaci => this.primeniPodatke(podaci));

    // tek posle pretplate na rutu, da znamo da li je termin već izabran u adresi
    this.ucitajTermine();
  }

  // ----- akcije

  izaberiTermin(event: Event) {
    const id = Number((event.target as HTMLSelectElement).value);
    this.router.navigate(['/monitoring', id]);
  }

  osvezi() {
    this.rucnoOsvezavanje.next();
  }

  postaviPretragu(event: Event) {
    this.pretraga.set((event.target as HTMLInputElement).value);
  }

  // ----- izvedene vrednosti (computed se preračunava samo kad se promeni signal koji čita)

  protected grupeTermina = computed<GrupaTermina[]>(() => {
    const now = this.now();
    const po = (s: StatusTermina) =>
      this.sviTermini().filter(t => statusTermina(t.vremePocetka, t.vremeZavrsetka, now) === s);
    return [
      { naslov: 'U toku', termini: po('U_TOKU').sort((a, b) => uMillis(a.vremeZavrsetka) - uMillis(b.vremeZavrsetka)) },
      { naslov: 'Predstojeći', termini: po('PREDSTOJECI').sort((a, b) => uMillis(a.vremePocetka) - uMillis(b.vremePocetka)) },
      { naslov: 'Završeni', termini: po('ZAVRSEN').sort((a, b) => uMillis(b.vremePocetka) - uMillis(a.vremePocetka)) }
    ].filter(g => g.termini.length > 0);
  });

  protected statusTermina = computed<StatusTermina | null>(() => {
    const p = this.podaci();
    return p ? statusTermina(p.vremePocetka, p.vremeZavrsetka, this.now()) : null;
  });

  protected odbrojavanje = computed(() => {
    const p = this.podaci();
    const status = this.statusTermina();
    if (!p || !status) return '';
    if (status === 'PREDSTOJECI') return 'Počinje za ' + formatOdbrojavanja(uMillis(p.vremePocetka) - this.now());
    if (status === 'U_TOKU') return 'Preostalo: ' + formatOdbrojavanja(uMillis(p.vremeZavrsetka) - this.now());
    return 'Termin je završen';
  });

  protected brojevi = computed(() => {
    const p = this.podaci();
    if (!p) return null;
    const nijePreuzelo = p.ukupnoPrijavljenih - p.ukupnoPreuzeto;
    const uIzradi = p.ukupnoPreuzeto - p.ukupnoPredato;
    const procenat = (n: number) => (p.ukupnoPrijavljenih === 0 ? 0 : (n / p.ukupnoPrijavljenih) * 100);
    return {
      nijePreuzelo,
      uIzradi,
      predatoProc: procenat(p.ukupnoPredato),
      uIzradiProc: procenat(uIzradi),
      nijePreuzeloProc: procenat(nijePreuzelo)
    };
  });

  protected prikazani = computed(() => {
    const p = this.podaci();
    if (!p) return [];
    const filter = this.filter();
    const trazeno = this.pretraga().trim().toLowerCase();

    return p.studenti
      .filter(s => filter === 'SVI' || s.status === filter)
      .filter(s => trazeno === '' || this.tekstZaPretragu(s).includes(trazeno))
      .sort((a, b) => a.grupa.localeCompare(b.grupa) || a.student.prezime.localeCompare(b.student.prezime));
  });

  protected brojPoFilteru(filter: Filter): number {
    const p = this.podaci();
    if (!p) return 0;
    return filter === 'SVI' ? p.studenti.length : p.studenti.filter(s => s.status === filter).length;
  }

  // dok je rad u izradi, vreme izrade se računa uživo od trenutka preuzimanja
  protected vremeIzrade(s: StatusStudentaRed): string {
    if (s.status === 'PREDAT') return formatMinuta(s.trajanjeMinuta);
    if (s.status === 'U_IZRADI' && s.vremePreuzimanja) {
      return formatMinuta(Math.max(0, (this.now() - uMillis(s.vremePreuzimanja)) / 60000)) + ' (traje)';
    }
    return '—';
  }

  protected oznakaTermina(t: Termin): string {
    return `Učionica ${t.ucionica} · ${t.provera.predmet.nazivPredmeta} (${this.formatKratko(t.vremePocetka)})`;
  }

  // ----- pomoćno

  private ucitajTermine() {
    this.api.getSviTermini().subscribe({
      next: termini => {
        this.sviTermini.set(termini);
        this.terminiUcitani.set(true);
        // bez izabranog termina otvaramo onaj koji je u toku (ili najbliži)
        if (this.terminId() === null) {
          const t = podrazumevaniTermin(termini, Date.now());
          if (t) this.router.navigate(['/monitoring', t.terminId], { replaceUrl: true });
          else this.ucitavanje.set(false);
        }
      },
      error: err => {
        this.terminiUcitani.set(true);
        this.ucitavanje.set(false);
        this.greska.set(porukaGreske(err, 'Ne mogu da učitam termine.'));
      }
    });
  }

  private resetuj(id: number | null) {
    this.terminId.set(id);
    this.podaci.set(null);
    this.prethodniStatusi.clear();
    this.promenjeni.set(new Set());
    this.nePostoji = false;
    this.nemaVeze.set(false);
    this.poslednjeOsvezavanje.set(null);
    this.filter.set('SVI');
    this.pretraga.set('');
    if (id !== null) {
      this.greska.set('');
      this.ucitavanje.set(true);
    }
  }

  private primeniPodatke(p: MonitoringTermina) {
    // ko je od prošlog osvežavanja promenio status? (prvo učitavanje ne svetli ništa)
    if (this.prethodniStatusi.size > 0) {
      const promenjeni = new Set<number>();
      for (const s of p.studenti) {
        const prethodni = this.prethodniStatusi.get(s.student.korisnikId);
        if (prethodni !== undefined && prethodni !== s.status) promenjeni.add(s.student.korisnikId);
      }
      if (promenjeni.size > 0) {
        this.promenjeni.set(promenjeni);
        setTimeout(() => this.promenjeni.set(new Set()), 4000);
      }
    }
    this.prethodniStatusi = new Map(p.studenti.map(s => [s.student.korisnikId, s.status]));

    this.podaci.set(p);
    this.nemaVeze.set(false);
    this.greska.set('');
    this.ucitavanje.set(false);
    this.poslednjeOsvezavanje.set(new Date());
  }

  private obradiGresku(err: HttpErrorResponse) {
    this.ucitavanje.set(false);
    if (err.status === 404) {
      this.nePostoji = true;
      this.greska.set(porukaGreske(err, 'Termin ne postoji.'));
    } else if (err.status === 403) {
      this.nePostoji = true;
      this.greska.set('Nemaš pravo da vidiš ovaj termin.');
    } else if (err.status === 401) {
      // interceptor je već odjavio korisnika i preusmerio ga na login
    } else {
      this.nemaVeze.set(true);
    }
  }

  private tekstZaPretragu(s: StatusStudentaRed): string {
    return `${s.student.ime} ${s.student.prezime} ${s.student.brojIndeksa ?? ''} ${s.grupa}`.toLowerCase();
  }

  private formatKratko(vreme: string): string {
    const d = new Date(vreme);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}.${p(d.getMonth() + 1)}. ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
}
