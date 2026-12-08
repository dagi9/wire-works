const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('node:path');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { autoUpdater } = require('electron-updater');

const UPDATE_CHANNEL = 'wire-works:update-state';
const STARTUP_PROGRESS_CHANNEL = 'wireworks:startup-progress';
const STARTUP_READY_CHANNEL = 'wireworks:startup-ready';
const STARTUP_MINIMUM_MS = 1_000;
const STARTUP_FAIL_SAFE_MS = 13_000;
const LIBRARY_FILE = 'library.json';
const AI_SETTINGS_FILE = 'ai-settings.json';
const DEFAULT_AI_SETTINGS = {
  baseUrl: 'https://integrate.api.nvidia.com/v1',
  model: 'minimaxai/minimax-m3.1-flash',
  reasoningEffort: 'medium',
  confirmActions: true
};
// The endpoint of the old provider. A settings file that still points at it
// is migrated to NVIDIA (the key changes with it: a MiniMax key is not an
// NVIDIA key).
const LEGACY_MINIMAX_HOST = 'api.minimax.io';
const NVIDIA_HOST = 'integrate.api.nvidia.com';
// The model names of the old provider. A setup that points at NVIDIA but
// still carries one of them is half-moved: its key is a MiniMax key.
const LEGACY_MINIMAX_MODELS = ['MiniMax-M3.1-Flash', 'MiniMax-M3', 'MiniMax-M4'];
const isDev = !app.isPackaged && !!process.env.ELECTRON_START_URL;
// Development/test hook: an isolated profile lets a second koko build run
// beside an installed Wire Works build without touching the maker's data.
if (process.env.KOKO_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.KOKO_USER_DATA));
}
let mainWindow;
let splashWindow;
let updateState = { status: 'idle' };
let downloadedUpdate = false;
let splashStatus = 'Opening your workbench…';
// The splash document is ready once it has finished loading. Electron reports
// `isLoading() === true` even during `did-finish-load`, so the readiness of
// the splash is tracked here instead.
let splashReady = false;
let launchState = createLaunchState();

function createLaunchState() {
  return {
    startedAt: Date.now(),
    rendererReady: false,
    paintReady: false,
    revealed: false,
    loadFailed: false,
    minimumTimer: undefined,
    failSafeTimer: undefined
  };
}

function clearLaunchTimers() {
  if (launchState.minimumTimer) clearTimeout(launchState.minimumTimer);
  if (launchState.failSafeTimer) clearTimeout(launchState.failSafeTimer);
  launchState.minimumTimer = undefined;
  launchState.failSafeTimer = undefined;
}

/** The file that holds the maker's own library entries. */
function libraryPath() {
  return path.join(app.getPath('userData'), LIBRARY_FILE);
}

/**
 * Read a JSON file of the user-data folder.
 *
 * A file written by a Windows editor (Notepad writes a byte-order mark) is
 * read as well: the mark is stripped before the JSON is parsed. Without it a
 * hand-edited settings file would be read as empty — and the maker's key
 * would be gone.
 */
