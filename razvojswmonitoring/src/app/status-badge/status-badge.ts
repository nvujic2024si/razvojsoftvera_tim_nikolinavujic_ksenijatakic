import { Component, computed, input } from '@angular/core';
import { StatusStudenta } from '../models';

const LABELE: Record<StatusStudenta, string> = {
  NIJE_PREUZEO: 'Nije preuzeo',
  U_IZRADI: 'U izradi',
  PREDAT: 'Predat rad'
};

const KLASE: Record<StatusStudenta, string> = {
  NIJE_PREUZEO: 'status-nije',
  U_IZRADI: 'status-izrada',
  PREDAT: 'status-predat'
};

const IKONE: Record<StatusStudenta, string> = {
  NIJE_PREUZEO: 'fa-regular fa-circle',
  U_IZRADI: 'fa-solid fa-pen',
  PREDAT: 'fa-solid fa-circle-check'
};

@Component({
  selector: 'app-status-badge',
  template: `<span class="badge-custom" [class]="klasa()"><i [class]="ikona()" aria-hidden="true"></i> {{ labela() }}</span>`
})
export class StatusBadge {
  // input.required: komponenta se ne može koristiti bez statusa
  status = input.required<StatusStudenta>();

  protected labela = computed(() => LABELE[this.status()]);
  protected klasa = computed(() => KLASE[this.status()]);
  protected ikona = computed(() => IKONE[this.status()]);
}
