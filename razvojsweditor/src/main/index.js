'use strict';
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const AdmZip = require('adm-zip');
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const { Workspace } = require('./workspace');
const { JavaToolchain } = require('./java-toolchain');
const { registerIpcHandlers } = require('./ipc-handlers');
const { buildMenuTemplate } = require('./menu');
const { attachSmokeTest } = require('./smoke-test');

const IS_SMOKE = process.argv.includes('--smoke');
const IS_DEV = process.argv.includes('--dev');
const RENDERER_HTML = path.join(__dirname, '..', 'renderer', 'index.html');
const PRELOAD_SCRIPT = path.join(__dirname, '..', 'preload', 'preload.js');
const EXAMPLES_DIR = path.join(app.getAppPath(), 'examples');

const workspace = new Workspace();
const toolchain = new JavaToolchain();
let mainWindow = null;
let hasUnsavedChanges = false;

workspace.allowDirectory(EXAMPLES_DIR);

// --- IPC za OS nalog (Autofill) ---
ipcMain.handle('get-os-user', () => {
  try {
    const userInfo = os.userInfo();
    return { username: userInfo.username, homedir: userInfo.homedir };
  } catch (e) {
    return { username: 'Student', homedir: '' };
  }
});

// Raspakuje ZIP bafer u ciljni folder BEZ da ikad upisuje .zip unutar njega:
// prvo u temp folder (van stabla), pa premešta sadržaj. Zahvaljujući tome
// Explorer watcher ne vidi "duh" fajla koji se pojavi pa nestane.
async function extractZipBufferToDir(zipBuffer, targetDir) {
  const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'raf-lms-'));
  try {
    const zipPath = path.join(tmp, 'arhiva.zip');
    await fs.promises.writeFile(zipPath, zipBuffer);
    const outTmp = path.join(tmp, 'out');
    await fs.promises.mkdir(outTmp, { recursive: true });
    new AdmZip(zipPath).extractAllTo(outTmp, true);

    await fs.promises.rm(targetDir, { recursive: true, force: true });
    await fs.promises.mkdir(targetDir, { recursive: true });
    for (const entry of await fs.promises.readdir(outTmp)) {
      await fs.promises.rename(path.join(outTmp, entry), path.join(targetDir, entry));
    }
  } finally {
    await fs.promises.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

// --- IPC za čuvanje i raspakivanje ZIP zadatka ---
// folderLabel = prepoznatljiv naziv (npr. "Zadatak_Grupa_A") — vidi se u Exploreru.
ipcMain.handle('extract-task-zip', async (event, arrayBuffer, folderLabel) => {
  try {
    const baseDir = path.join(os.homedir(), 'Downloads', 'RAF_Zadaci');
    const safe = String(folderLabel || 'Zadatak').replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '') || 'Zadatak';
    const taskDir = path.join(baseDir, safe);
    // Folder zadatka sme da se čita/piše kroz workspace (Explorer, čuvanje,
    // javac) — inače bi ga Workspace odbio jer nije "otvoren" dijalogom.
    workspace.allowDirectory(taskDir);

    await extractZipBufferToDir(Buffer.from(arrayBuffer), taskDir);
    return { success: true, path: taskDir };
  } catch (error) {
    console.error("Greška pri raspakivanju:", error);
    return { success: false, error: error.message };
  }
});

// --- IPC: raspakivanje studentskog rešenja (nastavnik pregleda kod u editoru) ---
// folderName = prepoznatljiv naziv studenta (npr. "Petar_Petrovic_PN_11_2024_12")
ipcMain.handle('extract-solution-zip', async (event, arrayBuffer, folderName) => {
  try {
    const baseDir = path.join(os.homedir(), 'Downloads', 'RAF_Zadaci', 'Resenja');
    const safe = String(folderName || 'Resenje').replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '') || 'Resenje';
    const solutionDir = path.join(baseDir, safe);

    workspace.allowDirectory(solutionDir);
    await extractZipBufferToDir(Buffer.from(arrayBuffer), solutionDir);
    return { success: true, path: solutionDir };
  } catch (error) {
    console.error("Greška pri raspakivanju rešenja:", error);
    return { success: false, error: error.message };
  }
});

// --- IPC: pakovanje foldera u ZIP (predaja rada studenta) ---
ipcMain.handle('workspace:create-zip', async (event, dirPath, excludePaths) => {
  try {
    const target = workspace.assertAllowed(dirPath);
    const zip = new AdmZip();
    // Putanje koje je korisnik sakrio u stablu (samo iz prikaza) — izuzimaju
    // se iz ZIP-a, iako fajlovi i dalje postoje na disku.
    const excl = (Array.isArray(excludePaths) ? excludePaths : [])
      .map((p) => path.relative(target, String(p)))
      .filter((r) => r && !r.startsWith('..') && !path.isAbsolute(r))
      .map((r) => r.split(path.sep).join('/').toLowerCase());
    const filter = excl.length
      ? (p) => {
          const norm = String(p).replace(/\\/g, '/').toLowerCase();
          return !excl.some((e) => norm === e || norm.startsWith(e + '/'));
        }
      : undefined;
    zip.addLocalFolder(target, undefined, filter);
    return zip.toBuffer();
  } catch (error) {
    console.error("Greška pri pakovanju:", error);
    throw new Error(error.message);
  }
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 560,
    title: 'RAF LMS',
    backgroundColor: '#1d2021',
    show: false,
    autoHideMenuBar: false,
    webPreferences: {
      preload: PRELOAD_SCRIPT,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (IS_DEV) mainWindow.webContents.openDevTools({ mode: 'detach' });
  });

  mainWindow.loadFile(RENDERER_HTML);

  mainWindow.webContents.on('will-navigate', (event, legacyUrl) => {
    const url = event.url || legacyUrl;
    if (url !== mainWindow.webContents.getURL()) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('close', (event) => {
    if (!hasUnsavedChanges || IS_SMOKE) return;
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      buttons: ['Zatvori bez čuvanja', 'Otkaži'],
      defaultId: 1,
      cancelId: 1,
      title: 'Nesačuvane izmene',
      message: 'Neki fajlovi imaju nesačuvane izmene.',
    });
    if (choice === 1) event.preventDefault();
  });

  mainWindow.on('closed', () => { mainWindow = null; });
  if (IS_SMOKE) attachSmokeTest({ app, ipcMain, win: mainWindow });
}

function installMenu() {
  const template = buildMenuTemplate({
    platform: process.platform,
    send: (commandId) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('menu:command', commandId);
    },
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

registerIpcHandlers({
  ipcMain, dialog, getWindow: () => mainWindow, workspace, toolchain,
  appInfo: { examplesDir: EXAMPLES_DIR, platform: process.platform, isSmoke: IS_SMOKE, isDev: IS_DEV, appVersion: app.getVersion(), versions: process.versions },
  onDirtyChanged: (dirty) => {
    hasUnsavedChanges = dirty;
    if (mainWindow && typeof mainWindow.setDocumentEdited === 'function') mainWindow.setDocumentEdited(dirty);
  },
});

app.whenReady().then(() => {
  installMenu();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => {
  toolchain.dispose();
  if (process.platform !== 'darwin' || IS_SMOKE) app.quit();
});
app.on('before-quit', () => toolchain.dispose());
app.on('before-quit', () => toolchain.dispose());