function readJsonFile(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Read the library file; a missing or broken file reads as an empty library. */
function readLibrary() {
  const file = libraryPath();
  if (!existsSync(file)) return { version: 1, entries: [] };
  const parsed = readJsonFile(file);
  if (!parsed || !Array.isArray(parsed.entries)) {
    return { version: 1, entries: [] };
  }
  return { version: parsed.version ?? 1, entries: parsed.entries };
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

/** Does this endpoint point at the old MiniMax cloud? */
function isLegacyMiniMaxBaseUrl(baseUrl) {
  try {
    return new URL(baseUrl).hostname.toLowerCase() === LEGACY_MINIMAX_HOST;
  } catch {
    return false;
  }
}

/** Does this endpoint point at NVIDIA? */
function isNvidiaBaseUrl(baseUrl) {
  try {
    return new URL(baseUrl).hostname.toLowerCase() === NVIDIA_HOST;
  } catch {
    return false;
  }
}

/**
 * Clean a key that was pasted.
 *
 * A key that comes from a file, a mail or a terminal often carries a space
 * or a newline at the end — and NVIDIA answers such a key with the same
 * "Authorization failed" as a wrong one. A pasted `Bearer ` in front is
 * removed too.
 */
function cleanApiKey(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^Bearer\s+/i, '').trim();
}

/** The raw reason in the answer of the endpoint, if there is one. */
function aiErrorDetail(payload) {
  if (!payload || typeof payload !== 'object') return undefined;
  const body = payload;
  const error = body.error;
  if (typeof error === 'string' && error.trim()) return error.trim();
  if (error && typeof error === 'object') {
    const message = error.message;
    if (typeof message === 'string' && message.trim()) return message.trim();
  }
  for (const field of ['message', 'detail', 'title']) {
    const value = body[field];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

/**
 * The reason of a failed call, read out of the answer of the endpoint.
 *
 * The endpoint answers with several shapes: `error.message`, a plain `error`
 * string, `message`, `detail` or `title`. When there is nothing to read, the
 * status speaks: 401/403 mean the key, 429 means the rate limit.
 */
function aiErrorMessage(payload, status) {
  const detail = aiErrorDetail(payload);
  if (status === 401 || status === 403) {
    const reason = detail ? `: ${detail}` : '';
    return `The endpoint refused the key (${status})${reason}. Check the NVIDIA API key.`;
  }
  if (status === 429) {
    const reason = detail ? `: ${detail}` : '';
    return `The endpoint is rate-limiting the calls (429)${reason}. Wait a moment and try again.`;
  }
  return detail ?? `The endpoint answered ${status}.`;
}

/** Write the settings file; the key stays in this process and on this disk. */
function writeAiSettingsFile(settings) {
  const file = aiSettingsPath();
  writeFileSync(
    file,
    JSON.stringify(
      {
        version: 1,
        baseUrl: settings.baseUrl,
        model: settings.model,
        reasoningEffort: settings.reasoningEffort,
        confirmActions: settings.confirmActions,
        apiKey: settings.apiKey ?? ''
      },
      null,
      2
    ),
    'utf8'
  );
}

/**
 * Read the settings of the assistant; a missing or broken file reads as the
 * defaults.
 *
 * A file that still belongs to the old provider is migrated to NVIDIA and
 * written back: the endpoint and the model change, and the old key is dropped
 * — a MiniMax key is not an NVIDIA key, so it is never sent there.
 */
function readAiSettings() {
  const file = aiSettingsPath();
  let stored = {};
  if (existsSync(file)) {
    const parsed = readJsonFile(file);
    if (parsed) stored = parsed;
  }
  const apiKey = typeof stored.apiKey === 'string' ? cleanApiKey(stored.apiKey) : '';
  const baseUrl = typeof stored.baseUrl === 'string' && stored.baseUrl.trim()
    ? stored.baseUrl.trim()
    : DEFAULT_AI_SETTINGS.baseUrl;
  const settings = {
    baseUrl,
    model: typeof stored.model === 'string' && stored.model.trim() ? stored.model.trim() : DEFAULT_AI_SETTINGS.model,
    reasoningEffort: typeof stored.reasoningEffort === 'string' && stored.reasoningEffort.trim()
      ? stored.reasoningEffort.trim()
      : DEFAULT_AI_SETTINGS.reasoningEffort,
    confirmActions: typeof stored.confirmActions === 'boolean' ? stored.confirmActions : DEFAULT_AI_SETTINGS.confirmActions,
    apiKey,
    hasKey: apiKey.length > 0
  };
  const legacy =
    isLegacyMiniMaxBaseUrl(baseUrl) || (isNvidiaBaseUrl(baseUrl) && LEGACY_MINIMAX_MODELS.includes(settings.model));
  if (legacy) {
    const migrated = {
      ...settings,
      baseUrl: isLegacyMiniMaxBaseUrl(baseUrl) ? DEFAULT_AI_SETTINGS.baseUrl : settings.baseUrl,
      model: DEFAULT_AI_SETTINGS.model,
      apiKey: '',
      hasKey: false
    };
    try {
      writeAiSettingsFile(migrated);
    } catch {
      /* the migration must never break the app */
    }
    return migrated;
  }
  return settings;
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
  const askedBaseUrl = typeof payload?.baseUrl === 'string' && payload.baseUrl.trim()
    ? payload.baseUrl.trim()
    : current.baseUrl;
  const next = {
    ...current,
    // The old endpoint is never written back: the provider is NVIDIA now.
    baseUrl: isLegacyMiniMaxBaseUrl(askedBaseUrl) ? DEFAULT_AI_SETTINGS.baseUrl : askedBaseUrl,
    model: typeof payload?.model === 'string' && payload.model.trim() ? payload.model.trim() : current.model,
    reasoningEffort: typeof payload?.reasoningEffort === 'string' && payload.reasoningEffort.trim()
      ? payload.reasoningEffort.trim()
      : current.reasoningEffort,
    confirmActions: typeof payload?.confirmActions === 'boolean' ? payload.confirmActions : current.confirmActions
  };
  if (typeof payload?.apiKey === 'string') next.apiKey = cleanApiKey(payload.apiKey);
  // The key may just have arrived (or just have been cleared): the flag that
  // the panel shows follows the key that is really on the disk.
  next.hasKey = typeof next.apiKey === 'string' && next.apiKey.trim().length > 0;
  writeAiSettingsFile(next);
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
    publishUpdateState({ status: 'up-to-date', version: info?.version, message: 'koko wire works is up to date' });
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
    // Updates run beside startup; a slow or rejected check never holds the launch.
    void Promise.resolve()
      .then(() => autoUpdater.checkForUpdates())
      .catch((error) => {
        publishUpdateState({
          status: 'error',
          message: error instanceof Error ? error.message : String(error)
        });
      });
  };
  const timer = setTimeout(check, 2_500);
  timer.unref?.();
}

/** Push the current status line into the splash document. */
function paintSplashStatus() {
  const splash = splashWindow;
  if (!splashReady || !splash || splash.isDestroyed() || splash.webContents.isDestroyed()) return;
  const text = JSON.stringify(splashStatus);
  void splash.webContents
    .executeJavaScript(`(() => { const status = document.getElementById('startup-status'); if (status) status.textContent = ${text}; })()`)
    .catch(() => {
      // A closing splash must never create an unhandled rejection.
    });
}

function updateSplashStatus(message) {
  splashStatus = String(message).slice(0, 240);
  paintSplashStatus();
}

function createSplashWindow() {
  const splash = new BrowserWindow({
    width: 480,
    height: 520,
    show: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    title: 'koko wire works',
    backgroundColor: '#080a0b',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  splashWindow = splash;
  splash.center();

  splash.on('closed', () => {
    if (splashWindow === splash) splashWindow = undefined;
    splashReady = false;
  });
  splash.webContents.on('did-finish-load', () => {
    // The document exists now: the status line can be written into it.
    if (splashWindow === splash && !splash.isDestroyed()) {
      splashReady = true;
      paintSplashStatus();
    }
  });
  splash.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
    if (errorCode === -3 || !isMainFrame) return;
    console.error(`[koko startup] Splash load failed: ${errorDescription} (${errorCode})`);
    if (!splash.isDestroyed()) splash.close();
  });

  const onLoadError = (error) => {
    console.error('[koko startup] Splash load failed', error);
    if (!splash.isDestroyed()) splash.close();
  };
  if (isDev) {
    const startUrl = process.env.ELECTRON_START_URL || 'http://127.0.0.1:5173';
    void splash.loadURL(`${startUrl.replace(/\/+$/, '')}/splash.html`).catch(onLoadError);
  } else {
    void splash.loadFile(path.join(__dirname, '..', 'dist', 'splash.html')).catch(onLoadError);
  }
}

function showMainWindow(window) {
  if (mainWindow !== window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function revealMainWindow(window) {
  if (mainWindow !== window || window.isDestroyed() || launchState.revealed) return;
  launchState.revealed = true;
  clearLaunchTimers();

  // Wait for the splash's closed event so the two windows never flash together.
  const splash = splashWindow;
  if (splash && !splash.isDestroyed()) {
    splash.once('closed', () => showMainWindow(window));
    splash.close();
  } else {
    showMainWindow(window);
  }
}

function revealMainWindowWhenReady(window) {
  if (
    mainWindow !== window ||
    window.isDestroyed() ||
    launchState.revealed ||
    !launchState.rendererReady ||
    !launchState.paintReady
  ) {
    return;
  }

  const remaining = Math.max(0, STARTUP_MINIMUM_MS - (Date.now() - launchState.startedAt));
  if (remaining > 0) {
    if (launchState.minimumTimer) return;
    launchState.minimumTimer = setTimeout(() => {
      launchState.minimumTimer = undefined;
      revealMainWindowWhenReady(window);
    }, remaining);
    launchState.minimumTimer.unref?.();
    return;
  }
  revealMainWindow(window);
}

function mainLoadFailurePage() {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>koko wire works</title></head><body style="margin:0;background:#080a0b;color:#f3f5f4;font:16px system-ui;display:grid;place-items:center;min-height:100vh"><main style="max-width:560px;padding:48px"><h1>koko wire works</h1><p style="color:#a6afac;line-height:1.6">The workbench could not be loaded. Check that the development server or production build is available, then restart the app.</p></main></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function handleMainLoadFailure(window, error) {
  if (mainWindow !== window || window.isDestroyed() || launchState.loadFailed) return;
  launchState.loadFailed = true;
  console.error('[koko startup] Main window load failed', error);
  updateSplashStatus('Opening recovery information…');

  // Do not leave a hidden or blank window waiting forever for a failed renderer.
  launchState.rendererReady = true;
  launchState.paintReady = true;
  void window.loadURL(mainLoadFailurePage()).catch((loadError) => {
    console.error('[koko startup] Recovery page load failed', loadError);
  });
  revealMainWindowWhenReady(window);
}

function createWindow() {
  const indexFile = path.join(__dirname, '..', 'dist', 'index.html');
  const icon = path.join(__dirname, '..', 'build', 'icon.ico');
  const window = new BrowserWindow({
    width: 1540,
    height: 960,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    title: 'koko wire works',
    backgroundColor: '#080a0b',
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  mainWindow = window;

  window.once('ready-to-show', () => {
    if (mainWindow !== window) return;
    launchState.paintReady = true;
    revealMainWindowWhenReady(window);
  });
  window.on('closed', () => {
    if (mainWindow !== window) return;
    mainWindow = undefined;
    clearLaunchTimers();
    const splash = splashWindow;
    splashWindow = undefined;
    if (splash && !splash.isDestroyed()) splash.close();
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    const dev = isDev && url.startsWith(process.env.ELECTRON_START_URL || 'http://127.0.0.1:5173');
    if (!dev) event.preventDefault();
  });
  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
    if (errorCode === -3 || !isMainFrame) return;
    handleMainLoadFailure(window, `${errorDescription} (${errorCode})`);
  });
  window.webContents.on('render-process-gone', (_event, details) => {
    handleMainLoadFailure(window, `Renderer exited: ${details.reason}`);
  });

  if (isDev) {
    void window
      .loadURL(process.env.ELECTRON_START_URL || 'http://127.0.0.1:5173')
      .catch((error) => handleMainLoadFailure(window, error));
  } else if (existsSync(indexFile)) {
    void window.loadFile(indexFile).catch((error) => handleMainLoadFailure(window, error));
  } else {
    handleMainLoadFailure(window, new Error('The production build is missing.'));
  }

  launchState.failSafeTimer = setTimeout(() => {
    if (mainWindow !== window || window.isDestroyed() || launchState.revealed) return;
    console.error('[koko startup] Renderer readiness timed out; opening the available workbench.');
    updateSplashStatus('Opening the available workbench…');
    revealMainWindow(window);
  }, STARTUP_FAIL_SAFE_MS);
  launchState.failSafeTimer.unref?.();
}

function launchWindows() {
  clearLaunchTimers();
  launchState = createLaunchState();
  splashStatus = 'Opening your workbench…';
  createSplashWindow();
  // Both loads start together; neither load is awaited by the main process.
  createWindow();
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      // A second launch must not bypass the splash's readiness/minimum delay.
      if (mainWindow.isVisible()) showMainWindow(mainWindow);
      else revealMainWindowWhenReady(mainWindow);
    } else if (app.isReady() && BrowserWindow.getAllWindows().length === 0) {
      launchWindows();
    }
  });

  ipcMain.on(STARTUP_PROGRESS_CHANNEL, (event, progress) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    if (progress && typeof progress.message === 'string') updateSplashStatus(progress.message);
  });

  ipcMain.on(STARTUP_READY_CHANNEL, (event) => {
    const window = mainWindow;
    if (!window || window.isDestroyed() || event.sender !== window.webContents || launchState.revealed) return;
    launchState.rendererReady = true;
    updateSplashStatus('Your workbench is ready');
    revealMainWindowWhenReady(window);
  });

  ipcMain.handle('app:info', () => ({
    name: 'koko wire works',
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

  // E29: the catalogue of the provider — the models NVIDIA serves. It tells
  // the maker whether the model of the settings still exists.
  ipcMain.handle('wireworks:ai-models', async (_event, payload) => {
    const settings = readAiSettings();
    const baseUrl =
      typeof payload?.baseUrl === 'string' && payload.baseUrl.trim() ? payload.baseUrl.trim() : settings.baseUrl;
    const url = `${baseUrl.replace(/\/+$/, '')}/models`;
    try {
      const response = await globalThis.fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${settings.apiKey}`
        }
      });
      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = { error: text.slice(0, 400) };
      }
      if (!response.ok) {
        return { ok: false, message: aiErrorMessage(data, response.status) };
      }
      return { ok: true, data };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, message: `The network call failed: ${message}. Check the connection and try again.` };
    }
  });

  // E29: the call to the model (NVIDIA) — proxied so that the key never
  // reaches the renderer.
  ipcMain.handle('wireworks:ai-chat', async (_event, payload) => {
    const settings = readAiSettings();
    if (!settings.hasKey) {
      return { ok: false, message: 'No NVIDIA API key saved in the assistant settings.' };
    }
    // The endpoint comes from the settings on disk, never from the renderer:
    // the key must not travel to another host than the one the maker chose.
    const baseUrl = settings.baseUrl;
    const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
    // The body is built by the renderer in the shape of the model; the main
    // process only checks that it is a body and adds the key.
    const body = payload?.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { ok: false, message: 'The call to the model had no body.' };
    }
    if (typeof body.model !== 'string' || !body.model.trim()) {
      return { ok: false, message: 'The call to the model had no model.' };
    }
    if (!Array.isArray(body.messages)) {
      return { ok: false, message: 'The call to the model had no messages.' };
    }
    try {
      const response = await globalThis.fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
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
        // The raw answer travels back too: the renderer reads it to see
        // whether the endpoint refused a field of the body (and tries again
        // with the plain one).
        return { ok: false, message: aiErrorMessage(data, response.status), data };
      }
      return { ok: true, data };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        message: `The network call failed: ${message}. The answer from NVIDIA never arrived - check the connection and try again.`
      };
    }
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('com.dagi9.wireworks');
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      callback(permission === 'clipboard-read' || permission === 'clipboard-sanitized-write');
    });
    launchWindows();
    // configureAutoUpdater schedules its own non-blocking check.
    configureAutoUpdater();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      launchWindows();
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isVisible()) showMainWindow(mainWindow);
      else revealMainWindowWhenReady(mainWindow);
    }
  });
}
