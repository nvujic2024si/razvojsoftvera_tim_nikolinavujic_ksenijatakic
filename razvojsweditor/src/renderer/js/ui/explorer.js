/**
 * ============================================================================
 *  explorer.js — stablo fajlova (levo)
 * ============================================================================
 *  Sadržaj foldera učitava se "lenjo" (lazy): tek kad korisnik otvori folder,
 *  šaljemo IPC zahtev main procesu (electronAPI.readDirectory). Renderer sam
 *  ne može da čita disk — tako je i bezbednije (vidi src/main/workspace.js).
 *
 *  Stablo može imati VIŠE root foldera (kao VS Code multi-root):
 *  "Otvori folder" DODaje root, a "setRoot" postavlja tačno jedan
 *  (koristi se posle preuzimanja zadatka / otvaranja rešenja).
 */
(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});

  VK.ExplorerView = class ExplorerView {
    constructor({ treeContainer, rootLabel, api, documents }) {
      this.tree = treeContainer;
      this.rootLabel = rootLabel;
      this.api = api;
      this.documents = documents;
      /** @type {Array<object>} root folderi: {path,name,type,expanded,children,error} */
      this.roots = [];
      this.selectedPath = null;
      // Skriveni čvorovi (samo iz prikaza — fajlovi ostaju na disku, ali se
      // NE predaju jer ih createZipFromDir izuzima). Čuva se u localStorage
      // da preživi restart aplikacije.
      try { this.hidden = new Set(JSON.parse(localStorage.getItem('lms_hidden_nodes') || '[]')); }
      catch (e) { this.hidden = new Set(); }
      for (const event of ['activated', 'dirty-changed', 'renamed', 'closed']) documents.on(event, () => this.render());
      // Automatsko osvežavanje: main proces javi kad se sadržaj foldera promeni
      // (dodavanje/brisanje fajla, raspakivanje ZIP-a...). Debounce jer jedan
      // unzip proizvede na desetine događaja zaredom.
      if (api.onFsChanged) {
        let pending = null;
        api.onFsChanged(() => {
          clearTimeout(pending);
          pending = setTimeout(() => this.refresh(), 400);
        });
      }
      // Delete/Backspace SAKRIJE označeni čvor iz prikaza (ne briše fajl);
      // F2 preimenuje. Redovi su focusabilni.
      treeContainer.addEventListener('keydown', (e) => {
        if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedPath) {
          e.preventDefault();
          this.hideSelected();
        } else if (e.key === 'F2' && this.selectedPath) {
          e.preventDefault();
          this.renameSelected();
        }
      });
    }

    /** Prvi root (kompatibilnost sa starim pozivima). */
    get root() {
      return this.roots[0] || null;
    }

    _findByPath(node, target) {
      if (!node) return null;
      if (VK.samePath(node.path, target)) return node;
      for (const child of node.children || []) {
        const found = this._findByPath(child, target);
        if (found) return found;
      }
      return null;
    }

    /** Traži čvor po putanji u SVIM rootovima. */
    findNode(target) {
      for (const root of this.roots) {
        const found = this._findByPath(root, target);
        if (found) return found;
      }
      return null;
    }

    _findNode(target) {
      const walk = (nodes) => {
        for (const n of nodes || []) {
          if (VK.samePath(n.path, target)) return n;
          const found = walk(n.children);
          if (found) return found;
        }
        return null;
      };
      return walk(this.roots);
    }

    /** Preimenovanje označenog fajla/foldera (F2). */
    async renameSelected() {
      const target = this.selectedPath;
      if (!target) return;
      const node = this._findNode(target);
      if (!node) return;
      const r = await VK.uiDialog({
        title: node.type === 'directory' ? 'Preimenuj folder' : 'Preimenuj fajl',
        message: 'Novo ime:', input: true, defaultValue: node.name, okText: 'Preimenuj',
      });
      if (!r.ok) return;
      const novoIme = (r.value || '').trim();
      if (!novoIme || novoIme === node.name) return;
      try {
        const newPath = await this.api.renamePath(target, novoIme);
        const doc = this.documents && this.documents.docs.find((d) => VK.samePath(d.path, target));
        if (doc) {
          doc.path = newPath;
          doc.name = VK.basename(newPath);
          this.documents.emit('renamed', doc);
        }
        this.selectedPath = newPath;
        await this.refresh();
        VK.toast(`Preimenovano u ${VK.basename(newPath)}`, 'success');
      } catch (err) {
        VK.toast(`Preimenovanje nije uspelo: ${VK.errorMessage(err)}`, 'error');
      }
    }

    /** Da li je putanja skrivena (ili je unutar skrivenog foldera). */
    _isHidden(p) {
      if (!p) return false;
      const norm = String(p).replace(/\\/g, '/').toLowerCase();
      for (const h of this.hidden) {
        const hn = String(h).replace(/\\/g, '/').toLowerCase();
        if (norm === hn || norm.startsWith(hn + '/')) return true;
      }
      return false;
    }

    _saveHidden() {
      try { localStorage.setItem('lms_hidden_nodes', JSON.stringify([...this.hidden])); } catch (e) { /* quota */ }
    }

    /** Sakriva označenu stavku iz prikaza (Delete taster / dugme u toolbaru).
     *  Fajl OSTaje na disku, ali se izuzima iz ZIP-a pri predaji. */
    async hideSelected() {
      const target = this.selectedPath;
      if (!target || this._isHidden(target)) return;
      const node = this.findNode(target);
      const name = node ? node.name : VK.basename(target);
      this.hidden.add(target);
      this._saveHidden();
      // Ako je skriveni fajl otvoren u editoru, zatvori tab (nije više u stablu).
      const doc = this.documents && this.documents.find ? this.documents.find(target) : null;
      if (doc) this.documents.close(doc, { force: true });
      this.selectedPath = null;
      this.render();
      VK.toast(`Sakriveno iz prikaza: ${name} — neće biti predato`, 'info');
    }

    /** Vraća sve skriveno u prikaz. */
    showAll() {
      if (!this.hidden.size) return;
      this.hidden.clear();
      this._saveHidden();
      this.render();
      VK.toast('Sve skriveno je ponovo vidljivo.', 'info');
    }

    /** Apsolutne putanje skrivenih čvorova — šalju se main procesu pri ZIPovanju. */
    hiddenPaths() {
      return [...this.hidden];
    }

    /** Briše označenu stavku (stari disk-delete — više se ne koristi iz UI-a). */
    async deleteSelected() {
      const target = this.selectedPath;
      if (!target || !this.api.deletePath) return;
      const node = this.findNode(target);
      const name = node ? node.name : VK.basename(target);
      const r = await VK.uiDialog({
        title: 'Brisanje',
        message: `Obrisati "${name}"?${node && node.type === 'directory' ? ' (folder i sav sadržaj)' : ''}`,
        okText: 'Obriši',
        danger: true,
      });
      if (!r.ok) return;
      try {
        await this.api.deletePath(target);
        const doc = this.documents.find(target);
        if (doc) this.documents.close(doc, { force: true });
        this.selectedPath = null;
        await this.refresh();
        VK.toast(`Obrisano: ${name}`, 'info');
      } catch (err) {
        VK.toast(`Brisanje nije uspelo: ${VK.errorMessage(err)}`, 'error');
      }
    }

    /** Postavlja tačno JEDAN root (npr. posle "Preuzmi zadatak" — stablo se resetuje). */
    async setRoot(dirPath, name) {
      this.roots = [];
      this.selectedPath = null;
      // Sveže preuzet zadatak = čist početak: skriveni čvorovi unutar
      // tog foldera se zaboravljaju (inače bi se " izgubili" iz predaje).
      const norm = String(dirPath).replace(/\\/g, '/').toLowerCase();
      for (const h of [...this.hidden]) {
        const hn = String(h).replace(/\\/g, '/').toLowerCase();
        if (hn === norm || hn.startsWith(norm + '/')) this.hidden.delete(h);
      }
      this._saveHidden();
      await this.addRoot(dirPath, name);
    }

    /** DODaje još jedan root u stablo ("Otvori folder") — postojeći se ne brišu. */
    async addRoot(dirPath, name) {
      const postojeci = this.roots.find((r) => VK.samePath(r.path, dirPath));
      if (postojeci) {
        // Root već postoji — osveži sadržaj (folder je mogao biti prazan
        // ili promenjen dok app radi, npr. ponovno preuzimanje zadatka).
        await this._load(postojeci);
        postojeci.expanded = true;
        this.render();
        return;
      }
      const node = { path: dirPath, name: name || VK.basename(dirPath), type: 'directory', expanded: true, children: null };
      this.roots.push(node);
      if (this.api.watchDirectory) this.api.watchDirectory(dirPath);
      // Dozvoli folder u main procesu — inače ga Workspace odbija posle
      // restarta aplikacije (npr. "Preuzmi zadatak" iz localStorage putanje).
      if (this.api.allowDirectory) this.api.allowDirectory(dirPath);
      await this._load(node);
      this.render();
    }

    async refresh() {
      if (!this.roots.length) return;
      const reload = async (node) => {
        if (node.type !== 'directory' || !node.expanded) return;
        const previous = new Map((node.children || []).map((c) => [c.path, c]));
        await this._load(node);
        for (const child of node.children || []) {
          const old = previous.get(child.path);
          if (old && old.expanded) {
            child.expanded = true;
            await reload(child);
          }
        }
      };
      for (const root of this.roots) await reload(root);
      this.render();
    }

    collapseAll() {
      const walk = (node) => {
        node.expanded = false;
        for (const child of node.children || []) walk(child);
      };
      for (const root of this.roots) walk(root);
      this.render();
    }

    /** Traži fajl po imenu u već učitanom delu stabla (za :e Ime.java). */
    findFile(name) {
      const stack = [...this.roots];
      while (stack.length) {
        const node = stack.pop();
        if (node.type === 'file' && node.name.toLowerCase() === name.toLowerCase()) return node.path;
        stack.push(...(node.children || []));
      }
      return null;
    }

    async _load(node) {
      try {
        const entries = await this.api.readDirectory(node.path);
        node.children = entries.filter((e) => !this._isHidden(e.path)).map((e) => ({ ...e, expanded: false, children: null }));
        node.error = null;
      } catch (err) {
        node.children = [];
        node.error = VK.errorMessage(err);
      }
    }

    async _toggle(node) {
      node.expanded = !node.expanded;
      // children=[] (prazan niz) je "učitan" ali folder je mogao biti prazan
      // u trenutku učitavanja (npr. ZIP se raspakovao posle) — ponovo učitaj.
      if (node.expanded && (!node.children || node.children.length === 0)) await this._load(node);
      this.render();
    }

    render() {
      if (!this.roots.length) {
        this.rootLabel.textContent = '';
        this.tree.replaceChildren(VK.el('div', { class: 'tree-message', text: 'Nijedan folder nije otvoren.' }));
        return;
      }
      this.rootLabel.textContent = this.roots.map((r) => r.name).join('  ·  ');
      this.rootLabel.title = this.roots.map((r) => r.path).join('\n');
      const rows = [];
      const activePath = this.documents.active && this.documents.active.path;
      // Jedan virtualni root "Projekat" — svi otvoreni folderi su njegove
      // "poddirektorijume" (kao u VS Code workspace folderu).
      const pseudo = {
        path: null, name: 'Projekat', type: 'directory',
        expanded: this._pseudoExpanded !== false, children: this.roots, synthetic: true,
      };
      rows.push(this._row(pseudo, 0, activePath));
      if (pseudo.expanded) {
        for (const root of this.roots) {
          if (this._isHidden(root.path)) continue;
          rows.push(this._row(root, 1, activePath));
          if (root.error) rows.push(VK.el('div', { class: 'tree-message', text: `Greška: ${root.error}`, style: `padding-left:${22}px` }));
          if (root.expanded) {
            const walk = (node, depth) => {
              for (const child of node.children || []) {
                if (this._isHidden(child.path)) continue;
                rows.push(this._row(child, depth, activePath));
                if (child.type === 'directory' && child.expanded) walk(child, depth + 1);
              }
              if (node.error) rows.push(VK.el('div', { class: 'tree-message', text: node.error }));
            };
            walk(root, 2);
          }
        }
      }
      this.tree.replaceChildren(...rows);
    }

    _row(node, depth, activePath) {
      const isDir = node.type === 'directory';
      const isJava = /\.java$/i.test(node.name);
      const openDoc = !isDir && this.documents.find(node.path);
      const classes = ['tree-row'];
      if (!isDir && activePath && node.path && VK.samePath(activePath, node.path)) classes.push('active');
      if (node.path && this.selectedPath && VK.samePath(this.selectedPath, node.path)) classes.push('selected');
      if (openDoc && this.documents.isDirty(openDoc)) classes.push('dirty');
      return VK.el(
        'div',
        {
          class: classes.join(' '),
          role: 'treeitem',
          title: node.path,
          tabindex: '0',
          style: `padding-left:${8 + depth * 14}px`,
          // Kao u VimKod-u: JEDAN klik otvara fajl, a folder otvara/zatvara.
          // Klik istovremeno selektuje red (treba za Delete i "novi fajl unutra").
          onclick: (e) => {
            e.currentTarget.focus();
            if (node.path) {
              this.selectedPath = node.path;
              this.render();
            }
            if (isDir) {
              if (node.synthetic) { node.expanded = !node.expanded; this._pseudoExpanded = node.expanded; this.render(); }
              else this._toggle(node);
            } else {
              this._open(node.path);
            }
          },
        },
        [
          VK.el('span', { class: 'twistie' }, isDir ? [VK.icon(node.expanded ? 'chevron-down' : 'chevron-right')] : []),
          VK.icon(isDir ? (node.expanded ? 'folder-opened' : 'folder') : isJava ? 'file-code' : 'file', `kind ${isDir ? 'folder' : isJava ? 'java' : 'file'}`),
          VK.el('span', { class: 'name', text: node.name }),
        ],
      );
    }

    async _open(filePath) {
      try {
        await this.documents.open(filePath);
      } catch (err) {
        VK.toast(`Fajl nije otvoren: ${VK.errorMessage(err)}`, 'error');
      }
    }

    /** Rekurzivno otvara sve fajlove u stablu (npr. sve .java iz preuzetog zadatka). */
    async openAllFiles() {
      const files = [];
      const walk = async (node) => {
        if (node.type === 'directory') {
          if (!node.children) await this._load(node);
          for (const child of node.children || []) await walk(child);
        } else {
          files.push(node.path);
        }
      };
      for (const root of this.roots) await walk(root);
      for (const file of files) {
        try { await this.documents.open(file); } catch (err) { /* nepostojeći/nečitljivi fajlovi se preskaču */ }
      }
      this.render();
      return files.length;
    }
  };
})();
