/**
 * ============================================================================
 *  documents.js — otvoreni fajlovi (modeli) i njihovo čuvanje
 * ============================================================================
 *
 *  KLJUČNA MONACO IDEJA: MODEL ≠ EDITOR
 *    - MODEL (ITextModel) je sadržaj jednog fajla: tekst, jezik, istorija
 *      izmena (undo), markeri grešaka.
 *    - EDITOR je "prozor" koji u jednom trenutku prikazuje JEDAN model.
 *  Za tabove zato imamo JEDAN editor i po jedan model za svaki otvoren fajl;
 *  promena taba = editor.setModel(drugiModel). Pozicija kursora i skrol se
 *  pamte posebno (saveViewState / restoreViewState), jer pripadaju editoru.
 *
 *  "NESAČUVAN" FAJL (dirty)
 *    Pamtimo model.getAlternativeVersionId() u trenutku čuvanja. Taj broj se
 *    menja sa svakom izmenom, ali se VRAĆA na staru vrednost kad korisnik
 *    poništi (undo) sve izmene — tada fajl ponovo nije "prljav", kao u VS Code-u.
 *
 *  Događaji (Emitter): opened, activated, changed, dirty-changed, saved,
 *  renamed, closed.
 */
(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});

  const NEW_FILE_TEMPLATE = [
    'public class Main {',
    '',
    '    public static void main(String[] args) {',
    '        System.out.println("Zdravo!");',
    '    }',
    '}',
    '',
  ].join('\n');

  VK.Documents = class Documents extends VK.Emitter {
    constructor({ monaco, editor, api }) {
      super();
      this.monaco = monaco;
      this.editor = editor;
      this.api = api;
      /** @type {Array<{id:number, path:string|null, name:string, model:object, savedVersionId:number, viewState:object|null}>} */
      this.docs = [];
      this.active = null;
      this._nextId = 1;
      this._untitledCounter = 0;
    }

    find(filePath) {
      return this.docs.find((d) => d.path && VK.samePath(d.path, filePath)) || null;
    }

    isDirty(doc) {
      return !!doc && !doc.model.isDisposed() && doc.model.getAlternativeVersionId() !== doc.savedVersionId;
    }

    anyDirty() {
      return this.docs.some((d) => this.isDirty(d));
    }

    isJava(doc) {
      return !!doc && !doc.model.isDisposed() && doc.model.getLanguageId() === 'java';
    }

    /** Broj linija sa TODO markerom (spec: samo TODO, ne FIXME/XXX). */
    _todoCount(text) {
      return String(text || '').split(/\r?\n/).filter((l) => /\bTODO\b/i.test(l)).length;
    }

    /** Otvara fajl sa diska (ili samo aktivira tab ako je već otvoren). */
    async open(filePath) {
      const existing = this.find(filePath);
      if (existing) {
        this.activate(existing);
        return existing;
      }
      const content = await this.api.readFile(filePath);
      return this.openWithContent(filePath, content);
    }

    /** Otvara fajl čiji je sadržaj već pročitan (npr. iz dijaloga "Otvori fajl"). */
    openWithContent(filePath, content) {
      const existing = this.find(filePath);
      if (existing) {
        this.activate(existing);
        return existing;
      }
      const uri = this.monaco.Uri.file(filePath);
      const stale = this.monaco.editor.getModel(uri);
      if (stale) stale.dispose();
      // Jezik ne navodimo: Monaco ga zaključuje iz ekstenzije u URI-ju (.java -> java).
      const doc = this._create({ path: filePath, name: VK.basename(filePath), content, language: undefined, uri });
      this.activate(doc);
      return doc;
    }

    /** Novi, još nesačuvan Java fajl (čuva se kroz "Sačuvaj kao"). */
    newUntitled(content = NEW_FILE_TEMPLATE) {
      const name = `Bez-imena-${++this._untitledCounter}.java`;
      const uri = this.monaco.Uri.parse(`inmemory://lms/${name}`);
      const doc = this._create({ path: null, name, content, language: 'java', uri });
      this.activate(doc);
      return doc;
    }

    _create({ path, name, content, language, uri }) {
      const model = this.monaco.editor.createModel(content, language, uri);
      const doc = {
        id: this._nextId++,
        path,
        name,
        model,
        savedVersionId: model.getAlternativeVersionId(),
        viewState: null,
        wasDirty: false,
        // Baseline za zaštitu TODO markera (student ne sme da ih briše).
        todoBase: this._todoCount(content),
        // Snapshot početnog sadržaja — za detekciju "odgovorenih" TODO-ova
        // u TODO listi (poređenje linija ispod markera sa početnim stanjem).
        initialLines: String(content || '').split(/\r?\n/),
      };
      doc.contentListener = model.onDidChangeContent(() => {
        const dirty = this.isDirty(doc);
        if (dirty !== doc.wasDirty) {
          doc.wasDirty = dirty;
          this.emit('dirty-changed', doc);
        }
        this.emit('changed', doc);
      });
      this.docs.push(doc);
      this.emit('opened', doc);
      return doc;
    }

    /** Prikazuje dokument u editoru (promena taba). */
    activate(doc) {
      if (!doc) return;
      if (doc !== this.active) {
        if (this.active && !this.active.model.isDisposed()) this.active.viewState = this.editor.saveViewState();
        this.active = doc;
        this.editor.setModel(doc.model);
        if (doc.viewState) this.editor.restoreViewState(doc.viewState);
        this.emit('activated', doc);
      }
      this.editor.focus();
    }

    /** Čuva dokument; nesačuvan (bez putanje) ide kroz dijalog "Sačuvaj kao". */
    async save(doc = this.active) {
      if (!doc) return false;
      // Read-only režim (nastavnik pregleda studentski kod) — čuvanje je blokirano.
      if (window.LMS && window.LMS.pregledMod) return false;
      if (!doc.path) return this.saveAs(doc);
      // Student ne sme da obriše TODO markere — oni pokazuju delove projekta
      // na kojima treba da radi; briše ih samo profesor (u fajlu zadatka).
      if (localStorage.getItem('lms_uloga') === 'STUDENT' && doc.todoBase != null
          && this._todoCount(doc.model.getValue()) < doc.todoBase) {
        await VK.uiDialog({
          title: 'TODO markeri',
          message: 'TODO označene delove projekta ne smeš da brišeš — oni pokazuju šta treba da uradiš.',
          okText: 'Razumem',
        });
        return false;
      }
      await this.api.writeFile(doc.path, doc.model.getValue());
      this._markSaved(doc);
      return true;
    }

    async saveAs(doc = this.active) {
      if (!doc) return false;
      const filePath = await this.api.saveFileAs(suggestFileName(doc), doc.model.getValue());
      if (!filePath) return false; // korisnik je odustao
      doc.path = filePath;
      doc.name = VK.basename(filePath);
      this._markSaved(doc);
      this.emit('renamed', doc);
      return true;
    }

    /** :wa — čuva sve izmenjene fajlove. Vraća broj sačuvanih. */
    async saveAll() {
      let saved = 0;
      for (const doc of [...this.docs]) {
        if (this.isDirty(doc) && (await this.save(doc))) saved++;
      }
      return saved;
    }

    _markSaved(doc) {
      doc.savedVersionId = doc.model.getAlternativeVersionId();
      doc.wasDirty = false;
      this.emit('dirty-changed', doc);
      this.emit('saved', doc);
    }

    /**
     * Zatvara tab. Fajl sa nesačuvanim izmenama se NE zatvara (vraća false),
     * osim uz force — tab se ne zatvara dok ima nesačuvanih izmena.
     */
    close(doc = this.active, { force = false } = {}) {
      if (!doc) return true;
      if (this.isDirty(doc) && !force) return false;
      const index = this.docs.indexOf(doc);
      if (index === -1) return true;
      this.docs.splice(index, 1);
      if (this.active === doc) {
        this.active = null;
        const next = this.docs[Math.min(index, this.docs.length - 1)];
        if (next) {
          this.activate(next);
        } else {
          this.editor.setModel(null);
          this.emit('activated', null);
        }
      }
      // 'closed' šaljemo PRE dispose(), da bi pretplatnici (npr. linter) stigli
      // da očiste markere dok model još postoji.
      this.emit('closed', doc);
      doc.contentListener.dispose();
      doc.model.dispose();
      return true;
    }
  };

  /** Javna klasa mora da se zove kao fajl, pa predlažemo ime po klasi iz koda. */
  function suggestFileName(doc) {
    const m = /\bpublic\s+(?:final\s+|abstract\s+)*(?:class|interface|enum|record)\s+([\p{L}_$][\p{L}\p{N}_$]*)/u.exec(
      doc.model.getValue(),
    );
    return m ? `${m[1]}.java` : doc.name;
  }
})();

