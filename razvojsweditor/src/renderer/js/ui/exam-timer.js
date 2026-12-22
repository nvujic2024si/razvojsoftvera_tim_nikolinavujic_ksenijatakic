/**
 * ============================================================================
 *  exam-timer.js — tajmer preostalog vremena do kraja termina polaganja
 * ============================================================================
 *  Bonus funkcionalnost (2 poena): student vidi koliko još traje ispit.
 *  Vrijeme kraja se pamti u localStorage ('lms_termin_end'), pa tajmer
 *  nastavlja da radi i posle restarta aplikacije — ili na drugom računaru
 *  (isti nalog => isti localStorage? ne, localStorage je po računaru;
 *  trajanje se ionako kontroliše na serveru pri preuzimanju/predaji).
 *
 *  Prikaz: #sb-timer u statusnoj traci, format HH:MM:SS. Ispod 5 minuta
 *  broj treperi crveno. Kada vreme istekne, prikazuje "VREME ISTEKLO".
 */
(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});

  const STORAGE_KEY = 'lms_termin_end';
  const WARN_MS = 5 * 60 * 1000;

  VK.ExamTimer = class ExamTimer {
    constructor() {
      this.el = VK.$('sb-timer');
      this.endAt = null;
      this._timer = null;
      if (this.el) {
        // Ako je tajmer već aktivan (npr. posle restarta), nastavi ga.
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) this.start(Number(saved), { persist: false });
      }
    }

    /**
     * @param {string|number|Date} end  kraj termina (ISO string, timestamp ili Date)
     * @param {{persist?:boolean}} [opts]  persist=false -> ne čuva u localStorage
     */
    start(end, { persist = true } = {}) {
      const ms = end instanceof Date ? end.getTime() : typeof end === 'number' ? end : new Date(end).getTime();
      if (!Number.isFinite(ms)) return false;
      this.endAt = ms;
      if (persist) localStorage.setItem(STORAGE_KEY, String(ms));
      if (!this._timer) this._timer = setInterval(() => this._tick(), 1000);
      this._tick();
      return true;
    }

    stop() {
      if (this._timer) clearInterval(this._timer);
      this._timer = null;
      this.endAt = null;
      localStorage.removeItem(STORAGE_KEY);
      if (this.el) { this.el.hidden = true; this.el.textContent = ''; this.el.classList.remove('urgent'); }
    }

    _tick() {
      if (!this.el || !this.endAt) return;
      const left = this.endAt - Date.now();
      if (left <= 0) {
        this.el.textContent = 'VREME ISTEKLO';
        this.el.classList.add('urgent');
        return;
      }
      const total = Math.floor(left / 1000);
      const h = Math.floor(total / 3600);
      const m = Math.floor((total % 3600) / 60);
      const s = total % 60;
      const pad = (n) => String(n).padStart(2, '0');
      this.el.textContent = `Preostalo: ${h > 0 ? h + ':' : ''}${pad(m)}:${pad(s)}`;
      this.el.hidden = false;
      this.el.classList.toggle('urgent', left <= WARN_MS);
    }
  };
})();
