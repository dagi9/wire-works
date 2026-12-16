'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.join(ROOT, '.kilo', 'evidence');
const RUN_ID = new Date().toISOString().replace(/[:.]/g, '-');
const SUMMARY_PATH = path.join(EVIDENCE_DIR, `builder-2-electron-journey-${RUN_ID}.json`);
const PROFILE_DIR = path.join(os.tmpdir(), `wireworks-electron-journey-${process.pid}-${Date.now()}`);
const CDP_PORT = Number(process.env.KOKO_CDP_PORT || 9333);
const AUTOSAVE_KEY = 'wireworks.autosave.v1';
const PROJECT_NAME = 'Electron Journey Pendant';
const RAW_COMMAND_MARKERS = [
  'product.generate',
  'curve.setSegments',
  'feature.setReleaseLabel',
  'physicalTest.specimen.add',
  'physicalTest.result.record'
];

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
fs.mkdirSync(PROFILE_DIR, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

// A small CDP client built only from Node's global WebSocket and fetch APIs.
class CdpClient {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
    this.events = new Map();
  }

  async connect() {
    this.socket = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      const onOpen = () => {
        this.socket.removeEventListener('error', onError);
        resolve();
      };
      const onError = () => {
        this.socket.removeEventListener('open', onOpen);
        reject(new Error(`Could not connect to CDP: ${this.url}`));
      };
      this.socket.addEventListener('open', onOpen, { once: true });
      this.socket.addEventListener('error', onError, { once: true });
    });
    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(`${pending.method}: ${message.error.message}`));
        else pending.resolve(message.result);
        return;
      }
      const listeners = this.events.get(message.method) || [];
      for (const listener of listeners) listener(message.params);
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, listener) {
    const listeners = this.events.get(method) || [];
    listeners.push(listener);
    this.events.set(method, listeners);
  }

  close() {
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) this.socket.close();
  }
}