// Prikaz komentara nastavnika uz odgovarajuće linije koda.
// Funkcija je deo LMS namespace-a da bi je mogli pozvati i React prikazi.
(function () {
  const VK = (window.LMS = window.LMS || {});
  // fileName: ako je prosleđen, prikazuju se samo komentari za taj fajl
  // (basename poređenje — nastavnik upisuje npr. "Main.java" ili "src/Main.java").
  // endpoint: podrazumevano /komentar/predaja/{id} (nastavnik);
  // student koristi /komentar/moji-komentari?predajaId={id}.
  VK.prikaziKomentareNaKodu = async function (editor, model, predajaId, fileName, endpoint) {
    if (!editor || !model || !predajaId || !VK.api) return [];
    // Dekoracije se nanose na model koji je trenutan u editoru — ako pozivalac
    // prosledi neaktivni model, preskoči (inače bi decorate pogrešan fajl).
    if (editor.getModel() && editor.getModel() !== model) return [];
    const url = endpoint || `/komentar/predaja/${predajaId}`;
    const komentari = await VK.api.request(url);
    const lista = Array.isArray(komentari) ? komentari : [];
    const ciljFajl = fileName ? String(fileName).split(/[\\/]/).pop().toLowerCase() : null;
    const filtrirani = ciljFajl
      ? lista.filter((k) => !k.nazivFajla || String(k.nazivFajla).split(/[\\/]/).pop().toLowerCase() === ciljFajl)
      : lista;
    const decorations = [];
    for (const k of filtrirani) {
      const tekst = String(k.tekst || k.komentar || '');
      const jeTodo = /^TODO\b/i.test(tekst);
      const od = Math.max(1, Number(k.linijaOd) || 1);
      const maxLine = model.getLineCount ? model.getLineCount() : od;
      const do_ = Math.min(maxLine, Math.max(od, Number(k.linijaDo || k.linijaOd) || 1));
      const hover = { value: jeTodo ? `**TODO za studenta:** ${tekst}` : `**Komentar nastavnika:** ${tekst}` };
      // Ceo opseg — highlight linija + hover (glyph ide samo na prvu liniju).
      // Kraj ide do POSLEDNJE kolone poslednje linije — kraj na koloni 1 bi
      // "pojeo" isticanje poslednjeg reda.
      const kraj = model.getLineMaxColumn ? model.getLineMaxColumn(do_) : 1;
      decorations.push({
        range: new VK.monaco.Range(od, 1, do_, kraj),
        options: {
          isWholeLine: true,
          hoverMessage: hover,
          className: 'commented-line' + (jeTodo ? ' todo-line' : ''),
        }
      });
      decorations.push({
        range: new VK.monaco.Range(od, 1, od, 1),
        options: {
          isWholeLine: true,
          glyphMarginClassName: 'comment-glyph',
          glyphMarginHoverMessage: hover,
        }
      });
    }
    // deltaDecorations se čuva PO MODEL-u — ID-jeve držimo na samom modelu,
    // da brisanje starih dekoracija pogodi pravi model (ne aktivni).
    const stari = model.__vkCommentDecos || [];
    model.__vkCommentDecos = editor.deltaDecorations(stari, decorations);
    // Čuvamo komentare i globalno da klik na liniju može da prikaže tekst
    // (kao i TODO highlighter — vidi app.js).
    VK._aktivniKomentari = filtrirani;
    return filtrirani;
  };
})();
