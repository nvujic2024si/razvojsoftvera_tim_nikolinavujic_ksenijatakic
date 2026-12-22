/**
 * ============================================================================
 *  ipc-handlers.js — "API server" main procesa za renderer
 * ============================================================================
 *
 *  IPC (Inter-Process Communication) je jedini način da renderer (stranica)
 *  zatraži nešto od main procesa. Ovde su sve tri varijante iz Electron
 *  dokumentacije:
 *
 *   1) ZAHTEV -> ODGOVOR   renderer: ipcRenderer.invoke('kanal', ...)
 *                          main:     ipcMain.handle('kanal', async (...) => rezultat)
 *      npr. čitanje fajla, dijalozi, javac provera
 *
 *   2) JEDNOSMERNO R -> M  renderer: ipcRenderer.send('kanal', ...)
 *                          main:     ipcMain.on('kanal', ...)
 *      npr. Stop, tekst za stdin, "imam nesačuvane izmene"
 *
 *   3) JEDNOSMERNO M -> R  main:     webContents.send('kanal', ...)
 *                          renderer: ipcRenderer.on('kanal', ...) (preko preload-a)
 *      npr. izlaz programa koji radi, komande iz menija
 *
 *  Zavisnosti (ipcMain, dialog...) se prosleđuju kao parametri — tako modul
 *  ne mora da zna odakle dolaze, a u testovima možemo da podmetnemo lažne
 *  (dependency injection).
 */
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');

/**
 * Da li poruka dolazi iz NAŠE stranice? Aplikacija učitava samo lokalni
 * index.html (file://) i blokira navigaciju, pa je ovo dodatni sloj zaštite
 * ako bi neka strana stranica ikada bila učitana.
 */
function isTrustedSender(event) {
  const url = event && event.senderFrame && event.senderFrame.url;
  return typeof url === 'string' && url.startsWith('file:');
}

/**
 * @param {object} deps
 * @param {Electron.IpcMain} deps.ipcMain
 * @param {Electron.Dialog} deps.dialog
 * @param {() => Electron.BrowserWindow|null} deps.getWindow
 * @param {import('./workspace').Workspace} deps.workspace
 * @param {import('./java-toolchain').JavaToolchain} deps.toolchain
 * @param {object} deps.appInfo                     statične informacije o aplikaciji
 * @param {(dirty: boolean) => void} deps.onDirtyChanged
 */
