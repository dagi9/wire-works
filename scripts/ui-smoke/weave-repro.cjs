'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const RUN_ID = new Date().toISOString().replace(/[:.]/g, '-');
const FINAL_EVIDENCE_DIR = path.join(ROOT, '.kilo', 'evidence', 'weave-fill', `tracker-1-rerun-${RUN_ID}`);
const TEMP_EVIDENCE_DIR = path.join(os.tmpdir(), `wireworks-weave-repro-${process.pid}-${Date.now()}`);
const PROFILE_DIR = path.join(os.tmpdir(), `wireworks-weave-profile-${process.pid}-${Date.now()}`);
const SUMMARY_PATH = path.join(TEMP_EVIDENCE_DIR, `weave-repro-${RUN_ID}.json`);
const CDP_PORT = Number(process.env.KOKO_CDP_PORT || 9347);
const PROJECT_NAME = 'Weave Reproduction';

fs.mkdirSync(FINAL_EVIDENCE_DIR, { recursive: true });
fs.mkdirSync(TEMP_EVIDENCE_DIR, { recursive: true });
fs.mkdirSync(PROFILE_DIR, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

class CdpClient {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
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
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(`${pending.method}: ${message.error.message}`));
      else pending.resolve(message.result);
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) this.socket.close();
  }
}

const DOM_HELPERS = String.raw`(() => {
  if (window.__kokoWeave) return true;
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
    return all('[aria-label]', scope).find((item) => norm(item.getAttribute('aria-label')).toLowerCase() === wanted) || null;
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
  const control = (label, scope = document) => {
    const wanted = norm(label).toLowerCase();
    const labelElement = all('label', scope).find((item) => norm(item.textContent).toLowerCase() === wanted)
      || all('label', scope).find((item) => norm(item.textContent).toLowerCase().startsWith(wanted));
    if (!labelElement) throw new Error('Label not found: ' + label);
    const inline = labelElement.querySelector('select, input, textarea');
    if (inline) return inline;
    const sibling = labelElement.parentElement && labelElement.parentElement.querySelector('select, input, textarea');
    if (!sibling) throw new Error('Control not found: ' + label);
    return sibling;
  };
  const setControl = (label, value, scope = document) => {
    const element = control(label, scope);
    element.focus();
    const prototype = element instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : element instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : HTMLTextAreaElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value').set;
    setter.call(element, String(value));
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return element.value;
  };
  window.__kokoWeave = {
    all,
    byText,
    control,
    dialog,
    field,
    norm,
    setControl,
    setValue,
    visible,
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
      return norm(element.textContent || element.getAttribute('aria-label'));
    },
    clickAria(ariaLabel) {
      const wanted = norm(ariaLabel).toLowerCase();
      const element = all('[aria-label]').find((item) => norm(item.getAttribute('aria-label')).toLowerCase() === wanted);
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
    clickDialog(label, buttonLabel) {
      const target = dialog(label);
      if (!target) throw new Error('Dialog not found: ' + label);
      return this.clickText(buttonLabel, target);
    },
    selectAllCurves() {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', ctrlKey: true, bubbles: true }));
      return true;
    },
    dialogs() {
      return all('[role="dialog"]').map((item) => item.getAttribute('aria-label'));
    },
    alerts() {
      return all('[role="alert"]').map((item) => norm(item.textContent));
    },
    bodyText() {
      return document.body.innerText;
    },
    text(selector) {
      const element = all(selector)[0];
      return element ? norm(element.textContent) : '';
    },
    documentState() {
      const raw = localStorage.getItem('wireworks.autosave.v1');
      return raw ? JSON.parse(raw) : null;
    }
  };
  return true;
})()`;

