(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});
  const api = window.electronAPI;

  VK.boot = async function () {
    if (VK._bootPromise) return VK._bootPromise;
    VK._bootPromise = boot();
    return VK._bootPromise;
  };

  async function boot() {
    try {
      const { monaco } = await VK.loadMonaco();
      window.monaco = monaco;
      VK.theme.register(monaco);

      const editor = monaco.editor.create(VK.$('editor'), {
        theme: VK.theme.name,
        language: 'java',
        automaticLayout: true,
        glyphMargin: true,
        lineDecorationsWidth: 14,
        minimap: { enabled: true },
        fontSize: VK.config.editor.fontSize,
        lineNumbers: 'on',
        renderWhitespace: 'selection',
      });

      const documents = new VK.Documents({ monaco, editor, api });
      VK.documents = documents;
      VK.editor = editor;
      VK.monaco = monaco;

      const lintManager = new VK.LintManager({ monaco, documents, api, config: { jsLint: VK.config.jsLint, javacOnSave: VK.config.javacOnSave, lintDebounceMs: VK.config.lintDebounceMs, disabledLintRules: VK.config.disabledLintRules } });
      VK.lintManager = lintManager;

      const layout = new VK.Layout();
      VK.layout = layout;

      const panel = new VK.PanelView({ monaco, editor, documents, config: VK.config });
      VK.panel = panel;

      const runController = new VK.RunController({ api, documents, panel, lint: lintManager });
      VK.runController = runController;

      const statusBar = new VK.StatusBarView({ editor, documents, lint: lintManager, panel, run: runController });
      VK.statusbar = statusBar;

      // Bonus: isticanje TODO/FIXME linija i tajmer do kraja termina
      if (VK.TodoHighlighter) VK.todoHighlighter = new VK.TodoHighlighter({ monaco, documents, editor });
      if (VK.ExamTimer) VK.examTimer = new VK.ExamTimer();

      // Klik na liniju: ako je to linija sa komentarom nastavnika ili TODO/FIXME,
      // prikaži njegov sadržaj kao toast (kao "lista komentara na klik").
      // Isti toast se ne ponavlja u roku od 4s — bez spamovanja pri klikću.
      let poslednjiToast = { potpis: '', vreme: 0 };
      const toastJednom = (potpis, tekst, nivo, trajanje) => {
        const sad = Date.now();
        if (poslednjiToast.potpis === potpis && sad - poslednjiToast.vreme < 4000) return;
        poslednjiToast = { potpis, vreme: sad };
        VK.toast(tekst, nivo, trajanje);
      };
      // Popup sa komentarom — klik na glyph ikonicu u levom marginu:
      // ističe linije komentara i prikaže tekst pored (nastavnik može i da
      // menja/briše svoj komentar).
      function zatvoriKomentarPopup() {
        document.querySelectorAll('.komentar-popup').forEach((el) => el.remove());
      }
      async function sacuvajKomentarPopup(k, popup, obrisi) {
        const r = obrisi
          ? await VK.uiDialog({ title: 'Brisanje komentara', message: 'Obrisati ovaj komentar?', okText: 'Obriši', danger: true })
          : await VK.uiDialog({ title: 'Izmena komentara', message: 'Tekst komentara:', input: true, defaultValue: k.tekst || k.komentar || '', okText: 'Sačuvaj' });
        if (!r.ok) return;
        const tekst = (r.value || '').trim();
        if (!obrisi && !tekst) return;
        try {
          if (obrisi) {
            await VK.api.request(`/komentar/${k.komentarId}`, { method: 'DELETE' });
            VK.toast('Komentar obrisan.', 'success');
          } else {
            await VK.api.request(`/komentar/${k.komentarId}`, {
              method: 'PUT',
              body: JSON.stringify({
                predajaId: (k.predaja && k.predaja.predajaId) || VK.pregledPredajaId,
                nazivFajla: k.nazivFajla || (VK.documents.active && VK.documents.active.name),
                linijaOd: k.linijaOd, linijaDo: k.linijaDo, tekst,
              })
            });
            VK.toast('Komentar izmenjen.', 'success');
          }
          popup.remove();
          window.dispatchEvent(new CustomEvent('lms-comments-changed'));
          const doc = VK.documents && VK.documents.active;
          if (doc && VK.prikaziKomentareNaKodu) {
            VK.prikaziKomentareNaKodu(VK.editor, doc.model, VK.pregledPredajaId || VK.studentPredajaId,
              doc.name, VK.pregledPredajaId ? undefined : `/komentar/moji-komentari?predajaId=${VK.studentPredajaId}`).catch(() => {});
          }
        } catch (e) { VK.toast('Greška: ' + VK.errorMessage(e), 'error'); }
      }
      function prikaziKomentarPopup(k) {
        zatvoriKomentarPopup();
        const popup = document.createElement('div');
        popup.className = 'komentar-popup';
        const od = Number(k.linijaOd) || 1, do_ = Number(k.linijaDo) || od;
        const head = document.createElement('div');
        head.className = 'kp-head';
        head.innerHTML = `<span>Linije ${od}${do_ > od ? '–' + do_ : ''}</span>`;
        const close = document.createElement('button');
        close.className = 'kp-close'; close.textContent = '×'; close.title = 'Zatvori';
        close.onclick = zatvoriKomentarPopup;
        head.appendChild(close);
        const body = document.createElement('div');
        body.className = 'kp-body';
        body.textContent = k.tekst || k.komentar || '';
        popup.appendChild(head); popup.appendChild(body);
        if (localStorage.getItem('lms_uloga') === 'NASTAVNIK' && k.komentarId) {
          const actions = document.createElement('div');
          actions.className = 'kp-actions';
          const bEdit = document.createElement('button');
          bEdit.className = 'link-button'; bEdit.textContent = 'Izmeni';
          bEdit.onclick = () => sacuvajKomentarPopup(k, popup, false);
          const bDel = document.createElement('button');
          bDel.className = 'link-button'; bDel.textContent = 'Obriši';
          bDel.onclick = () => sacuvajKomentarPopup(k, popup, true);
          actions.appendChild(bEdit); actions.appendChild(bDel);
          popup.appendChild(actions);
        }
        const host = document.querySelector('.editor-area') || document.body;
        host.appendChild(popup);
        setTimeout(() => document.addEventListener('mousedown', function h(e) {
          if (!popup.contains(e.target)) { zatvoriKomentarPopup(); document.removeEventListener('mousedown', h); }
        }), 0);
      }

      editor.onMouseDown((e) => {
        const line = e.target && e.target.position && e.target.position.lineNumber;
        if (!line) return;
        // Klik na glyph ikonicu (u levom marginu) — istakni linije komentara
        // i prikaži njegov tekst u popup-u pored.
        const el = e.target && e.target.element;
        const cls = el ? String(el.className || '') + ' ' + String(el.parentElement ? el.parentElement.className : '') : '';
        const jeGlyph = (VK.monaco && VK.monaco.editor && e.target.type === VK.monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN)
          || /comment-glyph|todo-glyph|glyph-margin/.test(cls);
        if (jeGlyph) {
          const komentari = VK._aktivniKomentari || [];
          const k = komentari.find((c) => {
            const od = Number(c.linijaOd) || 1;
            const do_ = Number(c.linijaDo) || od;
            return line >= od && line <= do_;
          });
          if (k) {
            try {
              const range = new VK.monaco.Range(Number(k.linijaOd) || line, 1, Number(k.linijaDo) || Number(k.linijaOd) || line, 1);
              VK.editor.setSelection(range);
              VK.editor.revealRangeInCenter(range);
            } catch (_) { /* ignoriši */ }
            prikaziKomentarPopup(k);
          }
          return;
        }
        const komentari = VK._aktivniKomentari || [];
        const k = komentari.find((c) => {
          const od = Number(c.linijaOd) || 1;
          const do_ = Number(c.linijaDo) || od;
          return line >= od && line <= do_;
        });
        if (k) {
          toastJednom(`k${k.komentarId || k.linijaOd}-${line}`, `Komentar nastavnika (linije ${k.linijaOd}${k.linijaDo && k.linijaDo !== k.linijaOd ? `–${k.linijaDo}` : ''}): ${k.tekst || k.komentar || ''}`, 'info', 6000);
          return;
        }
        const model = editor.getModel();
        if (model) {
          const text = model.getLineContent(line) || '';
          const m = /\bTODO\b:?/i.exec(text);
          if (m) toastJednom(`todo-${line}-${text.trim()}`, `TODO: ${text.trim()}`, 'warning', 5000);
        }
      });

      const tabsView = new VK.TabsView({ container: VK.$('tabs'), documents, commands: VK.commands });
      if (VK.initReactWorkspace) VK.initReactWorkspace();

      VK.explorerView = new VK.ExplorerView({
        treeContainer: VK.$('explorer-tree'),
        rootLabel: VK.$('explorer-root-name'),
        api,
        documents
      });

      // Novi fajl / folder: ako je u stablu selektovan folder, kreira se
      // UNUTAR njega; ako je selektovan fajl, pored njega; inače u prvom root-u.
      const parentForNew = () => {
        const view = VK.explorerView;
        if (!view || !view.roots.length) return null;
        const node = view.selectedPath && view.findNode(view.selectedPath);
        if (node && node.type === 'directory') return node.path;
        if (node && node.path) return VK.dirname(node.path);
        return view.roots[0].path;
      };
      // Da li ime već postoji u folderu (velika/mala slova nebitna na Windowsu).
      const imePostoji = async (parent, ime) => {
        const entries = await api.readDirectory(parent).catch(() => []);
        return entries.some((e) => e.name.toLowerCase() === ime.toLowerCase());
      };
      // Zajednicka logika "novi Java fajl" — koriste je Explorer dugme i
      // komanda file.new (Ctrl+Shift+N): pita ime, upisuje na disk u folderu
      // selektovanog čvora, osvežava stablo i otvara fajl.
      VK.kreirajNoviJavaFajl = async () => {
        const parent = parentForNew();
        if (!parent) { VK.toast('Prvo otvorite folder.', 'warning'); return; }
        const r = await VK.uiDialog({ title: 'Novi fajl', message: 'Ime novog fajla (prvo slovo veliko):', input: true, defaultValue: '', okText: 'Kreiraj' });
        let ime = r.ok ? r.value.trim() : '';
        if (!ime) return;
        // Java konvencija: ime fajla (i klase) počinje velikim slovom.
        ime = ime.charAt(0).toUpperCase() + ime.slice(1);
        // Bez ekstenzije -> podrazumevano .java (ovo je Java editor).
        if (!/\.[A-Za-z0-9]+$/.test(ime)) ime += '.java';
        const putanja = VK.joinPath(parent, ime);
        try {
          if (await imePostoji(parent, ime)) { VK.toast(`Već postoji: ${ime}`, 'warning'); return; }
          // Java fajl dobija skeleton klase da se odmah može pokrenuti.
          const imeKlase = ime.replace(/\.java$/i, '').replace(/[^A-Za-z0-9_]/g, '_') || 'Main';
          const klasa = imeKlase.charAt(0).toUpperCase() + imeKlase.slice(1);
          const sadrzaj = /\.java$/i.test(ime)
            ? `public class ${klasa} {\n    public static void main(String[] args) {\n        System.out.println("Hello, World!");\n    }\n}\n`
            : '';
          await api.writeFile(putanja, sadrzaj);
          await VK.explorerView.refresh();
          documents.open(putanja).catch(() => {});
        } catch (e) { VK.toast('Neuspešno kreiranje fajla: ' + VK.errorMessage(e), 'error'); }
      };
      VK.$('explorer-new-file').addEventListener('click', () => VK.kreirajNoviJavaFajl());
      VK.$('explorer-new-folder').addEventListener('click', async () => {
        const parent = parentForNew();
        if (!parent) { VK.toast('Prvo otvorite folder.', 'warning'); return; }
        const r = await VK.uiDialog({ title: 'Novi folder', message: 'Ime novog foldera:', input: true, defaultValue: '', okText: 'Kreiraj' });
        const ime = r.ok ? r.value.trim() : '';
        if (!ime) return;
        const putanja = VK.joinPath(parent, ime);
        try {
          if (await imePostoji(parent, ime)) { VK.toast(`Već postoji: ${ime}`, 'warning'); return; }
          await api.makeDirectory(putanja);
          await VK.explorerView.refresh();
        } catch (e) { VK.toast('Neuspešno kreiranje foldera: ' + VK.errorMessage(e), 'error'); }
      });
      // "Otvori folder…" — DODaje folder u stablo (postojeći rootovi ostaju).
      VK.$('explorer-open-folder').addEventListener('click', async () => {
        const res = await api.openFolderDialog();
        if (res && VK.explorerView) await VK.explorerView.addRoot(res.path, res.name);
      });
      // "Ukloni iz prikaza" — sakriva označeni čvor (ne briše fajl, ali se
      // izuzima iz predaje). "Prikaži sve" vraća skriveno.
      VK.$('explorer-hide').addEventListener('click', () => {
        if (VK.explorerView) VK.explorerView.hideSelected();
      });
      VK.$('explorer-show-all').addEventListener('click', () => {
        if (VK.explorerView) VK.explorerView.showAll();
      });

      // "Završi pregled" — izlazak iz read-only režima (nastavnik je pregledao kod).
      VK.$('btn-zavrsi-pregled').addEventListener('click', () => {
        VK.pregledMod = false;
        VK.pregledPredajaId = null;
        const appEl = document.getElementById('app-container');
        if (appEl) appEl.classList.remove('pregled');
        if (VK.editor) VK.editor.updateOptions({ readOnly: false });
        VK.$('pregled-bar').hidden = true;
        // Nastavnik se vraća u radni prostor na "Predati radovi" — tamo je bio
        // pre nego što je otvorio studentski kod.
        if (localStorage.getItem('lms_uloga') === 'NASTAVNIK') {
          const mount = document.getElementById('react-workspace');
          const workbench = document.getElementById('workbench');
          if (mount) mount.hidden = false;
          if (workbench) workbench.hidden = true;
          window.dispatchEvent(new CustomEvent('react-open-submissions'));
        }
      });

      // "Dodaj komentar" — profesor selektuje linije studentskog koda i doda
      // komentar: linije se istaknu, student ga vidi u "Moji radovi" → Komentari
      // i klikom na glyph ikonicu u editoru. Radi i u read-only pregledu.
      VK.$('btn-dodaj-komentar').addEventListener('click', async () => {
        const doc = VK.documents && VK.documents.active;
        const sel = VK.editor && VK.editor.getSelection ? VK.editor.getSelection() : null;
        const lineOd = sel ? sel.startLineNumber : (VK.editor && VK.editor.getPosition() ? VK.editor.getPosition().lineNumber : 1);
        const lineDo = sel ? sel.endLineNumber : lineOd;
        if (!doc || !VK.pregledPredajaId) { VK.toast('Otvori studentski rad za pregled.', 'warning'); return; }
        const r = await VK.uiDialog({
          title: `Komentar na linijama ${lineOd}${lineDo > lineOd ? '–' + lineDo : ''}`,
          message: 'Tekst komentara za studenta:',
          input: true, defaultValue: '', okText: 'Sačuvaj komentar',
        });
        const tekst = (r.value || '').trim();
        if (!r.ok || !tekst) return;
        try {
          await VK.api.request('/komentar/add', {
            method: 'POST',
            body: JSON.stringify({
              predajaId: VK.pregledPredajaId,
              nazivFajla: doc.name,
              linijaOd: lineOd,
              linijaDo: lineDo,
              tekst: tekst,
            })
          });
          VK.toast(`Komentar dodat na linijama ${lineOd}${lineDo > lineOd ? '–' + lineDo : ''}`, 'success');
          window.dispatchEvent(new CustomEvent('lms-comments-changed'));
          if (VK.prikaziKomentareNaKodu) VK.prikaziKomentareNaKodu(VK.editor, doc.model, VK.pregledPredajaId, doc.name).catch(() => {});
        } catch (e) {
          VK.toast('Greška: ' + VK.errorMessage(e), 'error');
        }
      });

      // Aktivnosti u levoj traci (activity bar)
      VK.$('act-explorer').addEventListener('click', () => layout.toggleSidebar());
      VK.$('act-run').addEventListener('click', () => VK.commands.execute('run.start'));

      // Dugme Stop u panelu Izlaz
      VK.$('output-stop').addEventListener('click', () => runController.stop());

      registrujKomande({ api, documents, editor, lintManager, panel, runController, layout });

      // Nesačuvane izmene -> glavni proces (upit pri zatvaranju prozora)
      documents.on('dirty-changed', () => api.setDirty(documents.anyDirty()));

      // Komentari/TODO oznake se nanose vezuju za fajl — pri promeni aktivnog
      // dokumenta ih ponovo primeni: za nastavnika iz pregleda
      // (/komentar/predaja/{id}), a za studenta iz "Moji radovi"
      // (/komentar/moji-komentari).
      documents.on('activated', (doc) => {
        if (!doc || !VK.prikaziKomentareNaKodu || !VK.editor) return;
        const pid = VK.pregledPredajaId || VK.studentPredajaId;
        if (!pid) return;
        const endpoint = VK.pregledPredajaId
          ? undefined
          : `/komentar/moji-komentari?predajaId=${pid}`;
        VK.prikaziKomentareNaKodu(VK.editor, doc.model, pid, doc.name, endpoint).catch(() => {});
      });

      if (api.onMenuCommand) {
        api.onMenuCommand((commandId) => VK.commands.execute(commandId));
      }

      // Informacije o aplikaciji + početni sadržaj
      const appInfo = await api.getAppInfo().catch(() => null);
      if (appInfo && appInfo.examplesDir) {
        VK.explorerView.setRoot(appInfo.examplesDir, 'Primeri').catch(() => {});
      }

      // "Dimni test": cela provera okruženja, rezultat ide main procesu.
      if (appInfo && appInfo.isSmoke && VK.smoke) {
        try {
          const app = { api, monaco, statusbar: statusBar, documents, editor, panel, run: runController };
          const report = await VK.smoke.run(app, appInfo, (check) => console.log(`[smoke] ${check.status}: ${check.name}`));
          api.reportSmoke(report);
        } catch (err) {
          api.reportSmoke({ checks: [{ name: 'Smoke test', status: 'fail', detail: VK.errorMessage(err) }] });
        }
      }

      const loading = VK.$('loading');
      if (loading) loading.hidden = true;

      editor.focus();
      return true;
    } catch (err) {
      console.error('Kritična greška:', err);
      const loading = VK.$('loading');
      if (loading) {
        loading.classList.add('error');
        const text = VK.$('loading-text');
        if (text) text.textContent = 'Kritična greška: ' + VK.errorMessage(err);
      }
      return false;
    }
  };

  // ------------------------------------------------------------------ komande
  function registrujKomande({ api, documents, editor, lintManager, panel, runController, layout }) {
    const C = VK.commands;

    C.register('file.new', { title: 'Novi Java fajl', run: () => {
        if (VK.kreirajNoviJavaFajl) VK.kreirajNoviJavaFajl(); else documents.newUntitled();
      } });
    C.register('file.open', { title: 'Otvori fajl', run: async () => {
        const res = await api.openFileDialog();
        if (res) documents.openWithContent(res.path, res.content);
      }});
    C.register('file.openFolder', { title: 'Otvori folder', run: async () => {
        const res = await api.openFolderDialog();
        if (res && VK.explorerView) await VK.explorerView.addRoot(res.path, res.name);
      }});
    C.register('file.save', { title: 'Sačuvaj', run: async () => {
        const saved = await documents.save();
        if (saved) VK.toast('Fajl sačuvan.', 'success');
      }});
    C.register('file.saveAs', { title: 'Sačuvaj kao', run: () => documents.saveAs() });
    C.register('file.saveAll', { title: 'Sačuvaj sve', run: () => documents.saveAll() });
    C.register('file.close', { title: 'Zatvori tab', run: async (arg) => {
        const doc = (arg && arg.doc) ? arg.doc : documents.active;
        const force = !!(arg && arg.force);
        if (!documents.close(doc, { force })) {
          const r = await VK.uiDialog({ title: 'Zatvaranje', message: 'Fajl ima nesačuvane izmene. Zatvoriti bez čuvanja?', okText: 'Zatvori', danger: true });
          if (r.ok) documents.close(doc, { force: true });
        }
      }});
    C.register('edit.undo', { title: 'Poništi (Undo)', run: () => editor.trigger('keyboard', 'undo', null) });
    C.register('edit.redo', { title: 'Ponovi (Redo)', run: () => editor.trigger('keyboard', 'redo', null) });
    C.register('edit.cut', { title: 'Iseci (Cut)', run: () => editor.trigger('keyboard', 'editor.action.clipboardCutAction', null) });
    C.register('edit.copy', { title: 'Kopiraj (Copy)', run: () => editor.trigger('keyboard', 'editor.action.clipboardCopyAction', null) });
    C.register('edit.paste', { title: 'Nalepi (Paste)', run: () => editor.trigger('keyboard', 'editor.action.clipboardPasteAction', null) });
    C.register('edit.selectAll', { title: 'Izaberi sve (Select All)', run: () => editor.trigger('keyboard', 'editor.action.selectAll', null) });
    C.register('edit.find', { title: 'Pronađi', run: () => editor.trigger('keyboard', 'actions.find', null) });
    C.register('edit.replace', { title: 'Zameni', run: () => editor.trigger('keyboard', 'editor.action.startFindReplaceAction', null) });

    C.register('run.start', { title: 'Pokreni program (F5)', run: () => runController.start() });
    C.register('run.stop', { title: 'Zaustavi program', run: () => runController.stop() });
    C.register('run.check', { title: 'Proveri kompajlerom', run: async () => {
        const doc = documents.active;
        if (!doc || !doc.path) { VK.toast('Sačuvajte .java fajl.', 'warning'); return; }
        panel.show('problems');
        await lintManager.checkWithJavac(doc);
      }});

    C.register('view.toggleSidebar', { title: 'Prikaži/sakrij Explorer', run: () => VK.layout.toggleSidebar() });
    C.register('view.togglePanel', { title: 'Prikaži/sakrij donji panel', run: () => panel.toggle() });
    C.register('view.showProblems', { title: 'Prikaži probleme', run: () => panel.show('problems') });
    C.register('view.showOutput', { title: 'Prikaži izlaz', run: () => panel.show('output') });
    C.register('view.commandPalette', { title: 'Paleta komandi', palette: false, run: () => VK.toggleCommandPalette && VK.toggleCommandPalette() });

    C.register('help.checkEnvironment', { title: 'Provera okruženja', run: async () => {
        panel.show('output');
        panel.clearOutput();
        panel.appendLine('=== Provera okruženja ===', 'system');
        try {
          const info = await api.getAppInfo();
          const app = { api, monaco: VK.monaco, statusbar: VK.statusbar, documents, editor, panel, run: runController };
          const report = await VK.smoke.run(app, info, (check) => panel.appendLine(`${check.status === 'ok' ? '✔' : check.status === 'warn' ? '⚠' : '✖'} ${check.name}${check.detail ? ' — ' + check.detail : ''}`, check.status === 'fail' ? 'error' : check.status === 'warn' ? 'warning' : 'stdout'));
          panel.appendLine(report.checks.some((c) => c.status === 'fail') ? 'REZULTAT: NEUSPEH' : 'REZULTAT: OK', report.checks.some((c) => c.status === 'fail') ? 'error' : 'success');
        } catch (err) {
          panel.appendLine(`✖ ${VK.errorMessage(err)}`, 'error');
        }
      }});
    C.register('help.shortcuts', { title: 'Prečice', palette: false, run: async () => {
        await VK.uiDialog({
          title: 'Prečice',
          message: [
            'Ctrl+S  sačuvaj            Ctrl+Shift+S  sačuvaj kao',
            'Ctrl+Z poništi   Ctrl+Y ponovi   Ctrl+X iseci   Ctrl+C kopiraj   Ctrl+V nalepi   Ctrl+A izaberi sve',
            'Ctrl+F4 zatvori tab   F5 pokreni   Shift+F5 stop',
            'Ctrl+Shift+P paleta komandi   F9 prezentacija',
            'Ctrl+J donji panel   Ctrl+Shift+E explorer   Ctrl+F pretraga',
            'Delete u Exploreru briše označeni fajl/folder',
          ].join('\n'),
          okText: 'Zatvori',
        });
      }});
    C.register('app.reload', { title: 'Ponovo učitaj prozor', palette: false, run: async () => {
        if (documents.anyDirty()) {
          const r = await VK.uiDialog({ title: 'Ponovno učitavanje', message: 'Ima nesačuvanih izmena — oneće biti izgubljene. Nastaviti?', okText: 'Nastavi', danger: true });
          if (!r.ok) return;
        }
        location.reload();
      }});
  }

  // ------------------------------------------------- paleta komandi (Ctrl+Shift+P)
  VK.toggleCommandPalette = function () {
    const overlay = VK.$('command-palette');
    if (!overlay) return;
    if (!overlay.hidden) { overlay.hidden = true; return; }
    overlay.hidden = false;
    const input = VK.$('palette-input');
    const list = VK.$('palette-list');
    input.value = '';
    let items = [];
    let selected = 0;

    function render() {
      const q = input.value.trim().toLocaleLowerCase('sr');
      items = VK.commands.list().filter((c) => c.palette !== false && (!q || c.title.toLocaleLowerCase('sr').includes(q) || c.id.toLocaleLowerCase('sr').includes(q)));
      selected = 0;
      list.replaceChildren(...items.map((c, i) => VK.el('div', {
        class: 'palette-item' + (i === selected ? ' selected' : ''),
        style: 'padding:8px 16px;cursor:pointer;' + (i === selected ? 'background:#3c3836;' : ''),
        onmouseenter: () => { selected = i; paint(); },
        onclick: () => choose(i),
        text: `${c.title}  (${c.id})`,
      })));
      if (!items.length) list.replaceChildren(VK.el('div', { class: 'palette-item', style: 'padding:8px 16px;color:#a89984;', text: 'Nema komandi.' }));
    }
    function paint() {
      [...list.children].forEach((node, i) => {
        node.style.background = i === selected ? '#3c3836' : '';
      });
    }
    function choose(i) {
      const cmd = items[i];
      overlay.hidden = true;
      if (cmd) VK.commands.execute(cmd.id);
    }

    input.oninput = render;
    input.onkeydown = (e) => {
      if (e.key === 'Escape') overlay.hidden = true;
      else if (e.key === 'ArrowDown') { e.preventDefault(); selected = Math.min(selected + 1, items.length - 1); paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); selected = Math.max(selected - 1, 0); paint(); }
      else if (e.key === 'Enter') { e.preventDefault(); choose(selected); }
    };
    render();
    input.focus();
  };
})();
