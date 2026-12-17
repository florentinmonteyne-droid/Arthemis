const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { Orchestrator } = require('./orchestrator');
const { Vault } = require('./memory/vault');

let win = null;
let orchestrator = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: 'AI Orchestrator',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

ipcMain.handle('pick-project-dir', async () => {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openDirectory', 'createDirectory'],
    title: 'Choisis le dossier du projet',
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('memory:load', (_event, projectDir) => {
  try {
    const vault = new Vault(projectDir);
    return { ok: true, ...vault.export() };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('orchestrator:start', (_event, params) => {
  if (orchestrator) return { ok: false, error: 'Une exécution est déjà en cours.' };

  const emit = (payload) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send('orchestrator:event', payload);
    }
  };

  orchestrator = new Orchestrator(emit);
  orchestrator
    .start(params)
    .finally(() => {
      orchestrator = null;
    });
  return { ok: true };
});

ipcMain.handle('orchestrator:cancel', () => {
  if (orchestrator) orchestrator.cancel();
  return { ok: true };
});

ipcMain.handle('orchestrator:approve', (_event, approved) => {
  if (orchestrator) {
    if (approved) orchestrator.approve();
    else orchestrator.cancel();
  }
  return { ok: true };
});