function registerIpcHandlers(deps) {
  const { ipcMain, dialog, getWindow, workspace, toolchain, appInfo, onDirtyChanged } = deps;
  // Poslednji folder iz dijaloga. Od Electron 43 dijalog bez defaultPath otvara
  // "Downloads", pa sami pamtimo gde je korisnik bio.
  let lastDirectory = appInfo.examplesDir;

  /** ipcMain.handle sa proverom pošiljaoca. Bačena greška stiže u renderer kao odbijen Promise. */
  const handle = (channel, fn) =>
    ipcMain.handle(channel, async (event, ...args) => {
      if (!isTrustedSender(event)) throw new Error(`IPC poziv '${channel}' iz nepoznatog izvora je odbijen.`);
      return fn(...args);
    });
  /** ipcMain.on sa proverom pošiljaoca (za jednosmerne poruke). */
  const on = (channel, fn) =>
    ipcMain.on(channel, (event, ...args) => {
      if (isTrustedSender(event)) fn(...args);
    });

  // ---- Informacije o aplikaciji -------------------------------------------------
  handle('app:get-info', () => appInfo);

  // ---- Dijalozi (korisnik bira — tek tada main proces DOZVOLJAVA putanju) --------
  handle('dialog:open-folder', async () => {
    const result = await dialog.showOpenDialog(getWindow(), {
      title: 'Otvori folder',
      defaultPath: lastDirectory,
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const dir = result.filePaths[0];
    workspace.allowDirectory(dir);
    lastDirectory = dir;
    return { path: dir, name: path.basename(dir) || dir };
  });

  handle('dialog:open-file', async () => {
    const result = await dialog.showOpenDialog(getWindow(), {
      title: 'Otvori fajl',
      defaultPath: lastDirectory,
      properties: ['openFile'],
      filters: [
        { name: 'Java', extensions: ['java'] },
        { name: 'Svi fajlovi', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const file = result.filePaths[0];
    workspace.allowFile(file);
    lastDirectory = path.dirname(file);
    return { path: file, content: await workspace.readTextFile(file) };
  });

  handle('dialog:save-as', async (suggestedName, content) => {
    const result = await dialog.showSaveDialog(getWindow(), {
      title: 'Sačuvaj kao',
      defaultPath: path.join(lastDirectory, String(suggestedName || 'Main.java')),
      filters: [
        { name: 'Java', extensions: ['java'] },
        { name: 'Svi fajlovi', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePath) return null;
    workspace.allowFile(result.filePath);
    lastDirectory = path.dirname(result.filePath);
    await workspace.writeTextFile(result.filePath, content);
    return result.filePath;
  });

  // ---- Fajl sistem (samo unutar dozvoljenih putanja — vidi workspace.js) ---------
  handle('fs:read-directory', (dir) => workspace.listDirectory(dir));
  handle('fs:read-file', (file) => workspace.readTextFile(file));
  handle('fs:write-file', (file, content) => workspace.writeTextFile(file, content));
  handle('fs:make-dir', (dir) => workspace.makeDirectory(dir));
  handle('fs:delete', (target) => workspace.deletePath(target));
  handle('fs:rename', (target, newName) => workspace.renamePath(target, newName));
  // Renderer sme da "dozvoli" folder koji je sam napravio (npr. raspakovani
  // zadatak) — bez ovoga bi ga Workspace odbio posle restarta aplikacije.
  handle('fs:allow-directory', (dir) => { workspace.allowDirectory(dir); return true; });

  // ---- Praćenje foldera: Explorer se sam osvežava kad se fajlovi dodaju/ Brišu.
  // fs.watch sa recursive:true radi na Windows-u; debounce sprečava „storm"
  // događaja dok se raspakuje ZIP (mnogo fajlova odjednom).
  let dirWatcher = null;
  let watchTimer = null;
  on('fs:watch', (dir) => {
    try { if (dirWatcher) dirWatcher.close(); } catch { /* već zatvoren */ }
    dirWatcher = null;
    if (typeof dir !== 'string' || !workspace.isAllowed(dir)) return;
    try {
      dirWatcher = fs.watch(dir, { recursive: true }, () => {
        clearTimeout(watchTimer);
        watchTimer = setTimeout(() => {
          const win = getWindow();
          if (win && !win.isDestroyed()) win.webContents.send('fs:changed');
        }, 300);
      });
    } catch { dirWatcher = null; }
  });

  // Čuvanje binarnog sadržaja (npr. ZIP studentskih rešenja sa servera).
  handle('fs:save-bytes', async (suggestedName, bytes) => {
    const result = await dialog.showSaveDialog(getWindow(), {
      title: 'Sačuvaj',
      defaultPath: path.join(lastDirectory, String(suggestedName || 'resenje.zip')),
    });
    if (result.canceled || !result.filePath) return null;
    workspace.allowFile(result.filePath);
    lastDirectory = path.dirname(result.filePath);
    const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
    await fsp.writeFile(result.filePath, buffer);
    return result.filePath;
  });

  // ---- Java -----------------------------------------------------------------------
  handle('java:detect', (refresh) => toolchain.detect({ refresh: !!refresh }));

  handle('java:check', (file) => toolchain.check(workspace.assertAllowed(file)));

  handle('java:run', (file) => {
    const target = workspace.assertAllowed(file);
    return toolchain.run(target, (event) => {
      // Događaji stižu dok program radi -> šaljemo ih prozoru (varijanta 3).
      const win = getWindow();
      if (win && !win.isDestroyed()) win.webContents.send('java:run-event', event);
    });
  });

  on('java:stop', () => toolchain.stop());
  on('java:stdin', (text) => {
    if (typeof text === 'string') toolchain.writeStdin(text);
  });
  on('java:stdin-close', () => toolchain.closeStdin());

  // ---- Automatsko slanje rešenja (bonus) ------------------------------------------
  // Tajmer živi u MAIN procesu i povremeno šalje komandu 'app:auto-submit'
  // rendereru, koji je izvršava (pakovanje ZIP-a + slanje na server).
  // Renderer ne mora da "pazi" na vreme — slanje radi i ako se prozor
  // ponovo učita, a renderer samo reaguje na komande.
  const AUTO_SEND_MS = 5 * 60 * 1000;
  let autoSendTimer = null;
  on('auto-submit:start', () => {
    if (autoSendTimer) return; // već radi — komanda je idempotentna
    autoSendTimer = setInterval(() => {
      const win = getWindow();
      if (win && !win.isDestroyed()) win.webContents.send('app:auto-submit');
    }, AUTO_SEND_MS);
    if (typeof autoSendTimer.unref === 'function') autoSendTimer.unref();
  });
  on('auto-submit:stop', () => {
    if (autoSendTimer) { clearInterval(autoSendTimer); autoSendTimer = null; }
  });

  // ---- Stanje prozora ---------------------------------------------------------------
  on('app:set-dirty', (dirty) => onDirtyChanged(!!dirty));
}

module.exports = { registerIpcHandlers, isTrustedSender };