async function main() {
  const startedAt = new Date();
  const steps = [];
  const journeyFailures = [];
  const electronLogs = [];
  let electron;
  let cdp;

  const record = (name, status, details = {}) => {
    const entry = { name, status, at: new Date().toISOString(), ...details };
    steps.push(entry);
    writeJson(SUMMARY_PATH, {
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
      record(name, 'passed', details || {});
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
    const filePath = path.join(TEMP_EVIDENCE_DIR, `${name}.png`);
    fs.writeFileSync(filePath, Buffer.from(result.data, 'base64'));
    return path.basename(filePath);
  };

  const installHelpers = async () => {
    await evaluate(DOM_HELPERS);
  };

  const clickMenu = async (menu, action) => {
    await evaluate(`window.__kokoWeave.clickAria(${JSON.stringify(`${menu} menu`)})`);
    await waitFor(`window.__kokoWeave.all('[role="menu"]').some((item) => (item.getAttribute('aria-label') || '').toLowerCase() === ${JSON.stringify(`${menu} menu`.toLowerCase())})`, `${menu} menu`);
    await evaluate(`(() => { const popover = window.__kokoWeave.all('[role="menu"]').find((item) => (item.getAttribute('aria-label') || '').toLowerCase() === ${JSON.stringify(`${menu} menu`.toLowerCase())}); window.__kokoWeave.clickText(${JSON.stringify(action)}, popover); })()`);
  };

  const setDialogValue = async (dialog, label, value) => {
    await evaluate(`window.__kokoWeave.setDialogValue(${JSON.stringify(dialog)}, ${JSON.stringify(label)}, ${JSON.stringify(value)})`);
  };

  const clickDialog = async (dialog, button) => {
    await evaluate(`window.__kokoWeave.clickDialog(${JSON.stringify(dialog)}, ${JSON.stringify(button)})`);
  };

  const clickText = async (text) => {
    await evaluate(`window.__kokoWeave.clickText(${JSON.stringify(text)})`);
  };

  try {
    await runStep('Launch Electron with an isolated profile', async () => {
      const electronBinary = require('electron');
      electron = spawn(electronBinary, ['.', `--remote-debugging-port=${CDP_PORT}`, '--remote-allow-origins=*'], {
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
            if (target) return { url: target.url, title: target.title };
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

    await runStep('Create a project and sketch', async () => {
      await clickMenu('File', 'New project…');
      await waitFor(`window.__kokoWeave.dialogs().includes('New project')`, 'New project dialog');
      await setDialogValue('New project', 'Project name', PROJECT_NAME);
      await clickDialog('New project', 'Create project');
      await waitFor(`window.__kokoWeave.text('.document-name') === ${JSON.stringify(PROJECT_NAME)}`, 'named project');
      await clickMenu('Create', 'Sketch…');
      await waitFor(`window.__kokoWeave.dialogs().includes('New sketch')`, 'New sketch dialog');
      await setDialogValue('New sketch', 'Sketch name', 'Weave outline');
      await clickDialog('New sketch', 'Create sketch');
      await waitFor(`!window.__kokoWeave.dialogs().includes('New sketch')`, 'sketch creation');
      return { screenshot: await screenshot('01-project-and-sketch') };
    });

    await runStep('Draw a rectangle through the Create menu', async () => {
      await clickMenu('Create', 'Rectangle…');
      await waitFor(`window.__kokoWeave.dialogs().includes('New rectangle')`, 'New rectangle dialog');
      await setDialogValue('New rectangle', 'Centre X (mm)', '0');
      await setDialogValue('New rectangle', 'Centre Y (mm)', '0');
      await setDialogValue('New rectangle', 'Width (mm)', '40');
      await setDialogValue('New rectangle', 'Height (mm)', '30');
      await clickDialog('New rectangle', 'Add rect');
      await waitFor(`!window.__kokoWeave.dialogs().includes('New rectangle')`, 'rectangle creation');
      await sleep(800);
      const diagnostics = await evaluate(`(() => { const state = window.__kokoWeave.documentState(); const sketches = Object.values(state?.project?.objects || {}).filter((object) => object.type === 'sketch'); return { dialogs: window.__kokoWeave.dialogs(), alerts: window.__kokoWeave.alerts(), visibleCurveCount: window.__kokoWeave.all('.sketch-curve').length, domCurveCount: document.querySelectorAll('.sketch-curve').length, treeEntityCount: window.__kokoWeave.all('.tree-button.entity').length, sketchCurveCounts: sketches.map((sketch) => ({ name: sketch.name, count: sketch.curveIds?.length || 0 })), bodyText: window.__kokoWeave.bodyText().slice(0, 1200) }; })()`);
      return { ...diagnostics, screenshot: await screenshot('02-rectangle-created') };
    });

    await runStep('Select all four drawn segments', async () => {
      await clickMenu('Edit', 'Select all');
      await sleep(500);
      return { screenshot: await screenshot('03-rectangle-selected') };
    });

    await runStep('Configure the fill woven shape from the Weave inspector', async () => {
      await clickText('Weave');
      await waitFor(`!!document.querySelector('[data-testid="weave-panel"]')`, 'the Weave inspector');
      await evaluate(`(() => { const details = document.querySelector('[data-testid="weave-new"]'); if (!details.open) details.querySelector('summary').click(); return details.open; })()`);
      const techniqueValue = await evaluate(`window.__kokoWeave.setControl('Technique', 'shape')`);
      if (techniqueValue !== 'shape') throw new Error(`Could not select the Woven shape technique; select value is ${techniqueValue}`);
      await waitFor(`!!document.querySelector('[data-testid="weave-layout-fill"]')`, 'the Woven shape layout control');
      const shapeValue = await evaluate(`window.__kokoWeave.setControl('Shape', 'selection')`);
      if (shapeValue !== 'selection') throw new Error(`Could not select the drawn curves; shape value is ${shapeValue}`);
      await sleep(700);
      const sourcePanel = await evaluate(`(() => { const panel = document.querySelector('[data-testid="weave-panel"]'); return { text: panel ? panel.innerText : '', hasSource: !!panel && panel.innerText.includes('curves selected in the active sketch') }; })()`);
      if (!sourcePanel.hasSource) throw new Error(`The drawn-shape source did not become ready. Panel text: ${sourcePanel.text.replace(/\\s+/g, ' ').slice(0, 900)}`);
      const baseDiameter = await evaluate(`window.__kokoWeave.setControl('Base Ø', '1.2')`);
      const weaveDiameter = await evaluate(`window.__kokoWeave.setControl('Weave Ø', '1.2')`);
      const clearance = await evaluate(`window.__kokoWeave.setControl('Clearance', '0.05')`);
      if (baseDiameter !== '1.2' || weaveDiameter !== '1.2') throw new Error(`Could not set 1.2 mm wires: base=${baseDiameter}, weave=${weaveDiameter}`);
      if (clearance !== '0.05') throw new Error(`Could not set 0.05 mm clearance: ${clearance}`);
      await sleep(1500);
      const previewDiagnostic = await evaluate(`(() => { const panel = document.querySelector('[data-testid="weave-panel"]'); return { derivedCounts: document.querySelector('[data-testid="weave-shape-derived-counts"]')?.textContent?.replace(/\\s+/g, ' ').trim() || null, error: document.querySelector('[data-testid="weave-create-error"]')?.textContent?.replace(/\\s+/g, ' ').trim() || null, countsUnavailable: document.querySelector('[data-testid="weave-shape-counts-unavailable"]')?.textContent?.replace(/\\s+/g, ' ').trim() || null, panelText: panel ? panel.innerText.replace(/\\s+/g, ' ').slice(0, 1800) : null }; })()`);
      if (!previewDiagnostic.derivedCounts) {
        await screenshot('04-failed-fill-panel-diagnostic');
        throw new Error(`Derived fill counts did not render: ${JSON.stringify(previewDiagnostic)}`);
      }
      const controls = await evaluate(`(() => { const form = document.querySelector('[data-testid="weave-new"]'); const visibleLabels = (form ? [...form.querySelectorAll('label')] : []).filter((label) => window.__kokoWeave.visible(label)).map((label) => label.textContent?.replace(/\\s+/g, ' ').trim()); return { technique: window.__kokoWeave.control('Technique').value, shape: window.__kokoWeave.control('Shape').value, pattern: document.querySelector('[data-testid="weave-pattern"]')?.value, fillChecked: document.querySelector('[data-testid="weave-layout-fill"]')?.checked, outlineChecked: document.querySelector('[data-testid="weave-layout-outline"]')?.checked, fillLabel: document.querySelector('[data-testid="weave-layout-fill"]')?.closest('label')?.textContent?.replace(/\\s+/g, ' ').trim(), derivedCounts: document.querySelector('[data-testid="weave-shape-derived-counts"]')?.textContent?.replace(/\\s+/g, ' ').trim(), baseWiresInputVisible: visibleLabels.some((text) => text === 'Base wires'), stationsInputVisible: visibleLabels.some((text) => text === 'Stations'), baseDiameter: window.__kokoWeave.control('Base Ø').value, weaveDiameter: window.__kokoWeave.control('Weave Ø').value, clearance: window.__kokoWeave.control('Clearance').value }; })()`);
      if (!controls.fillChecked || controls.outlineChecked) throw new Error('Fill the shape (recommended) is not the selected default');
      if (controls.baseWiresInputVisible || controls.stationsInputVisible) throw new Error(`Fill mode still exposes ignored count inputs: ${JSON.stringify(controls)}`);
      if (controls.baseDiameter !== '1.2' || controls.weaveDiameter !== '1.2' || controls.clearance !== '0.05') throw new Error(`Unexpected wire fixture: ${JSON.stringify(controls)}`);
      if (controls.derivedCounts !== '12 base wires × 16 passes') throw new Error(`Panel derived counts are ${controls.derivedCounts}; expected 12 base wires × 16 passes`);
      const modeScreenshot = await screenshot('04-woven-shape-fill-panel-before-creation');
      await evaluate(`document.querySelector('[data-testid="weave-shape-derived-counts"]')?.scrollIntoView({ block: 'center' })`);
      await sleep(300);
      const derivedScreenshot = await screenshot('04b-woven-shape-fill-derived-counts');
      return { controls, screenshot: modeScreenshot, derivedCountsScreenshot: derivedScreenshot };
    });

    await runStep('Create the filled woven shape', async () => {
      await clickText('Create woven shape');
      await waitFor(`Object.values(window.__kokoWeave.documentState()?.project?.objects || {}).some((object) => object.type === 'weave')`, 'autosaved woven shape');
      await sleep(1200);
      const creationState = await evaluate(`(() => { const state = window.__kokoWeave.documentState(); const weave = Object.values(state?.project?.objects || {}).find((object) => object.type === 'weave'); const panel = document.querySelector('[data-testid="weave-panel"]'); const strands = weave?.strands || []; const bases = strands.filter((strand) => strand.role === 'base'); const wefts = strands.filter((strand) => strand.role === 'weft'); const points = (strand) => (strand.path?.elements || []).flatMap((element) => element.kind === 'line' ? [element.from, element.to] : []); const basePositions = [...new Set(bases.map((strand) => points(strand)[0]?.y).filter((value) => Number.isFinite(value)))].sort((a, b) => a - b); const weftPositions = [...new Set(wefts.map((strand) => points(strand)[0]?.x).filter((value) => Number.isFinite(value)))].sort((a, b) => a - b); const surfaceMargins = strands.flatMap((strand) => points(strand).map((point) => Math.min(20 - Math.abs(point.x), 15 - Math.abs(point.y)) - strand.wireDiameterMm / 2)); const baseSpacing = basePositions.slice(1).map((value, index) => value - basePositions[index]); const weftSpacing = weftPositions.slice(1).map((value, index) => value - weftPositions[index]); return { layout: weave?.recipe?.params?.layout || null, pattern: weave?.recipe?.source?.patternId || null, strandCount: strands.length, roleCounts: { base: bases.length, weft: wefts.length }, crossings: Array.isArray(weave?.crossings) ? weave.crossings.length : Object.keys(weave?.crossings || {}).length, stations: (weave?.stations || []).length, fillBases: document.querySelectorAll('[data-testid="weave-fill-base"]').length, fillWefts: document.querySelectorAll('[data-testid="weave-fill-weft"]').length, basePositions, weftPositions, baseSpacing, weftSpacing, minSurfaceMarginMm: Math.min(...surfaceMargins), lateralClearanceMm: Math.min(15 - Math.max(...basePositions.map(Math.abs)), 20 - Math.max(...weftPositions.map(Math.abs))), endInsetMm: Math.min(...strands.flatMap((strand) => points(strand).map((point) => strand.role === 'base' ? 20 - Math.abs(point.x) : 15 - Math.abs(point.y)))), panelText: panel ? panel.innerText.replace(/\\s+/g, ' ').slice(0, 900) : '' }; })()`);
      if (creationState.fillBases === 0 || creationState.fillWefts === 0) {
        await screenshot('05-woven-shape-fill-created-2d');
        throw new Error(`The 2D canvas did not render the filled weave. State: ${JSON.stringify(creationState)}`);
      }
      const state = await evaluate(`window.__kokoWeave.documentState()`);
      const project = state?.project;
      const weave = project ? Object.values(project.objects || {}).find((object) => object.type === 'weave') : null;
      const commandDiagnostic = await evaluate(`(() => { const documentState = window.__kokoWeave.documentState(); const commands = (documentState?.commands || []).map((entry) => entry.command).filter((command) => command?.type === 'weave.generate' || command?.type === 'weave.convert'); const command = commands.at(-1) || null; const createdWeave = Object.values(documentState?.project?.objects || {}).find((object) => object.type === 'weave'); return { commandType: command?.type || null, commandLayout: command?.layout ?? null, recipeLayout: createdWeave?.recipe?.params?.layout ?? null, shapeSemanticsVersion: createdWeave?.recipe?.params?.shapeSemanticsVersion ?? null, clearanceMm: createdWeave?.recipe?.params?.clearanceMm ?? null }; })()`);
      const baseStrands = (weave?.strands || []).filter((strand) => strand.role === 'base').length;
      const weftStrands = (weave?.strands || []).filter((strand) => strand.role === 'weft').length;
      const stations = await evaluate(`document.querySelectorAll('[data-weave-station]').length`);
      const fillBases = await evaluate(`document.querySelectorAll('[data-testid="weave-fill-base"]').length`);
      const fillWefts = await evaluate(`document.querySelectorAll('[data-testid="weave-fill-weft"]').length`);
      if (weave?.recipe?.params?.layout !== 'fill') throw new Error('The created weave did not use fill layout');
      if (commandDiagnostic.commandLayout !== 'fill' || commandDiagnostic.recipeLayout !== 'fill') throw new Error(`The UI command did not explicitly request fill: ${JSON.stringify(commandDiagnostic)}`);
      if (commandDiagnostic.shapeSemanticsVersion !== 2) throw new Error(`The created weave did not use v2 shape semantics: ${JSON.stringify(commandDiagnostic)}`);
      if (Math.abs((commandDiagnostic.clearanceMm ?? NaN) - 0.05) > 1e-9) throw new Error(`The created weave did not retain 0.05 mm clearance: ${JSON.stringify(commandDiagnostic)}`);
      if (baseStrands !== 12 || weftStrands !== 16) throw new Error(`Unexpected fill counts: ${baseStrands} base wires, ${weftStrands} weaving passes`);
      if (creationState.crossings !== 192) throw new Error(`Unexpected crossing count: ${creationState.crossings}`);
      if (stations !== 0 || creationState.stations !== 0) throw new Error(`Fill layout rendered ${stations}/${creationState.stations} outline stations`);
      if (fillBases !== 12 || fillWefts !== 16 || fillBases !== baseStrands || fillWefts !== weftStrands) throw new Error(`2D fill rendering mismatch: ${fillBases}/${baseStrands} bases, ${fillWefts}/${weftStrands} weaving wires`);
      if (!creationState.baseSpacing.every((value) => Math.abs(value - 2.5) < 1e-9) || !creationState.weftSpacing.every((value) => Math.abs(value - 2.5) < 1e-9)) throw new Error(`Fill spacing is not exactly 2.5 mm: ${JSON.stringify(creationState.baseSpacing)} / ${JSON.stringify(creationState.weftSpacing)}`);
      if (creationState.minSurfaceMarginMm < -1e-9) throw new Error(`A wire surface crosses the outline: margin ${creationState.minSurfaceMarginMm} mm`);
      if (Math.abs(creationState.lateralClearanceMm - 1.25) > 1e-9) throw new Error(`Unexpected lateral clearance: ${creationState.lateralClearanceMm} mm`);
      if (Math.abs(creationState.endInsetMm - 0.6) > 1e-9) throw new Error(`Unexpected wire-end inset: ${creationState.endInsetMm} mm`);
      return {
        weaveId: weave?.id || null,
        layout: weave?.recipe?.params?.layout || null,
        pattern: weave?.recipe?.source?.patternId || null,
        commandDiagnostic,
        baseStrands,
        weftStrands,
        crossings: creationState.crossings,
        stations,
        fillBases,
        fillWefts,
        baseSpacingMm: creationState.baseSpacing,
        weftSpacingMm: creationState.weftSpacing,
        minSurfaceMarginMm: creationState.minSurfaceMarginMm,
        lateralClearanceMm: creationState.lateralClearanceMm,
        endInsetMm: creationState.endInsetMm,
        screenshot: await screenshot('05-woven-shape-fill-created-2d')
      };
    });

    await runStep('Inspect the filled 2D representation', async () => {
      const state = await evaluate(`window.__kokoWeave.documentState()`);
      const project = state?.project;
      const weave = project ? Object.values(project.objects || {}).find((object) => object.type === 'weave') : null;
      return {
        warpCount: weave?.warpCount || 0,
        weftCount: weave?.weftCount || 0,
        crossings: Object.keys(weave?.crossings || {}).length,
        stations: (weave?.stations || []).length,
        screenshot: await screenshot('06-woven-shape-fill-2d-detail')
      };
    });

    await runStep('Open the real 3D viewport', async () => {
      await clickText('3D');
      await waitFor(`!!document.querySelector('.viewport-3d canvas')`, 'the 3D canvas');
      await sleep(2200);
      const canvas = await evaluate(`(() => { const item = document.querySelector('.viewport-3d canvas'); const rect = item?.getBoundingClientRect(); return rect ? { width: rect.width, height: rect.height } : null; })()`);
      if (!canvas || canvas.width < 100 || canvas.height < 100) throw new Error('The 3D canvas is not visibly available');
      const sceneDiagnostic = await evaluate(`(() => {
        const canvas = document.querySelector('.viewport-3d canvas');
        const canvasKeys = Object.keys(canvas || {});
        const fiberKey = canvasKeys.find((key) => key.startsWith('__reactFiber$')) || canvasKeys.find((key) => key.startsWith('__reactContainer$'));
        let fiber = fiberKey ? canvas[fiberKey] : null;
        let store = null;
        let scene = null;
        const consider = (value, depth = 0) => {
          if (!value || depth > 5 || (store && scene)) return;
          if (typeof value.getState === 'function') store = value;
          else if (value.store && typeof value.store.getState === 'function') store = value.store;
          else if (value.current && value.current.store && typeof value.current.store.getState === 'function') store = value.current.store;
          if (value.scene && typeof value.scene.traverse === 'function') scene = value.scene;
          else if (value.current && value.current.scene && typeof value.current.scene.traverse === 'function') scene = value.current.scene;
        };
        const considerHooks = (hook) => {
          let current = hook;
          let guard = 0;
          while (current && guard < 100) {
            consider(current.memoizedState);
            current = current.next;
            guard += 1;
          }
        };
        while (fiber && !store) {
          considerHooks(fiber.memoizedState);
          consider(fiber.memoizedProps);
          fiber = fiber.return;
        }
        if (!scene && store) scene = store.getState().scene;
        if (!scene) return { sceneFound: false, baseMeshes: 0, weftMeshes: 0, strandMeshes: 0 };
        const strandKeys = [];
        scene.traverse((object) => {
          const key = object.userData?.strandKey;
          if (typeof key === 'string') strandKeys.push(key);
        });
        return {
          sceneFound: true,
          baseMeshes: strandKeys.filter((key) => key.startsWith('base:')).length,
          weftMeshes: strandKeys.filter((key) => key.startsWith('weft:')).length,
          strandMeshes: strandKeys.length,
          uniqueStrandKeys: new Set(strandKeys).size
        };
      })()`);
      if (!sceneDiagnostic.sceneFound) throw new Error(`Could not inspect the real 3D scene: ${JSON.stringify(sceneDiagnostic)}`);
      if (sceneDiagnostic.baseMeshes !== 12 || sceneDiagnostic.weftMeshes !== 16 || sceneDiagnostic.strandMeshes !== 28 || sceneDiagnostic.uniqueStrandKeys !== 28) throw new Error(`The 3D viewport did not render the filled 12×16 grid: ${JSON.stringify(sceneDiagnostic)}`);
      return { canvas, sceneDiagnostic, screenshot: await screenshot('07-woven-shape-fill-created-3d') };
    });

    await runStep('Inspect the design-health finding', async () => {
      await evaluate(`window.__kokoWeave.clickText('Show 1 finding')`);
      await sleep(500);
      const bodyText = await evaluate(`window.__kokoWeave.bodyText()`);
      const finding = bodyText.match(/FINDINGS[\s\S]{0,1800}/i)?.[0] || bodyText.match(/Show 1 finding[\s\S]{0,1800}/i)?.[0] || '';
      return { finding: finding.replace(/\\s+/g, ' ').slice(0, 1800), screenshot: await screenshot('08-woven-shape-fill-design-finding') };
    });

    await runStep('Capture the final app state', async () => {
      const state = await evaluate(`window.__kokoWeave.documentState()`);
      return {
        screenshot: await screenshot('09-woven-shape-fill-final'),
        commandCount: state?.commands?.length || 0
      };
    });

    if (journeyFailures.length > 0) {
      record('Journey acceptance checks', 'failed', { errors: journeyFailures });
    }
  } catch (error) {
    record('Journey aborted', 'failed', { error: error instanceof Error ? error.stack || error.message : String(error) });
  } finally {
    if (cdp) cdp.close();
    if (electron && electron.exitCode === null) electron.kill();
    fs.mkdirSync(FINAL_EVIDENCE_DIR, { recursive: true });
    for (const name of fs.readdirSync(TEMP_EVIDENCE_DIR)) {
      fs.copyFileSync(path.join(TEMP_EVIDENCE_DIR, name), path.join(FINAL_EVIDENCE_DIR, name));
    }
    writeJson(SUMMARY_PATH, {
      status: steps.some((step) => step.status === 'failed') ? 'failed' : 'passed',
      startedAt: startedAt.toISOString(),
      completedAt: new Date().toISOString(),
      profileDir: PROFILE_DIR,
      cdpPort: CDP_PORT,
      steps,
      electronLogs
    });
    fs.copyFileSync(SUMMARY_PATH, path.join(FINAL_EVIDENCE_DIR, path.basename(SUMMARY_PATH)));
  }

  const failed = steps.some((step) => step.status === 'failed');
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => {
  writeJson(SUMMARY_PATH, {
    status: 'failed',
    error: error instanceof Error ? error.stack || error.message : String(error),
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString()
  });
  fs.mkdirSync(FINAL_EVIDENCE_DIR, { recursive: true });
  fs.copyFileSync(SUMMARY_PATH, path.join(FINAL_EVIDENCE_DIR, path.basename(SUMMARY_PATH)));
  process.exitCode = 1;
});
