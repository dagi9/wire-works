const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('node:path');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { autoUpdater } = require('electron-updater');

const UPDATE_CHANNEL = 'wire-works:update-state';
const LIBRARY_FILE = 'library.json';
const AI_SETTINGS_FILE = 'ai-settings.json';
const DEFAULT_AI_SETTINGS = {
  baseUrl: 'https://api.minimax.io/v1',
  model: 'MiniMax-M3.1-Flash',
  reasoningEffort: 'medium',
  confirmActions: true
};
const isDev = !app.isPackaged && !!process.env.ELECTRON_START_URL;
let mainWindow;
let updateState = { status: 'idle' };
let downloadedUpdate = false;

/** The file that holds the maker's own library entries. */
function libraryPath() {
  return path.join(app.getPath('userData'), LIBRARY_FILE);
}

/** Read the library file; a missing or broken file reads as an empty library. */
function readLibrary() {
  const file = libraryPath();
  if (!existsSync(file)) return { version: 1, entries: [] };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) {
      return { version: 1, entries: [] };
    }
    return { version: parsed.version ?? 1, entries: parsed.entries };
  } catch {
    return { version: 1, entries: [] };
  }
}

/** Write the library file. */
function writeLibrary(payload) {
  const entries = payload && Array.isArray(payload.entries) ? payload.entries : [];
  const file = libraryPath();
  writeFileSync(file, JSON.stringify({ version: 1, entries }, null, 2), 'utf8');
  return { version: 1, entries };
}

/**
 * E29: the file that holds the settings of the bench assistant.
 *
 * The API key of the maker lives here, in the user-data folder — never in the
 * document (a project file is shared) and never in the renderer.
 */
function aiSettingsPath() {
  return path.join(app.getPath('userData'), AI_SETTINGS_FILE);
}

/** Read the settings of the assistant; a missing or broken file reads as the defaults. */
function readAiSettings() {
  const file = aiSettingsPath();
  let stored = {};
  if (existsSync(file)) {
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      if (parsed && typeof parsed === 'object') stored = parsed;
    } catch {
      stored = {};
    }
  }
  const apiKey = typeof stored.apiKey === 'string' ? stored.apiKey.trim() : '';
  return {
    baseUrl: typeof stored.baseUrl === 'string' && stored.baseUrl.trim() ? stored.baseUrl.trim() : DEFAULT_AI_SETTINGS.baseUrl,
    model: typeof stored.model === 'string' && stored.model.trim() ? stored.model.trim() : DEFAULT_AI_SETTINGS.model,
    reasoningEffort: typeof stored.reasoningEffort === 'string' && stored.reasoningEffort.trim()
      ? stored.reasoningEffort.trim()
      : DEFAULT_AI_SETTINGS.reasoningEffort,
    confirmActions: typeof stored.confirmActions === 'boolean' ? stored.confirmActions : DEFAULT_AI_SETTINGS.confirmActions,
    apiKey,
    hasKey: apiKey.length > 0
  };
}

/** The settings without the key — this is what the renderer may see. */
function publicAiSettings(settings) {
  return {
    baseUrl: settings.baseUrl,
    model: settings.model,
    reasoningEffort: settings.reasoningEffort,
    confirmActions: settings.confirmActions,
    hasKey: settings.hasKey
  };
}

/** Write the settings of the assistant; the key stays in this process. */
function writeAiSettings(payload) {
  const current = readAiSettings();
  const next = {
    ...current,
    baseUrl: typeof payload?.baseUrl === 'string' && payload.baseUrl.trim() ? payload.baseUrl.trim() : current.baseUrl,
    model: typeof payload?.model === 'string' && payload.model.trim() ? payload.model.trim() : current.model,
    reasoningEffort: typeof payload?.reasoningEffort === 'string' && payload.reasoningEffort.trim()
      ? payload.reasoningEffort.trim()
      : current.reasoningEffort,
    confirmActions: typeof payload?.confirmActions === 'boolean' ? payload.confirmActions : current.confirmActions
  };
  if (typeof payload?.apiKey === 'string') next.apiKey = payload.apiKey.trim();
  const file = aiSettingsPath();
  writeFileSync(
    file,
    JSON.stringify(
      {
        version: 1,
        baseUrl: next.baseUrl,
        model: next.model,
        reasoningEffort: next.reasoningEffort,
        confirmActions: next.confirmActions,
        apiKey: next.apiKey
      },
      null,
      2
    ),
    'utf8'
  );
  return publicAiSettings(next);
}

function publishUpdateState(next) {
  updateState = { ...updateState, ...next };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(UPDATE_CHANNEL, updateState);
  }
}