// The renderer helper is installed after every reload so the driver can find
// controls by their accessible names instead of relying on CSS implementation
// details.
const DOM_HELPERS = String.raw`(() => {
  if (window.__kokoSmoke) return true;
  const norm = (value) => String(value || '').replace(/\s+/g, ' ').trim();
  const visible = (element) => {
    if (!element) return false;
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
  };
  const all = (selector, scope = document) => [...scope.querySelectorAll(selector)].filter(visible);
  const byText = (text, scope = document) => {
    const wanted = norm(text).toLowerCase();
    const buttons = all('button', scope);
    return buttons.find((button) => norm(button.textContent).toLowerCase() === wanted)
      || buttons.find((button) => norm(button.getAttribute('aria-label')).toLowerCase() === wanted)
      || buttons.find((button) => norm(button.textContent).toLowerCase().startsWith(wanted))
      || buttons.find((button) => norm(button.getAttribute('aria-label')).toLowerCase().startsWith(wanted))
      || null;
  };
  const dialog = (label) => all('[role="dialog"]').find((item) => norm(item.getAttribute('aria-label')).toLowerCase() === norm(label).toLowerCase()) || null;
  const field = (label, scope = document) => {
    const wanted = norm(label).toLowerCase();
    const fields = all('[aria-label]', scope);
    return fields.find((item) => norm(item.getAttribute('aria-label')).toLowerCase() === wanted) || null;
  };
  const setValue = (label, value, scope = document) => {
    const element = field(label, scope);
    if (!element) throw new Error('Field not found: ' + label);
    element.focus();
    const prototype = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : element instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value').set;
    setter.call(element, String(value));
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return element.value;
  };
  window.__kokoSmoke = {
    byText,
    visible,
    all,
    dialog,
    field,
    setValue,
    clickText(text, scope = document) {
      const button = byText(text, scope);
      if (!button) throw new Error('Button not found: ' + text);
      button.click();
      return norm(button.textContent || button.getAttribute('aria-label'));
    },
    clickSelector(selector) {
      const element = all(selector)[0];
      if (!element) throw new Error('Visible element not found: ' + selector);
      element.click();
      return element.textContent || element.getAttribute('aria-label') || '';
    },
    clickAria(ariaLabel) {
      const element = all('[aria-label]').find((item) => norm(item.getAttribute('aria-label')).toLowerCase() === norm(ariaLabel).toLowerCase());
      if (!element) throw new Error('Aria element not found: ' + ariaLabel);
      element.click();
      return element.getAttribute('aria-label');
    },
    openMenu(menu, action) {
      this.clickAria(menu + ' menu');
      const popover = all('[role="menu"]').find((item) => norm(item.getAttribute('aria-label')).toLowerCase() === norm(menu).toLowerCase() + ' menu');
      if (!popover) throw new Error('Menu not found: ' + menu);
      this.clickText(action, popover);
    },
    setDialogValue(dialogLabel, fieldLabel, value) {
      const target = dialog(dialogLabel);
      if (!target) throw new Error('Dialog not found: ' + dialogLabel);
      return setValue(fieldLabel, value, target);
    },
    setGlobalValue(label, value) {
      return setValue(label, value, document);
    },
    clickDialog(label, buttonLabel) {
      const target = dialog(label);
      if (!target) throw new Error('Dialog not found: ' + label);
      return this.clickText(buttonLabel, target);
    },
    closeDialog(label) {
      const target = dialog(label);
      if (!target) throw new Error('Dialog not found: ' + label);
      const close = all('button', target).find((button) => norm(button.getAttribute('aria-label')).toLowerCase() === norm('Close ' + label).toLowerCase());
      if (!close) throw new Error('Close button not found: ' + label);
      close.click();
    },
    blurField(label) {
      const element = field(label);
      if (!element) throw new Error('Field not found: ' + label);
      element.blur();
      return element.value;
    },
    value(label) {
      const element = field(label);
      return element ? element.value : null;
    },
    fieldLegibility(label) {
      const element = field(label);
      if (!element) return { legible: false, reason: 'field-not-found', label };
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const value = element.value;
      const colorMatch = style.color.match(/rgba?\(([^)]+)\)/);
      const colorParts = colorMatch ? colorMatch[1].split(',').map((part) => Number.parseFloat(part.trim())) : [];
      const colorAlpha = colorParts.length === 4 ? colorParts[3] : colorParts.length === 3 ? 1 : 0;
      const opacity = Number.parseFloat(style.opacity);
      const horizontalPadding = Number.parseFloat(style.paddingLeft || '0') + Number.parseFloat(style.paddingRight || '0');
      const horizontalBorder = Number.parseFloat(style.borderLeftWidth || '0') + Number.parseFloat(style.borderRightWidth || '0');
      const usableWidth = Math.max(0, element.clientWidth - horizontalPadding - horizontalBorder);
      const context = document.createElement('canvas').getContext('2d');
      if (context) context.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      const measuredTextWidth = context && value ? context.measureText(value).width : 0;
      const averageCharacterWidth = value ? measuredTextWidth / value.length : 0;
      const maximumReadableCharacters = averageCharacterWidth > 0 ? Math.floor(usableWidth / averageCharacterWidth) : 0;
      const scrollClipped = element.scrollWidth > element.clientWidth + 1;
      const valueClipped = value.length > maximumReadableCharacters;
      const nonZeroBox = rect.width > 0 && rect.height > 0 && element.clientWidth > 0 && element.clientHeight > 0;
      const nonTransparent = opacity > 0 && colorAlpha > 0;
      const readable = value.trim().length > 0;
      const legible = nonZeroBox && nonTransparent && readable && !scrollClipped && !valueClipped;
      return {
        legible,
        label,
        value,
        valueLength: value.length,
        rect: { width: rect.width, height: rect.height },
        clientWidth: element.clientWidth,
        clientHeight: element.clientHeight,
        scrollWidth: element.scrollWidth,
        usableWidth,
        measuredTextWidth,
        maximumReadableCharacters,
        color: style.color,
        colorAlpha,
        opacity,
        nonZeroBox,
        nonTransparent,
        readable,
        scrollClipped,
        valueClipped
      };
    },
    text(selector) {
      const element = all(selector)[0];
      return element ? norm(element.textContent) : '';
    },
    alerts() {
      return all('[role="alert"]').map((item) => norm(item.textContent));
    },
    dialogs() {
      return all('[role="dialog"]').map((item) => item.getAttribute('aria-label'));
    },
    documentState() {
      const raw = localStorage.getItem('wireworks.autosave.v1');
      if (!raw) return null;
      return JSON.parse(raw);
    },
    commandCount() {
      const state = this.documentState();
      return state && Array.isArray(state.commands) ? state.commands.length : -1;
    },
    bodyText() {
      return document.body.innerText;
    },
    captureExport() {
      window.__kokoSmokeExports = window.__kokoSmokeExports || [];
      const originalCreate = URL.createObjectURL.bind(URL);
      const originalClick = HTMLAnchorElement.prototype.click;
      URL.createObjectURL = (blob) => {
        window.__kokoSmokeExports.push(blob);
        return originalCreate(blob);
      };
      HTMLAnchorElement.prototype.click = function patchedAnchorClick() {
        window.__kokoSmokeDownload = { filename: this.download, href: this.href };
      };
      window.__kokoSmokeRestoreExport = () => {
        URL.createObjectURL = originalCreate;
        HTMLAnchorElement.prototype.click = originalClick;
      };
      return true;
    },
    exportPayloads() {
      return Promise.all((window.__kokoSmokeExports || []).map(async (blob) => ({
        type: blob.type,
        text: await blob.text()
      })));
    }
  };
  return true;
})()`;

