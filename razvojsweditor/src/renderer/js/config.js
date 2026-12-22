/**
 * ============================================================================
 *  config.js — podešavanja i "prekidači" (feature flags)
 * ============================================================================
 *  Ako na času neki deo zakaže, isključite ga ovde (false) i ponovo učitajte
 *  prozor (meni Pomoć → Ponovo učitaj prozor). Ostatak aplikacije radi dalje.
 *  Isto tako je zgodno za demonstraciju: "evo kako izgleda BEZ lintera".
 */
(function () {
  'use strict';
  // Bolji izveštaj o neuhvaćenim greškama (smoke test ih hvata kroz konzolu).
  window.addEventListener('error', (e) => {
    if (e.error && e.error.stack) console.error('Neuhvaćena greška: ' + e.error.stack);
  });
  const VK = (window.LMS = window.LMS || {});

  VK.config = Object.freeze({
    /** Trenutna JS pravila dok se kuca (src/renderer/js/lint/java-linter.js). */
    jsLint: true,
    /** Pravila JS lintera koja se preskaču, npr. ['style/braces', 'style/naming'] (spisak u README.md). */
    disabledLintRules: [],
    /** Provera pravim kompajlerom (javac) posle svakog čuvanja (Ctrl+S). */
    javacOnSave: true,
    /** Koliko ms posle poslednjeg pritiska tastera se pokreće JS linter. */
    lintDebounceMs: 250,
    /** Fajl iz foldera examples/ koji se otvara pri pokretanju (null = nijedan). */
    /** Najviše linija u panelu Izlaz (starije se brišu, da UI ostane brz). */
    maxOutputLines: 5000,
    editor: {
      fontSize: 15,
      tabSize: 4,
      minimap: true,
      /** Vertikalna linija na 120. koloni (isto kao pravilo style/line-length). */
      ruler: 120,
    },
  });
})();

// Podešavanja API-ja pripadaju istom globalnom namespace-u kao i ostatak aplikacije.
// Ne koristimo promenljivu VK izvan IIFE opsega.
window.LMS.config = Object.freeze({
  ...window.LMS.config,
  apiUrl: 'http://localhost:8090/api'
});
