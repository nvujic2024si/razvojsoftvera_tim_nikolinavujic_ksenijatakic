/**
 * ============================================================================
 *  todo-highlighter.js — isticanje TODO delova projekta
 * ============================================================================
 *  Bonus funkcionalnost (3 poena): delovi koda koje je nastavnik označio
 *  (// TODO, # TODO, /* TODO *\/ ili blok TODO-START ... TODO-END) se
 *  vizuelno ističu u editoru — obojena pozadina linije/bloka, marker u
 *  gutter-u, marker na overview ruleru i opis na hover-u.
 *
 *  Monaco dekoracije važe za MODEL, a editor uvek prikazuje jedan model,
 *  pa ovde pratimo aktivni dokument: na promenu dokumenta i na izmene
 *  teksta (uz debounce) skeniramo njegove linije i postavljamo
 *  dekoracije preko editor.deltaDecorations.
 */
(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});

  const START_RE = /\bTODO-START\b/i;
  const END_RE = /\bTODO-END\b/i;
  const TODO_RE = /\bTODO\b/i;

  VK.TodoHighlighter = class TodoHighlighter {
    constructor({ monaco, documents, editor }) {
      this.monaco = monaco;
      this.documents = documents;
      this.editor = editor;
      this._ids = [];
      this._pending = null;

      documents.on('activated', () => this._schedule());
      documents.on('changed', () => this._schedule());
      documents.on('closed', () => { this._ids = []; this._schedule(); });
      this._schedule();
    }

    _schedule() {
      clearTimeout(this._pending);
      this._pending = setTimeout(() => this._scan(), 250);
    }

    _scan() {
      const doc = this.documents.active;
      const model = doc && !doc.model.isDisposed() ? doc.model : null;
      const isJava = !!(doc && this.documents.isJava(doc));
      if (!model || !isJava) {
        this._ids = this.editor.deltaDecorations(this._ids, []);
        return;
      }
      const ruler = this.monaco.editor.OverviewRulerLane;
      const lineCount = model.getLineCount();
      const decorations = [];
      const rulerOpts = { color: '#fabd2f', position: ruler ? ruler.Right : 0 };

      for (let line = 1; line <= lineCount; line++) {
        const text = model.getLineContent(line);
        if (START_RE.test(text)) {
          // TODO-START ... TODO-END blok: istakni ceo opseg.
          let end = line;
          for (let j = line + 1; j <= Math.min(lineCount, line + 500); j++) {
            if (END_RE.test(model.getLineContent(j))) { end = j; break; }
          }
          decorations.push({
            range: new this.monaco.Range(line, 1, end, model.getLineContent(end).length + 1),
            options: {
              isWholeLine: true,
              className: 'todo-line todo-block',
              overviewRuler: rulerOpts,
              hoverMessage: { value: `**TODO blok** — ${text.trim()}` },
            },
          });
          // glyph kockica samo na prvoj liniji bloka
          decorations.push({
            range: new this.monaco.Range(line, 1, line, 1),
            options: {
              isWholeLine: true,
              linesDecorationsClassName: 'todo-glyph todo-glyph-todo',
              hoverMessage: { value: `**TODO blok** — ${text.trim()}` },
            },
          });
          line = end; // unutrašnje linije ne skeniraj posebno — blok ih pokriva
          continue;
        }
        if (END_RE.test(text)) continue;
        if (!TODO_RE.test(text)) continue;
        decorations.push({
          range: new this.monaco.Range(line, 1, line, text.length + 1),
          options: {
            isWholeLine: true,
            className: 'todo-line todo-todo',
            linesDecorationsClassName: 'todo-glyph todo-glyph-todo',
            overviewRuler: rulerOpts,
            hoverMessage: { value: `**TODO** — ${text.trim()}` },
          },
        });
      }
      this._ids = this.editor.deltaDecorations(this._ids, decorations);
    }
  };
})();
