/**
 * ============================================================================
 *  statusbar.js — statusna traka: greške levo, informacije o fajlu desno
 * ============================================================================
 *  Kao u VS Code-u: levo brojači problema i javac, desno pozicija kursora,
 *  vrsta indentacije, kraj linije i jezik.
 */
(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});

  VK.StatusBarView = class StatusBarView {
    constructor({ editor, documents, lint, panel, run, commands }) {
      this.editor = editor;
      this.documents = documents;
      this.el = {
        errors: VK.$('sb-errors'),
        warnings: VK.$('sb-warnings'),
        infos: VK.$('sb-infos'),
        javac: VK.$('sb-javac'),
        run: VK.$('sb-run'),
        runText: VK.$('sb-run-text'),
        position: VK.$('sb-position'),
        indent: VK.$('sb-indent'),
        eol: VK.$('sb-eol'),
        language: VK.$('sb-language'),
      };
      this.javacInfo = null;

      VK.$('sb-problems').addEventListener('click', () => commands.execute('view.showProblems'));
      this.el.javac.addEventListener('click', () => commands.execute('help.checkEnvironment'));

      editor.onDidChangeCursorPosition((e) => this._showPosition(e.position));
      editor.onDidChangeModel(() => this._showModelInfo());
      documents.on('activated', () => this._showModelInfo());
      panel.on('counts', (c) => this.setCounts(c));
      lint.on('javac-start', () => this._setJavacText('javac: provera…', ''));
      lint.on('javac-done', (r) => this._showJavacResult(r));
      run.on('state', ({ running, doc }) => {
        this.el.run.hidden = !running;
        this.el.runText.textContent = running && doc ? `Radi: ${doc.name}` : '';
      });

      this._showModelInfo();
    }

    setCounts({ errors, warnings, infos }) {
      this.el.errors.textContent = String(errors);
      this.el.warnings.textContent = String(warnings);
      this.el.infos.textContent = String(infos);
    }

    setJavacInfo(info) {
      this.javacInfo = info;
      if (info && info.available) this._setJavacText(`javac ${info.version}`, 'ok', `${info.javac}\n(pronađen preko ${info.source})`);
      else this._setJavacText('JDK nije pronađen', 'missing', (info && info.reason) || '');
    }

    _setJavacText(text, state, title) {
      this.el.javac.textContent = text;
      this.el.javac.className = `sb-item sb-javac ${state || ''}`.trim();
      if (title !== undefined) this.el.javac.title = title;
    }

    _showJavacResult(r) {
      if (r.unavailable) return this.setJavacInfo({ available: false, reason: r.reason });
      if (r.error) return this._setJavacText('javac: greška', 'missing', r.error);
      if (r.stale) return this.setJavacInfo(this.javacInfo);
      const summary = r.errors || r.warnings ? `javac: ${r.errors} gr. / ${r.warnings} upoz.` : 'javac: ✓ bez grešaka';
      this._setJavacText(summary, r.errors ? 'missing' : 'ok', `Provera kompajlerom trajala je ${VK.formatDuration(r.durationMs || 0)}`);
    }

    _showPosition(position) {
      this.el.position.textContent = position ? `Red ${position.lineNumber}, Kol ${position.column}` : '';
    }

    _showModelInfo() {
      const model = this.editor.getModel();
      if (!model) {
        for (const key of ['position', 'indent', 'eol', 'language']) this.el[key].textContent = '';
        return;
      }
      const options = model.getOptions();
      this.el.indent.textContent = options.insertSpaces ? `Razmaci: ${options.tabSize}` : `Tab: ${options.tabSize}`;
      this.el.eol.textContent = model.getEOL() === '\r\n' ? 'CRLF' : 'LF';
      const language = model.getLanguageId();
      this.el.language.textContent = language === 'java' ? 'Java' : language;
      this._showPosition(this.editor.getPosition());
    }
  };
})();
