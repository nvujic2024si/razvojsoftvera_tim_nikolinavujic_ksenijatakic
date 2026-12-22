/**
 * ============================================================================
 *  smoke.js — provere okruženja ("da li sve radi na OVOM računaru?")
 * ============================================================================
 *  Koristi se na dva mesta:
 *   1. npm run smoke  -> rezultat ide main procesu, koji ga ispisuje u terminal
 *   2. meni Pomoć -> Provera okruženja  -> rezultat se ispisuje u panel Izlaz
 *
 *  Svaka provera je mala i nezavisna: ako jedna padne, ostale se i dalje
 *  izvršavaju, pa izveštaj tačno pokazuje KOJI deo ne radi.
 */
(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});

  const REQUIRED_API = [
    'getAppInfo', 'openFileDialog', 'openFolderDialog', 'saveFileAs', 'readDirectory', 'readFile', 'writeFile',
    'detectJava', 'checkJava', 'runJava', 'stopJava', 'sendStdin', 'closeStdin', 'onRunEvent', 'onMenuCommand',
    'setDirty', 'reportSmoke',
  ];

  VK.smoke = {
    /**
     * @param {object} app      objekti aplikacije (VK.app)
     * @param {object} info     electronAPI.getAppInfo()
     * @param {(check) => void} [onCheck]  poziva se posle svake provere (za ispis uživo)
     */
    async run(app, info, onCheck = () => {}) {
      const checks = [];
      const add = (name, status, detail) => {
        const check = { name, status, detail: detail || '' };
        checks.push(check);
        onCheck(check);
      };
      const step = async (name, fn) => {
        try {
          const result = await fn();
          if (result && result.status) add(name, result.status, result.detail);
          else add(name, 'ok', result);
        } catch (err) {
          add(name, 'fail', VK.errorMessage(err));
        }
      };
      const example = (name) => VK.joinPath(info.examplesDir, name);

      await step('Preload API (window.electronAPI)', () => {
        const missing = REQUIRED_API.filter((k) => typeof app.api[k] !== 'function');
        if (missing.length) throw new Error(`nedostaju funkcije: ${missing.join(', ')}`);
        return `${REQUIRED_API.length} funkcija dostupno`;
      });

      await step('IPC: main proces odgovara', async () => {
        const i = await app.api.getAppInfo();
        return `Electron ${i.versions.electron}, Chromium ${i.versions.chrome}, Node ${i.versions.node}`;
      });

      await step('Monaco editor i Java jezik', () => {
        const languages = app.monaco.languages.getLanguages();
        if (!languages.some((l) => l.id === 'java')) throw new Error('Java nije registrovana u Monacu');
        if (!document.querySelector('#editor .monaco-editor')) throw new Error('editor nije iscrtan u #editor');
        return `${languages.length} jezika, Java podržana`;
      });

      await step('Codicon ikonice', async () => {
        await document.fonts.ready;
        return document.fonts.check('16px codicon')
          ? 'font učitan'
          : { status: 'warn', detail: 'font "codicon" nije učitan — ikonice se možda ne vide' };
      });

      await step('JS linter -> Monaco markeri', () => {
        const model = app.monaco.editor.createModel('class A {\n  void f() {\n    int x = 5\n  }\n}\n', 'java');
        try {
          const result = window.JavaLinter.lintJava(model.getValue());
          app.monaco.editor.setModelMarkers(
            model,
            'lms-smoke',
            result.diagnostics.map((d) => ({ ...d, severity: app.monaco.MarkerSeverity.Error })),
          );
          const markers = app.monaco.editor.getModelMarkers({ owner: 'lms-smoke', resource: model.uri });
          if (markers.length !== 1) throw new Error(`očekivan 1 marker ("nedostaje ;"), dobijeno ${markers.length}`);
          return `greška pronađena i prikazana za ${result.durationMs.toFixed(1)} ms`;
        } finally {
          app.monaco.editor.setModelMarkers(model, 'lms-smoke', []);
          model.dispose();
        }
      });

      await step('Čitanje fajlova preko IPC-a', async () => {
        const entries = await app.api.readDirectory(info.examplesDir);
        if (!entries.some((e) => e.name === 'Zdravo.java')) throw new Error(`Zdravo.java nije u ${info.examplesDir}`);
        const text = await app.api.readFile(example('Zdravo.java'));
        if (!text.includes('class Zdravo')) throw new Error('sadržaj Zdravo.java nije ispravan');
        return `${entries.length} stavki u folderu primera`;
      });

      const jdk = await app.api.detectJava(true).catch((err) => ({ available: false, reason: VK.errorMessage(err) }));
      if (app.statusbar) app.statusbar.setJavacInfo(jdk);
      add('JDK (javac + java)', jdk.available ? 'ok' : 'warn', jdk.available ? `javac ${jdk.version} — ${jdk.javac}` : jdk.reason);

      if (jdk.available) {
        await step('javac: ispravan fajl', async () => {
          const r = await app.api.checkJava(example('Zdravo.java'));
          if (!r.ok) throw new Error((r.diagnostics[0] && r.diagnostics[0].message) || r.raw || 'neuspeh');
          return `bez grešaka za ${VK.formatDuration(r.durationMs)}`;
        });

        await step('javac: prepoznavanje grešaka (parser)', async () => {
          // Privremeni fajl sa namernim greškama — pravi se i briše tokom provere.
          const bad = example('SmokeGreske.java');
          await app.api.writeFile(
            bad,
            'class SmokeGreske {\n  void f() {\n    int x = "abc";\n    y = 2;\n    int z = nepoznato;\n  }\n}\n',
          );
          try {
            const r = await app.api.checkJava(bad);
            const errors = r.diagnostics.filter((d) => d.severity === 'error');
            if (errors.length < 3) {
              throw new Error(`očekivane 3 greške, prepoznato ${errors.length}. Sirov izlaz: ${String(r.raw || '').slice(0, 300)}`);
            }
            if (errors.some((d) => !d.column)) return { status: 'warn', detail: 'neke poruke su bez kolone' };
            return `${errors.length} greške, sa linijom i kolonom`;
          } finally {
            await app.api.deletePath(bad).catch(() => {});
          }
        });

        await step('Pokretanje (F5)', async () => {
          const out = await runAndCapture(app.api, example('Zdravo.java'));
          if (!out.toLowerCase().includes('hello, world!')) {
            throw new Error(`izlaz nije ispravan: ${JSON.stringify(out.slice(0, 120))}`);
          }
          return 'izlaz sadrži "Hello, world!"';
        });
      }

      return { checks, finishedAt: new Date().toISOString() };
    },
  };

  /** Pokreće program preko IPC-a i vraća ceo stdout. */
  function runAndCapture(api, file, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      const events = [];
      let runId = null;
      let stdout = '';
      const timer = setTimeout(() => finish(new Error('program se nije završio za 30 s')), timeoutMs);
      const unsubscribe = api.onRunEvent((event) => {
        events.push(event);
        consume();
      });
      function finish(err) {
        clearTimeout(timer);
        unsubscribe();
        if (err) reject(err);
        else resolve(stdout);
      }
      function consume() {
        if (runId === null) return;
        while (events.length) {
          const e = events.shift();
          if (e.runId !== runId) continue;
          if (e.type === 'output') stdout += e.segments.filter((s) => s.stream === 'stdout').map((s) => s.text).join('');
          if (e.type === 'compiled' && !e.ok) return finish(new Error('kompajliranje nije uspelo'));
          if (e.type === 'exit') return finish(e.code === 0 ? null : new Error(`izlazni kod ${e.code}`));
        }
        return undefined;
      }
      api.runJava(file).then((id) => {
        runId = id;
        consume();
      }, finish);
    });
  }
})();
