/**
 * ============================================================================
 *  util.js — male pomoćne funkcije koje koriste svi delovi renderera
 * ============================================================================
 */
(function () {
  'use strict';
  const VK = (window.LMS = window.LMS || {});

  /** document.getElementById, skraćeno. */
  VK.$ = (id) => document.getElementById(id);

  /**
   * Pravi DOM element bez innerHTML-a (innerHTML sa korisničkim tekstom je
   * klasičan izvor XSS propusta — ime fajla "<img onerror=...>.java"!).
   *   VK.el('span', { class: 'x', title: 't', onclick: fn }, ['tekst', drugiElement])
   */
  VK.el = function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of [].concat(children)) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  };

  /** Codicon ikonica: VK.icon('play') -> <i class="codicon codicon-play"> */
  VK.icon = (name, extraClass = '') => VK.el('i', { class: `codicon codicon-${name} ${extraClass}`.trim() });

  /**
   * "Debounce": funkcija se izvrši tek kad prestanu pozivi duže od `ms`.
   * Linter tako ne radi na SVAKI pritisak tastera, nego kad korisnik zastane.
   */
  VK.debounce = function debounce(fn, ms) {
    let timer = null;
    const debounced = (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), ms);
    };
    debounced.cancel = () => clearTimeout(timer);
    return debounced;
  };

  /** Ime fajla iz putanje (radi i sa \ i sa /). */
  VK.basename = (p) => (p ? String(p).split(/[\\/]/).pop() : '');
  /** Folder iz putanje. */
  VK.dirname = (p) => {
    const s = String(p || '');
    const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
    return i > 0 ? s.slice(0, i) : s;
  };
  /** Spaja folder i ime, sa separatorom koji folder već koristi. */
  VK.joinPath = (dir, name) => {
    const sep = String(dir).includes('\\') ? '\\' : '/';
    return String(dir).replace(/[\\/]+$/, '') + sep + name;
  };
  /** Da li su dve putanje isti fajl? (Windows putanje sa "C:\" se porede bez razlike u velikim slovima) */
  VK.samePath = (a, b) => {
    if (!a || !b) return false;
    const winStyle = /^[a-zA-Z]:[\\/]/.test(a) || /^[a-zA-Z]:[\\/]/.test(b);
    const norm = (p) => {
      const s = String(p).replace(/\\/g, '/').replace(/\/+$/, '');
      return winStyle ? s.toLowerCase() : s;
    };
    return norm(a) === norm(b);
  };

  /**
   * Poruka greške bez Electron-ovog prefiksa:
   * "Error invoking remote method 'fs:read-file': Error: Pristup odbijen..." -> "Pristup odbijen..."
   */
  VK.errorMessage = (err) =>
    String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (?:[A-Za-z]*Error: )?/, '');

  /** Kratko obaveštenje u donjem desnom uglu (kao "notifications" u VS Code-u). */
  VK.toast = function toast(message, level = 'info', timeoutMs = 4500) {
    const host = VK.$('toasts');
    if (!host) return;
    const node = VK.el('div', { class: `toast ${level}`, role: 'status', text: message });
    host.append(node);
    setTimeout(() => node.remove(), timeoutMs);
  };

  /** Formatira trajanje: 850 -> "850 ms", 2300 -> "2.3 s" */
  VK.formatDuration = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

  /**
   * Mali dijalog umesto window.prompt()/confirm() — Electron ih NE PODRŽAVA
   * (zato su stara "+" dugmad "ćutke" otkazivala radnju).
   *   const r = await VK.uiDialog({ title:'Novi fajl', input:true, defaultValue:'a.java' });
   *   -> { ok:true, value:'a.java' } ili { ok:false }
   */
  VK.uiDialog = function uiDialog({ title = '', message = '', input = false, defaultValue = '', okText = 'OK', danger = false } = {}) {
    const overlay = VK.$('app-dialog');
    if (!overlay) return Promise.resolve({ ok: false, value: '' });
    return new Promise((resolve) => {
      const titleEl = VK.$('dlg-title');
      const msgEl = VK.$('dlg-message');
      const inputEl = VK.$('dlg-input');
      const okBtn = VK.$('dlg-ok');
      const cancelBtn = VK.$('dlg-cancel');
      titleEl.textContent = title;
      msgEl.textContent = message;
      msgEl.style.display = message ? '' : 'none';
      inputEl.style.display = input ? 'block' : 'none';
      inputEl.value = defaultValue;
      okBtn.textContent = okText;
      okBtn.style.background = danger ? '#fb4934' : '#b8bb26';
      okBtn.style.color = danger ? '#ebdbb2' : '#282828';
      overlay.style.display = 'flex';
      const cleanup = () => {
        overlay.style.display = 'none';
        okBtn.onclick = cancelBtn.onclick = overlay.onclick = inputEl.onkeydown = null;
      };
      const finish = (ok) => { cleanup(); resolve({ ok, value: inputEl.value }); };
      okBtn.onclick = () => finish(true);
      cancelBtn.onclick = () => finish(false);
      overlay.onclick = (e) => { if (e.target === overlay) finish(false); };
      inputEl.onkeydown = (e) => {
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      };
      (input ? inputEl : okBtn).focus();
      if (input) inputEl.select();
    });
  };
})();
