/**
 * ============================================================================
 *  menu.js — meni aplikacije (Fajl, Izmeni, Prikaz, Pokreni, Pomoć)
 * ============================================================================
 *
 *  ZAŠTO SVOJ MENI, A NE PODRAZUMEVANI?
 *  Electron-ov podrazumevani meni ima prečice koje se "biju" sa editorom:
 *    Ctrl+R  = Reload prozora     <-> bi poništilo nesačuvane izmene
 *    Ctrl+W  = Zatvori prozor     <-> bi "pojeo" skraćenicu za brisanje reči
 *  Student pritisne Ctrl+R misleći na "ponovi", a ceo prozor se ponovo učita
 *  i nesačuvan kod nestane! Zato pravimo svoj meni po ovim pravilima:
 *
 *    1. Nijedna prečica oblika Ctrl+<slovo> koju editor koristi za komande
 *       (R, W, V, O, N, B, F, D, U, A, X...). Koristimo F-tastere, Ctrl+S
 *       i Ctrl+Shift+<slovo>.
 *    2. Nikada Ctrl+Alt+<slovo>: na srpskom (latiničnom) rasporedu tastature
 *       AltGr = Ctrl+Alt, pa bi npr. Ctrl+Alt+V "pojeo" znak @ (AltGr+V),
 *       a Ctrl+Alt+B znak { — Java bez { i @ ne može da se kuca!
 *    3. Stavke menija Izmeni (Ctrl+C/V/Z...) na Windows-u i Linux-u imaju
 *       registerAccelerator: false — prečica se PRIKAZUJE u meniju, ali je
 *       meni ne "krade", pa stiže do editora.
 *       Na macOS-u te prečice koriste Cmd, pa sukoba nema.
 *
 *  Stavke menija ne rade ništa same — šalju ID komande rendereru
 *  ('menu:command'), a renderer je izvršava iz svog registra komandi.
 *  Ista komanda se tako poziva i iz menija, i iz palete (F1).
 */
'use strict';

/**
 * @param {object} p
 * @param {string} p.platform            process.platform
 * @param {(id: string) => void} p.send   šalje komandu rendereru
 * @returns {Electron.MenuItemConstructorOptions[]}
 */
function buildMenuTemplate({ platform, send }) {
  const isMac = platform === 'darwin';
  const cmd = (id) => () => send(id);
  // Na Windows/Linux-u ne registrujemo Ctrl+C/V/X/Z/Y/A (vidi pravilo 3 gore).
  const editAccel = isMac ? {} : { registerAccelerator: false };
  // '&' ispred slova pravi "mnemonik" (Alt+F otvara meni Fajl) na Windows-u
  // i Linux-u; macOS ih ne koristi, pa ih tamo uklanjamo.
  const label = (text) => (isMac ? text.replace('&', '') : text);

  return [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: label('&Fajl'),
      submenu: [
        { label: 'Novi Java fajl', accelerator: 'CmdOrCtrl+Shift+N', click: cmd('file.new') },
        { type: 'separator' },
        { label: 'Otvori fajl…', click: cmd('file.open') },
        { label: 'Otvori folder…', click: cmd('file.openFolder') },
        { type: 'separator' },
        { label: 'Sačuvaj', accelerator: 'CmdOrCtrl+S', click: cmd('file.save') },
        { label: 'Sačuvaj kao…', accelerator: 'CmdOrCtrl+Shift+S', click: cmd('file.saveAs') },
        { label: 'Sačuvaj sve', click: cmd('file.saveAll') },
        { type: 'separator' },
        { label: 'Zatvori tab', accelerator: 'CmdOrCtrl+F4', click: cmd('file.close') },
        { type: 'separator' },
        // Na Windows/Linux-u Ctrl+Q je "završi program" u komandnoj liniji, pa izlaz ostaje Alt+F4.
        isMac ? { role: 'quit', label: 'Izađi' } : { role: 'quit', label: 'Izađi', registerAccelerator: false },
      ],
    },
    {
      label: label('&Izmeni'),
      submenu: [
        { role: 'undo', label: 'Poništi (Undo)', ...editAccel },
        { role: 'redo', label: 'Ponovi (Redo)', ...editAccel },
        { type: 'separator' },
        { role: 'cut', label: 'Iseci (Cut)', ...editAccel },
        { role: 'copy', label: 'Kopiraj (Copy)', ...editAccel },
        { role: 'paste', label: 'Nalepi (Paste)', ...editAccel },
        { role: 'selectAll', label: 'Izaberi sve (Select All)', ...editAccel },
        { type: 'separator' },
        // Pretragu nudimo kao komandu editora.
        { label: 'Pronađi (Find)', click: cmd('edit.find') },
        { label: 'Zameni (Replace)', click: cmd('edit.replace') },
      ],
    },
    {
      label: label('&Prikaz'),
      submenu: [
        { label: 'Paleta komandi', accelerator: 'CmdOrCtrl+Shift+P', click: cmd('view.commandPalette') },
        { type: 'separator' },
        { label: 'Explorer', accelerator: 'CmdOrCtrl+Shift+E', click: cmd('view.toggleSidebar') },
        { label: 'Donji panel', accelerator: 'CmdOrCtrl+J', click: cmd('view.togglePanel') },
        { label: 'Problemi', accelerator: 'CmdOrCtrl+Shift+M', click: cmd('view.showProblems') },
        { label: 'Izlaz', accelerator: 'CmdOrCtrl+Shift+U', click: cmd('view.showOutput') },
        { type: 'separator' },
        { type: 'separator' },
        { role: 'zoomIn', label: 'Uvećaj' },
        { role: 'zoomOut', label: 'Umanji' },
        { role: 'resetZoom', label: 'Podrazumevana veličina' },
        { role: 'togglefullscreen', label: 'Ceo ekran' },
      ],
    },
    {
      label: label('P&okreni'),
      submenu: [
        { label: 'Pokreni Java program', accelerator: 'F5', click: cmd('run.start') },
        { label: 'Zaustavi', accelerator: 'Shift+F5', click: cmd('run.stop') },
        { type: 'separator' },
        { label: 'Proveri kompajlerom', accelerator: 'CmdOrCtrl+Shift+B', click: cmd('run.check') },
      ],
    },
    {
      label: label('Po&moć'),
      submenu: [
        { label: 'Provera okruženja', click: cmd('help.checkEnvironment') },
        { label: 'Prečice', click: cmd('help.shortcuts') },
        { type: 'separator' },
        // DevTools na F12, kao u pregledaču (u Monacu F12 = "idi na definiciju", koju za Javu nemamo).
        { label: 'Developer Tools', accelerator: 'F12', click: (_item, win) => win && win.webContents.toggleDevTools() },
        // Ponovno učitavanje namerno BEZ prečice (Ctrl+R bi poništilo izmene), i preko renderera:
        // on zna da li ima nesačuvanih izmena i pita pre nego što ih izgubi.
        { label: 'Ponovo učitaj prozor', click: cmd('app.reload') },
      ],
    },
  ];
}

module.exports = { buildMenuTemplate };