async function main() {
  const startedAt = new Date();
  const steps = [];
  const electronLogs = [];
  let electron;
  let cdp;

  const record = (name, status, details = {}) => {
    const entry = { name, status, at: new Date().toISOString(), ...details };
    steps.push(entry);
    writeJson(SUMMARY_PATH, {
      route: 'A',
      status: steps.some((step) => step.status === 'failed') ? 'failed' : 'running',
      startedAt: startedAt.toISOString(),
      updatedAt: new Date().toISOString(),
      profileDir: PROFILE_DIR,
      cdpPort: CDP_PORT,
      steps,
      electronLogs
    });
  };

  const runStep = async (name, action) => {
    try {
      const details = await action();
      if (cdp) {
        const bodyText = await evaluate(`window.__kokoSmoke.bodyText()`);
        const visibleMarkers = RAW_COMMAND_MARKERS.filter((marker) => bodyText.includes(marker));
        if (visibleMarkers.length > 0) throw new Error(`Raw command syntax was visible: ${visibleMarkers.join(', ')}`);
      }
      record(name, 'passed', { ...(details || {}), visibleRawCommandMarkers: [] });
      return details;
    } catch (error) {
      record(name, 'failed', { error: error instanceof Error ? error.stack || error.message : String(error) });
      throw error;
    }
  };

  const evaluate = async (expression) => {
    const response = await cdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    });
    if (response.exceptionDetails) {
      const detail = response.exceptionDetails.exception?.description || response.exceptionDetails.text || 'Runtime evaluation failed';
      throw new Error(detail);
    }
    return response.result.value;
  };

  const waitFor = async (expression, description, timeoutMs = 20000) => {
    const deadline = Date.now() + timeoutMs;
    let lastError;
    while (Date.now() < deadline) {
      try {
        const value = await evaluate(expression);
        if (value) return value;
      } catch (error) {
        lastError = error;
      }
      await sleep(150);
    }
    throw new Error(`Timed out waiting for ${description}${lastError ? `: ${lastError.message}` : ''}`);
  };

  const screenshot = async (name) => {
    const result = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const filePath = path.join(EVIDENCE_DIR, `builder-2-electron-journey-${RUN_ID}-${name}.png`);
    fs.writeFileSync(filePath, Buffer.from(result.data, 'base64'));
    return path.relative(ROOT, filePath).replace(/\\/g, '/');
  };

  const installHelpers = async () => {
    await evaluate(DOM_HELPERS);
  };

  const clickMenu = async (menu, action) => {
    await evaluate(`window.__kokoSmoke.clickAria(${JSON.stringify(`${menu} menu`)})`);
    await waitFor(`window.__kokoSmoke.all('[role="menu"]').some((item) => (item.getAttribute('aria-label') || '').toLowerCase() === ${JSON.stringify(`${menu} menu`.toLowerCase())})`, `${menu} menu`);
    await evaluate(`(() => { const popover = window.__kokoSmoke.all('[role="menu"]').find((item) => (item.getAttribute('aria-label') || '').toLowerCase() === ${JSON.stringify(`${menu} menu`.toLowerCase())}); window.__kokoSmoke.clickText(${JSON.stringify(action)}, popover); })()`);
  };

  const setDialogValue = async (dialog, label, value) => {
    await evaluate(`window.__kokoSmoke.setDialogValue(${JSON.stringify(dialog)}, ${JSON.stringify(label)}, ${JSON.stringify(value)})`);
  };

  const clickDialog = async (dialog, button) => {
    await evaluate(`window.__kokoSmoke.clickDialog(${JSON.stringify(dialog)}, ${JSON.stringify(button)})`);
  };

  const closeDialog = async (dialog) => {
    await evaluate(`window.__kokoSmoke.closeDialog(${JSON.stringify(dialog)})`);
  };

  const clickText = async (text) => {
    await evaluate(`window.__kokoSmoke.clickText(${JSON.stringify(text)})`);
  };

  const clickSelector = async (selector) => {
    await evaluate(`window.__kokoSmoke.clickSelector(${JSON.stringify(selector)})`);
  };

  const save = async () => {
    await clickText('Save');
    await waitFor(`window.__kokoSmoke.text('.save-status') === 'Saved' && window.__kokoSmoke.text('.autosave-status') === 'Autosave on'`, 'saved footer state');
  };

  try {
    await runStep('Launch Electron with isolated profile', async () => {
      const electronBinary = require('electron');
      electron = spawn(electronBinary, ['.', `--remote-debugging-port=${CDP_PORT}`, `--remote-allow-origins=*`], {
        cwd: ROOT,
        env: { ...process.env, KOKO_USER_DATA: PROFILE_DIR, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: false
      });
      electron.stdout.on('data', (chunk) => electronLogs.push(String(chunk)));
      electron.stderr.on('data', (chunk) => electronLogs.push(String(chunk)));
      electron.on('exit', (code, signal) => electronLogs.push(`electron exited: code=${code} signal=${signal}`));
      await sleep(500);
      if (electron.exitCode !== null) throw new Error(`Electron exited early with code ${electron.exitCode}`);
      return { executable: electronBinary, profileDir: PROFILE_DIR, remoteDebuggingPort: CDP_PORT };
    });

    let target;
    await runStep('Discover the production renderer target', async () => {
      const deadline = Date.now() + 30000;
      let lastError;
      while (Date.now() < deadline) {
        try {
          const response = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`, { signal: AbortSignal.timeout(2000) });
          if (response.ok) {
            const targets = await response.json();
            target = targets.find((item) => item.type === 'page' && /dist[\\/]index\.html/i.test(item.url || ''));
            if (target) return { url: target.url, title: target.title, webSocketDebuggerUrl: target.webSocketDebuggerUrl };
          }
        } catch (error) {
          lastError = error;
        }
        await sleep(250);
      }
      throw new Error(`No production renderer target appeared${lastError ? `: ${lastError.message}` : ''}`);
    });

    await runStep('Attach over Chrome DevTools Protocol', async () => {
      cdp = new CdpClient(target.webSocketDebuggerUrl);
      await cdp.connect();
      await cdp.send('Page.enable');
      await cdp.send('Runtime.enable');
      await waitFor(`document.readyState === 'complete' && !!document.querySelector('.app-header')`, 'the koko workbench');
      await installHelpers();
      return { targetUrl: target.url };
    });

    await runStep('Create a named project', async () => {
      await clickMenu('File', 'New project…');
      await waitFor(`window.__kokoSmoke.dialogs().includes('New project')`, 'New project dialog');
      await setDialogValue('New project', 'Project name', PROJECT_NAME);
      await clickDialog('New project', 'Create project');
      await waitFor(`window.__kokoSmoke.text('.document-name') === ${JSON.stringify(PROJECT_NAME)}`, 'named project');
      return { projectName: PROJECT_NAME, screenshot: await screenshot('01-new-project') };
    });

    await runStep('Record a material batch', async () => {
      await clickMenu('Bench', 'Material batch…');
      await waitFor(`window.__kokoSmoke.dialogs().includes('Add material batch')`, 'material batch dialog');
      await setDialogValue('Add material batch', 'Supplier', 'Smoke Supplier');
      await setDialogValue('Add material batch', 'Product name', 'Journey Wire');
      await setDialogValue('Add material batch', 'Lot / batch', 'LOT-2026-16');
      await setDialogValue('Add material batch', 'Alloy', 'copper');
      await setDialogValue('Add material batch', 'Temper', 'half-hard');
      await setDialogValue('Add material batch', 'Nominal diameter (mm)', '0.8');
      await setDialogValue('Add material batch', 'Measured diameter (mm)', '0.8');
      await clickDialog('Add material batch', 'Add material batch');
      await waitFor(`!window.__kokoSmoke.dialogs().includes('Add material batch')`, 'material batch completion');
      await waitFor(`window.__kokoSmoke.bodyText().includes('Journey Wire')`, 'material batch record');
      return { screenshot: await screenshot('02-material-batch') };
    });

    await runStep('Record a calibration set', async () => {
      await clickMenu('Bench', 'Calibration set…');
      await waitFor(`window.__kokoSmoke.dialogs().includes('Add calibration set')`, 'calibration dialog');
      await setDialogValue('Add calibration set', 'Material family', 'copper');
      await setDialogValue('Add calibration set', 'Minimum diameter (mm)', '0.2');
      await setDialogValue('Add calibration set', 'Maximum diameter (mm)', '2');
      await clickDialog('Add calibration set', 'Add calibration set');
      await waitFor(`!window.__kokoSmoke.dialogs().includes('Add calibration set')`, 'calibration completion');
      return { materialFamily: 'copper', diameterRangeMm: [0.2, 2] };
    });

    await runStep('Record a calibration fixture', async () => {
      await clickMenu('Bench', 'Fixture…');
      await waitFor(`window.__kokoSmoke.dialogs().includes('Add calibration fixture')`, 'fixture dialog');
      await setDialogValue('Add calibration fixture', 'Fixture name', 'Journey mandrel set');
      await setDialogValue('Add calibration fixture', 'Fixture type', 'mandrel');
      await setDialogValue('Add calibration fixture', 'Mandrel diameters (mm, comma separated)', '3,4,5');
      await clickDialog('Add calibration fixture', 'Add fixture');
      await waitFor(`!window.__kokoSmoke.dialogs().includes('Add calibration fixture')`, 'fixture completion');
      return { fixtureName: 'Journey mandrel set', fixtureType: 'mandrel' };
    });

    await runStep('Record a calibration measurement', async () => {
      await clickMenu('Bench', 'Measurement…');
      await waitFor(`window.__kokoSmoke.dialogs().includes('Add calibration measurement')`, 'measurement dialog');
      await setDialogValue('Add calibration measurement', 'Operator', 'Builder 2');
      await setDialogValue('Add calibration measurement', 'Specimen identifier', 'CAL-SPEC-1');
      await setDialogValue('Add calibration measurement', 'Method', 'Mandrel bend and unload check');
      await clickDialog('Add calibration measurement', 'Add measurement');
      await waitFor(`!window.__kokoSmoke.dialogs().includes('Add calibration measurement')`, 'measurement completion');
      return { operator: 'Builder 2', specimenIdentifier: 'CAL-SPEC-1', method: 'Mandrel bend and unload check' };
    });

    await runStep('Create the pendant through the Create menu', async () => {
      await clickMenu('Create', 'Pendant…');
      await waitFor(`window.__kokoSmoke.dialogs().includes('Create pendant')`, 'pendant dialog');
      await setDialogValue('Create pendant', 'Pendant name (optional)', 'Journey Pendant');
      await setDialogValue('Create pendant', 'Width (mm)', '30');
      await setDialogValue('Create pendant', 'Height (mm)', '40');
      await setDialogValue('Create pendant', 'Bail diameter (mm)', '6');
      await setDialogValue('Create pendant', 'Corner radius (mm)', '5');
      await setDialogValue('Create pendant', 'Wire diameter (mm)', '0.8');
      const materialValue = await evaluate(`(() => { const dialog = window.__kokoSmoke.dialog('Create pendant'); const select = window.__kokoSmoke.field('Material batch', dialog); return select ? select.value : ''; })()`);
      if (!materialValue) throw new Error('The pendant material batch select was empty');
      await clickDialog('Create pendant', 'Create pendant');
      await waitFor(`!window.__kokoSmoke.dialogs().includes('Create pendant')`, 'pendant creation');
      await clickText('Design');
      await waitFor(`window.__kokoSmoke.all('.tree-button.entity').length > 0`, 'pendant curves in the design tree');
      await waitFor(`window.__kokoSmoke.bodyText().includes('Journey Pendant')`, 'pendant name in the design tree');
      const treeText = await evaluate(`window.__kokoSmoke.bodyText()`);
      if (!treeText.includes('Journey Pendant')) throw new Error('The design tree did not show the new pendant');
      return { materialBatchId: materialValue, projectNameInHeader: PROJECT_NAME, pendantVisibleInDesignTree: true, screenshot: await screenshot('03-pendant-created') };
    });

    let beforeEdit;
    let edited;
    let undone;
    let redone;
    let editedCurveValue;
    await runStep('Edit a numeric curve field', async () => {
      await clickSelector('.tree-button.entity');
      await waitFor(`!!window.__kokoSmoke.field('Start X')`, 'numeric curve inspector');
      await save();
      beforeEdit = await evaluate(`JSON.stringify(window.__kokoSmoke.documentState())`);
      const original = Number(await evaluate(`window.__kokoSmoke.value('Start X')`));
      if (!Number.isFinite(original)) throw new Error('Start X did not contain a numeric value');
      const next = Number((original + 1.25).toFixed(3));
      editedCurveValue = next;
      await evaluate(`window.__kokoSmoke.setGlobalValue('Start X', ${JSON.stringify(String(next))})`);
      await sleep(200);
      await evaluate(`window.__kokoSmoke.blurField('Start X')`);
      await waitFor(`Number(window.__kokoSmoke.value('Start X')) === ${next}`, 'edited numeric curve field');
      const legibility = await evaluate(`window.__kokoSmoke.fieldLegibility('Start X')`);
      if (!legibility.legible) throw new Error(`Edited numeric value is not visually legible: ${JSON.stringify(legibility)}`);
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1040, height: 700, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      const narrowLegibility = await evaluate(`window.__kokoSmoke.fieldLegibility('Start X')`);
      if (!narrowLegibility.legible) throw new Error(`Edited numeric value is not visually legible at the narrow width: ${JSON.stringify(narrowLegibility)}`);
      const narrowScreenshot = await screenshot('04b-curve-edited-narrow');
      await cdp.send('Emulation.clearDeviceMetricsOverride');
      await sleep(200);
      await save();
      edited = await evaluate(`JSON.stringify(window.__kokoSmoke.documentState())`);
      return { field: 'Start X', original, edited: next, commandCount: await evaluate(`window.__kokoSmoke.commandCount()`), legibility, narrowLegibility, narrowScreenshot, screenshot: await screenshot('04-curve-edited') };
    });

    await runStep('Verify undo and redo restore exact document state', async () => {
      await clickMenu('Edit', 'Undo');
      await waitFor(`window.__kokoSmoke.commandCount() === ${JSON.parse(beforeEdit).commands.length}`, 'undo command count');
      await save();
      undone = await evaluate(`JSON.stringify(window.__kokoSmoke.documentState())`);
      await clickMenu('Edit', 'Redo');
      await waitFor(`window.__kokoSmoke.commandCount() === ${JSON.parse(edited).commands.length}`, 'redo command count');
      await save();
      redone = await evaluate(`JSON.stringify(window.__kokoSmoke.documentState())`);
      if (undone !== beforeEdit) throw new Error('Undo did not restore the exact pre-edit serialized document');
      if (redone !== edited) throw new Error('Redo did not restore the exact edited serialized document');
      return { exactUndoMatch: true, exactRedoMatch: true, screenshot: await screenshot('05-undo-redo') };
    });

    await runStep('Reload and recover the saved document', async () => {
      const beforeReload = await evaluate(`JSON.stringify(window.__kokoSmoke.documentState())`);
      await cdp.send('Page.reload', { ignoreCache: false });
      await waitFor(`document.readyState === 'complete' && !!document.querySelector('.app-header')`, 'reloaded workbench');
      await installHelpers();
      await waitFor(`window.__kokoSmoke.commandCount() >= 0`, 'recovered autosave');
      const afterReload = await evaluate(`JSON.stringify(window.__kokoSmoke.documentState())`);
      if (beforeReload !== afterReload) throw new Error('Reload did not recover the exact saved document');
      const recovered = JSON.parse(afterReload);
      const recoveredCommandCount = recovered.commands.length;
      await waitFor(`window.__kokoSmoke.text('.document-name') === ${JSON.stringify(PROJECT_NAME)}`, 'recovered project name');
      await waitFor(`window.__kokoSmoke.bodyText().includes('changes: ${recoveredCommandCount}')`, 'recovered command count');
      await clickSelector('.tree-button.entity');
      await waitFor(`!!window.__kokoSmoke.field('Start X')`, 'recovered numeric curve inspector');
      await waitFor(`Number(window.__kokoSmoke.value('Start X')) === ${editedCurveValue}`, 'recovered edited curve value');
      const legibility = await evaluate(`window.__kokoSmoke.fieldLegibility('Start X')`);
      if (!legibility.legible) throw new Error(`Recovered numeric value is not visually legible: ${JSON.stringify(legibility)}`);
      return { exactReloadRecovery: true, recoveredCommandCount, recoveredProjectName: PROJECT_NAME, recoveredEditedValue: editedCurveValue, legibility, screenshot: await screenshot('06-reload-recovered') };
    });

    await runStep('Refuse ManufacturingValidated before physical evidence', async () => {
      await clickMenu('Bench', 'Release…');
      await waitFor(`window.__kokoSmoke.dialogs().includes('Set release label')`, 'release dialog');
      await setDialogValue('Set release label', 'Release label', 'ManufacturingValidated');
      await clickDialog('Set release label', 'Set release label');
      await waitFor(`window.__kokoSmoke.alerts().some((text) => /requires an accepted physical test result/i.test(text))`, 'pre-result release refusal');
      const refusal = await evaluate(`window.__kokoSmoke.alerts().join(' | ')`);
      await screenshot('07-release-refused');
      await closeDialog('Set release label');
      return { refusal };
    });

    await runStep('Record a physical specimen and accepted result', async () => {
      await clickMenu('Bench', 'Specimen…');
      await waitFor(`window.__kokoSmoke.dialogs().includes('Add physical specimen')`, 'specimen dialog');
      await setDialogValue('Add physical specimen', 'Description', 'Journey bend specimen');
      await clickDialog('Add physical specimen', 'Add specimen');
      await waitFor(`!window.__kokoSmoke.dialogs().includes('Add physical specimen')`, 'specimen creation');

      await clickMenu('Bench', 'Result…');
      await waitFor(`window.__kokoSmoke.dialogs().includes('Record physical result')`, 'result dialog');
      await setDialogValue('Record physical result', 'Measured value', '0.8');
      await setDialogValue('Record physical result', 'Unit', 'mm');
      await setDialogValue('Record physical result', 'Decision', 'accepted');
      await clickDialog('Record physical result', 'Record result');
      await waitFor(`!window.__kokoSmoke.dialogs().includes('Record physical result')`, 'result creation');
      await waitFor(`window.__kokoSmoke.bodyText().includes('Accepted')`, 'accepted bench result');
      return { screenshot: await screenshot('08-physical-result') };
    });

    await runStep('Promote the feature to ManufacturingValidated', async () => {
      await clickMenu('Bench', 'Release…');
      await waitFor(`window.__kokoSmoke.dialogs().includes('Set release label')`, 'release dialog');
      await setDialogValue('Set release label', 'Release label', 'ManufacturingValidated');
      await clickDialog('Set release label', 'Set release label');
      await waitFor(`!window.__kokoSmoke.dialogs().includes('Set release label')`, 'successful release');
      await waitFor(`document.querySelector('.preview-badge')?.textContent?.includes('ManufacturingValidated')`, 'visible ManufacturingValidated label');
      await save();
      return { releaseLabel: await evaluate(`document.querySelector('.preview-badge')?.textContent?.trim()`), screenshot: await screenshot('09-manufacturing-validated') };
    });

    let exportPayload;
    await runStep('Export and inspect project JSON', async () => {
      await evaluate(`window.__kokoSmoke.captureExport()`);
      await clickMenu('File', 'Export project JSON');
      await waitFor(`(window.__kokoSmokeExports || []).length === 1`, 'captured project JSON blob');
      const payloads = await evaluate(`window.__kokoSmoke.exportPayloads()`);
      const payload = payloads[0];
      exportPayload = JSON.parse(payload.text);
      const exportPath = path.join(EVIDENCE_DIR, `builder-2-electron-journey-${RUN_ID}-export.json`);
      fs.writeFileSync(exportPath, `${payload.text}\n`, 'utf8');
      const releaseLabels = Object.values(exportPayload.project.features || {}).map((feature) => feature.confidence);
      const releaseCommands = (exportPayload.commands || []).filter((envelope) => envelope.command?.type === 'feature.setReleaseLabel');
      if (exportPayload.project?.name !== PROJECT_NAME) throw new Error('Export project name did not match');
      if (!releaseLabels.includes('ManufacturingValidated')) throw new Error('Export did not contain a ManufacturingValidated feature');
      if (!releaseCommands.some((envelope) => envelope.command.label === 'ManufacturingValidated')) throw new Error('Export command history did not contain the release promotion');
      const bodyText = await evaluate(`window.__kokoSmoke.bodyText()`);
      const visibleMarkers = RAW_COMMAND_MARKERS.filter((marker) => bodyText.includes(marker));
      if (visibleMarkers.length > 0) throw new Error(`Raw command syntax was visible: ${visibleMarkers.join(', ')}`);
      return { exportPath: path.relative(ROOT, exportPath).replace(/\\/g, '/'), download: await evaluate(`window.__kokoSmokeDownload`), releaseLabels, commandCount: exportPayload.commands.length, visibleRawCommandMarkers: [], screenshot: await screenshot('10-exported-json') };
    });

    record('Journey complete', 'passed', {
      screenshot: await screenshot('11-final'),
      summaryPath: path.relative(ROOT, SUMMARY_PATH).replace(/\\/g, '/')
    });
  } catch (error) {
    record('Journey aborted', 'failed', { error: error instanceof Error ? error.stack || error.message : String(error) });
  } finally {
    if (cdp) cdp.close();
    if (electron && electron.exitCode === null) electron.kill();
    writeJson(SUMMARY_PATH, {
      route: 'A',
      status: steps.some((step) => step.status === 'failed') ? 'failed' : 'passed',
      startedAt: startedAt.toISOString(),
      completedAt: new Date().toISOString(),
      profileDir: PROFILE_DIR,
      cdpPort: CDP_PORT,
      steps,
      electronLogs
    });
  }

  const failed = steps.some((step) => step.status === 'failed');
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => {
  writeJson(SUMMARY_PATH, {
    route: 'A',
    status: 'failed',
    error: error instanceof Error ? error.stack || error.message : String(error),
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString()
  });
  process.exitCode = 1;
});