function configureAutoUpdater() {
  if (!app.isPackaged) return;

  autoUpdater.logger = console;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.channel = 'latest';

  autoUpdater.on('checking-for-update', () => publishUpdateState({ status: 'checking', message: 'Checking for updates…' }));
  autoUpdater.on('update-available', (info) => {
    downloadedUpdate = false;
    publishUpdateState({
      status: 'available',
      version: info && info.version,
      message: `Update ${info?.version ?? ''} available; downloading…`
    });
  });
  autoUpdater.on('update-not-available', (info) => {
    downloadedUpdate = false;
    publishUpdateState({ status: 'up-to-date', version: info?.version, message: 'Wire Works CAD is up to date' });
  });
  autoUpdater.on('download-progress', (progress) => {
    publishUpdateState({
      status: 'downloading',
      percent: Math.round(progress.percent || 0),
      message: `Downloading update… ${Math.round(progress.percent || 0)}%`
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    downloadedUpdate = true;
    publishUpdateState({
      status: 'downloaded',
      version: info?.version,
      message: `Update ${info?.version ?? ''} ready to install`
    });
  });
  autoUpdater.on('error', (error) => {
    const message = error instanceof Error ? error.message : String(error);
    publishUpdateState({ status: 'error', message });
  });

  const check = () => {
    autoUpdater.checkForUpdates().catch((error) => {
      publishUpdateState({
        status: 'error',
        message: error instanceof Error ? error.message : String(error)
      });
    });
  };
  const timer = setTimeout(check, 2_500);
  timer.unref?.();
}

function createWindow() {
  const indexFile = path.join(__dirname, '..', 'dist', 'index.html');
  const icon = path.join(__dirname, '..', 'build', 'icon.ico');

  mainWindow = new BrowserWindow({
    width: 1540,
    height: 960,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    title: 'Wire Works CAD',
    backgroundColor: '#101216',
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const dev = isDev && url.startsWith(process.env.ELECTRON_START_URL || 'http://127.1:5173');
    if (!dev) event.preventDefault();
  });

  if (isDev) {
    mainWindow.loadURL(process.env.ELECTRON_START_URL || 'http://127.1:5173');
  } else if (existsSync(indexFile)) {
    mainWindow.loadFile(indexFile);
  } else {
    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent('<h1>Wire Works CAD build missing</h1><p>Run npm run dist:local instead of launching the app from source.</p>')}`);
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  ipcMain.handle('app:info', () => ({
    name: app.getName(),
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    updateState
  }));

  ipcMain.handle('updates:check', async () => {
    if (!app.isPackaged) return { ok: false, message: 'Updates are only available in the installed desktop build.' };
    try {
      await autoUpdater.checkForUpdates();
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      publishUpdateState({ status: 'error', message });
      return { ok: false, message };
    }
  });

  ipcMain.handle('updates:install', () => {
    if (!app.isPackaged) return { ok: false, message: 'Restart the installed desktop build to apply updates.' };
    if (!downloadedUpdate) return { ok: false, message: 'No downloaded update is waiting to install.' };
    autoUpdater.quitAndInstall(false, true);
    return { ok: true };
  });

  // E26: the maker's own library — the parts and the techniques they saved.
  ipcMain.handle('wireworks:library-load', () => readLibrary());
  ipcMain.handle('wireworks:library-save', (_event, payload) => writeLibrary(payload));

  // E29: the settings of the bench assistant. The key stays in this process.
  ipcMain.handle('wireworks:ai-settings-load', () => publicAiSettings(readAiSettings()));
  ipcMain.handle('wireworks:ai-settings-save', (_event, payload) => writeAiSettings(payload));

  // E29: the call to MiniMax — proxied so that the key never reaches the renderer.
  ipcMain.handle('wireworks:ai-chat', async (_event, payload) => {
    const settings = readAiSettings();
    if (!settings.hasKey) {
      return { ok: false, message: 'No MiniMax API key saved in the assistant settings.' };
    }
    const baseUrl =
      typeof payload?.baseUrl === 'string' && payload.baseUrl.trim() ? payload.baseUrl.trim() : settings.baseUrl;
    const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const body = {
      model: typeof payload?.model === 'string' && payload.model.trim() ? payload.model.trim() : settings.model,
      messages: Array.isArray(payload?.messages) ? payload.messages : [],
      tools: Array.isArray(payload?.tools) ? payload.tools : [],
      tool_choice: 'auto',
      reasoning_effort:
        typeof payload?.reasoningEffort === 'string' && payload.reasoningEffort.trim()
          ? payload.reasoningEffort.trim()
          : settings.reasoningEffort,
      temperature: 1,
      top_p: 0.95,
      stream: false
    };
    try {
      const response = await globalThis.fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.apiKey}`
        },
        body: JSON.stringify(body)
      });
      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = { error: text.slice(0, 400) };
      }
      if (!response.ok) {
        const message = data?.error?.message ?? `The endpoint answered ${response.status}.`;
        return { ok: false, message };
      }
      return { ok: true, data };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, message: `The network call failed: ${message}` };
    }
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('com.dagi9.wireworks');
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      callback(permission === 'clipboard-read' || permission === 'clipboard-sanitized-write');
    });
    createWindow();
    configureAutoUpdater();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}
