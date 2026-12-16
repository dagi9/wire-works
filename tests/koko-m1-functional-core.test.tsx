import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { App } from '../src/app/App';
import { useAppStore } from '../src/app/store';
import { useAssistantStore } from '../src/app/assistantStore';
import { makeStrandFromSelection } from '../src/app/makeStrand';
import { projectCurves } from '../src/app/sketchGeometry';
import { buildSystemPrompt } from '../src/ai/prompt';
import { runAssistantTool } from '../src/ai/tools';
import { applyCommand, type Command } from '../src/document/commands';
import { createDocument, dispatch, parseDocument, serializeDocument, type DocumentState } from '../src/document/store';

vi.mock('../src/app/startup', () => ({
  isLibraryHydrated: () => true,
  startApplicationWarmup: vi.fn(() => Promise.resolve())
}));

vi.mock('../src/geometry/occKernel', () => ({
  createOccKernelIfAvailable: vi.fn(async () => null)
}));

const AT = '2026-12-15T00:00:00.000Z';

function install(state: DocumentState): void {
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: [],
      activeSketchId: undefined,
      status: 'Ready'
    });
  });
  act(() => {
    useAssistantStore.setState({ messages: [], history: [], approval: null, busy: false, wide: false, error: null });
  });
}

function curveDocument(): DocumentState {
  let state = createDocument('M1 curves');
  state = dispatch(state, {
    type: 'sketch.add',
    projectId: state.project.id,
    sketchId: 'sk_1',
    featureId: 'feat_sk_1',
    name: 'Wire study',
    at: AT
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId: state.project.id,
    sketchId: 'sk_1',
    curveId: 'crv_1',
    kind: 'line',
    closed: false,
    segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
    at: AT
  });
  return state;
}

function arcDocument(): DocumentState {
  let state = createDocument('M1 arcs');
  state = dispatch(state, {
    type: 'sketch.add',
    projectId: state.project.id,
    sketchId: 'sk_arc',
    featureId: 'feat_sk_arc',
    name: 'Arc study',
    at: AT
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId: state.project.id,
    sketchId: 'sk_arc',
    curveId: 'crv_arc',
    kind: 'arc',
    closed: false,
    segment: {
      type: 'arc',
      center: { x: 0, y: 0 },
      radiusMm: 10,
      startAngleRad: 0,
      sweepAngleRad: Math.PI / 2
    },
    at: AT
  });
  return state;
}

function stoneDocument(): DocumentState {
  let state = createDocument('M1 components');
  state = dispatch(state, {
    type: 'component.add',
    projectId: state.project.id,
    componentId: 'cmp_stone',
    spec: {
      kind: 'stone',
      name: 'Amethyst',
      position: { x: 0, y: 0 },
      widthMm: 8,
      heightMm: 6,
      depthMm: 4,
      facetCount: 8,
      settingType: 'wire-wrap'
    },
    at: AT
  });
  return state;
}

function relationDocument(): DocumentState {
  let state = curveDocument();
  state = dispatch(state, {
    type: 'curve.add',
    projectId: state.project.id,
    sketchId: 'sk_1',
    curveId: 'crv_2',
    kind: 'line',
    closed: false,
    segment: { type: 'line', start: { x: 0, y: 2 }, end: { x: 10, y: 2 } },
    at: AT
  });
  state = dispatch(state, {
    type: 'relation.add',
    projectId: state.project.id,
    relationId: 'rel_1',
    relation: {
      type: 'offsetFrom',
      driver: { kind: 'curve', id: 'crv_1', sketchId: 'sk_1' },
      target: { kind: 'curve', id: 'crv_2', sketchId: 'sk_1' },
      distanceMm: 1
    },
    at: AT
  });
  return state;
}

function releaseReadyCurveDocument(): DocumentState {
  let state = curveDocument();
  state = dispatch(state, {
    type: 'material.batch.add',
    projectId: state.project.id,
    batchId: 'mat_release',
    batch: {
      supplier: 'Bench supply',
      productName: 'Silver wire',
      lot: 'LOT-1',
      alloy: 'silver',
      temper: 'half-hard',
      surface: 'bare',
      nominalDiameterMm: 0.8
    },
    at: AT
  });
  state = dispatch(state, {
    type: 'physicalTest.specimen.add',
    projectId: state.project.id,
    specimenId: 'spc_release',
    specimen: {
      description: 'Release witness',
      materialBatchId: 'mat_release',
      featureId: 'feat_sk_1',
      createdAt: AT
    },
    at: AT
  });
  state = dispatch(state, {
    type: 'physicalTest.result.record',
    projectId: state.project.id,
    resultId: 'res_release',
    specimenId: 'spc_release',
    measuredValue: 1,
    unit: 'mm',
    accepted: true,
    at: AT
  });
  return state;
}

beforeEach(() => {
  cleanup();
  install(createDocument('M1 functional core'));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('M1 — library journeys', () => {
  it('opens configured custom-entry and Insert forms instead of inserting defaults', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Library' }));

    const newEntry = screen.getByTestId('library-new');
    expect(newEntry).not.toBeDisabled();
    fireEvent.click(newEntry);

    const custom = within(screen.getByRole('dialog', { name: 'New library entry' }));
    fireEvent.change(custom.getByLabelText('Name'), { target: { value: 'My calibrated stone' } });
    fireEvent.click(custom.getByRole('button', { name: 'Save library entry' }));

    let commands = useAppStore.getState().doc.commands;
    expect(commands).toHaveLength(1);
    expect(commands[0].command.type).toBe('library.add');

    const entry = screen.getByText('My calibrated stone').closest('[data-testid="library-entry"]');
    expect(entry).toBeTruthy();
    fireEvent.click(within(entry as HTMLElement).getByRole('button', { name: 'Insert' }));

    const insert = within(screen.getByRole('dialog', { name: 'Add stone' }));
    fireEvent.change(insert.getByLabelText('Width (mm)'), { target: { value: '12.5' } });
    fireEvent.click(insert.getByRole('button', { name: 'Add stone' }));

    commands = useAppStore.getState().doc.commands;
    expect(commands).toHaveLength(2);
    expect(commands[1].command).toMatchObject({
      type: 'component.add',
      spec: { kind: 'stone', name: 'My calibrated stone', widthMm: 12.5 }
    });
  });
});

describe('M1 — ordinary GUI has no command syntax', () => {
  it('keeps command syntax out of the README and maker-facing assistant knowledge', () => {
    const knowledgeDir = resolve(process.cwd(), 'src/ai/knowledge');
    const paths = [
      'README.md',
      ...readdirSync(knowledgeDir)
        .filter((name) => name.endsWith('.md'))
        .map((name) => `src/ai/knowledge/${name}`)
    ];
    const forbidden = new RegExp([
      '[Cc]ommand\\s+(?:bar|dock|line)',
      'type\\s+(?:a\\s+)?command',
      'run_command',
      'list_commands',
      'sketch\\s+[A-Z][A-Za-z ]+',
      '(?:line|circle|arc|cubic)\\s+-?[0-9]',
      '(?:stone|bead|resin|finding)\\s+add\\b',
      'group\\s+add\\b',
      'relation\\s+(?:wrap|tangent|concentric|symmetric|offset|length)\\b',
      '`curve\\s+(?:split|splitat|offset|fillet|wire|delete)\\b',
      'recipe\\s+rcp_',
      '`jig\\s+v2\\b',
      'material\\s+supplier=',
      'calibration\\s+\\w+\\s+-?[0-9]',
      'measure\\s+batch=',
      'specimen\\s+batch=',
      'test\\s+result\\s+\\w+',
      'release\\s+feat_',
      'weave\\s+(?:generate|param|edit|resolve|batch|remove)\\b'
    ].join('|'));

    for (const path of paths) {
      expect(readFileSync(resolve(process.cwd(), path), 'utf8'), path).not.toMatch(forbidden);
    }
  });
});

describe('M1 — menu completeness', () => {
  it('exposes Edit selection commands and the first Bench workflows', () => {
    install(curveDocument());
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Edit menu/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    expect(useAppStore.getState().selectedCurveIds).toContain('crv_1');

    fireEvent.click(screen.getByRole('button', { name: /Edit menu/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const commands = useAppStore.getState().doc.commands;
    expect(commands[commands.length - 1].command.type).toBe('curve.remove');

    const benchActions = [
      ['Material batch…', 'Add material batch'],
      ['Calibration set…', 'Add calibration set'],
      ['Fixture…', 'Add calibration fixture'],
      ['Measurement…', 'Add calibration measurement']
    ] as const;
    for (const [label, dialogName] of benchActions) {
      fireEvent.click(screen.getByRole('button', { name: /Bench menu/i }));
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(screen.getByRole('dialog', { name: dialogName })).toBeTruthy();
      const close = screen.queryByRole('button', { name: 'Cancel' }) ?? screen.getByRole('button', { name: 'Close' });
      fireEvent.click(close);
    }
  });

  it('exposes every remaining Bench workflow', () => {
    render(<App />);
    const benchActions = [
      ['Specimen…', 'Add physical specimen'],
      ['Result…', 'Record physical result'],
      ['Release…', 'Set release label']
    ] as const;
    for (const [label, dialogName] of benchActions) {
      fireEvent.click(screen.getByRole('button', { name: /Bench menu/i }));
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(screen.getByRole('dialog', { name: dialogName })).toBeTruthy();
      const close = screen.queryByRole('button', { name: 'Cancel' }) ?? screen.getByRole('button', { name: 'Close' });
      fireEvent.click(close);
    }
  });
});

describe('M1 — precise curve and relation editing', () => {
  it('splits a curve at an arbitrary position and replays the result', () => {
    const state = curveDocument();
    install(state);
    act(() => useAppStore.setState({ activeSketchId: 'sk_1', selectedCurveIds: ['crv_1'] }));
    render(<App />);

    fireEvent.change(screen.getByLabelText('Split position'), { target: { value: '0.25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Split curve' }));

    const commands = useAppStore.getState().doc.commands;
    expect(commands[commands.length - 1].command).toMatchObject({ type: 'curve.split', t: 0.25 });
    const doc = useAppStore.getState().doc;
    expect(doc.project.objects.sk_1).toMatchObject({ type: 'sketch' });
    expect((doc.project.objects.sk_1 as { curveIds: string[] }).curveIds).toHaveLength(2);
    expect(JSON.stringify(parseDocument(serializeDocument(doc)).project)).toBe(JSON.stringify(doc.project));
  });

  it('rejects invalid split positions without changing the document', () => {
    const state = curveDocument();
    install(state);
    act(() => useAppStore.setState({ activeSketchId: 'sk_1', selectedCurveIds: ['crv_1'] }));
    render(<App />);

    const field = screen.getByLabelText('Split position');
    const button = screen.getByRole('button', { name: 'Split curve' });
    for (const position of ['0', '1', '-0.1', '1.1', 'abc']) {
      const beforeDocument = useAppStore.getState().doc.project;
      const beforeCommands = useAppStore.getState().doc.commands.length;
      fireEvent.change(field, { target: { value: position } });
      fireEvent.click(button);

      expect(screen.getByText(/between 0 and 1/i)).toBeTruthy();
      expect(useAppStore.getState().doc.commands).toHaveLength(beforeCommands);
      expect(useAppStore.getState().doc.project).toEqual(beforeDocument);
    }
  });

  it('edits an existing relation value with one command and rejects invalid values', () => {
    install(relationDocument());
    render(<App />);

    const field = screen.getByLabelText('Offset distance for Offset from');
    fireEvent.change(field, { target: { value: '2.5' } });
    fireEvent.blur(field);

    let commands = useAppStore.getState().doc.commands;
    expect(commands[commands.length - 1].command).toMatchObject({
      type: 'relation.update',
      relationId: 'rel_1',
      changes: { distanceMm: 2.5 }
    });
    let doc = useAppStore.getState().doc;
    expect(doc.project.relations.rel_1).toMatchObject({ type: 'offsetFrom', distanceMm: 2.5 });
    expect(JSON.stringify(parseDocument(serializeDocument(doc)).project)).toBe(JSON.stringify(doc.project));

    const before = commands.length;
    fireEvent.change(field, { target: { value: '0' } });
    fireEvent.blur(field);
    commands = useAppStore.getState().doc.commands;
    expect(commands).toHaveLength(before);
    expect(useAppStore.getState().doc.project.relations.rel_1).toMatchObject({ distanceMm: 2.5 });
  });
});

describe('M1 — atomic numeric editing', () => {
  it('commits one curve edit as one command and rejects an invalid arc radius', () => {
    install(arcDocument());
    act(() => useAppStore.setState({ activeSketchId: 'sk_arc', selectedCurveIds: ['crv_arc'] }));
    render(<App />);

    const before = useAppStore.getState().doc.commands.length;
    const radius = screen.getByLabelText('Radius');
    fireEvent.change(radius, { target: { value: '12' } });
    fireEvent.blur(radius);

    let commands = useAppStore.getState().doc.commands;
    expect(commands).toHaveLength(before + 1);
    expect(commands[commands.length - 1].command).toMatchObject({
      type: 'curve.setSegments',
      segments: [{ curveId: 'crv_arc', segment: { type: 'arc', radiusMm: 12 } }]
    });
    expect(useAppStore.getState().doc.project.objects.sk_arc).toMatchObject({
      curves: { crv_arc: { segment: { radiusMm: 12 } } }
    });

    act(() => useAppStore.getState().undo());
    commands = useAppStore.getState().doc.commands;
    expect(commands).toHaveLength(before);
    expect(useAppStore.getState().doc.project.objects.sk_arc).toMatchObject({
      curves: { crv_arc: { segment: { radiusMm: 10 } } }
    });

    fireEvent.focus(radius);
    fireEvent.change(radius, { target: { value: '11' } });
    fireEvent.keyDown(radius, { key: 'Enter' });
    expect(useAppStore.getState().doc.commands).toHaveLength(before + 1);
    act(() => useAppStore.getState().undo());

    fireEvent.change(radius, { target: { value: '-1' } });
    fireEvent.blur(radius);
    expect(useAppStore.getState().doc.commands).toHaveLength(before);
    expect(useAppStore.getState().doc.project.objects.sk_arc).toMatchObject({
      curves: { crv_arc: { segment: { radiusMm: 10 } } }
    });
  });

  it('commits one component edit as one command and one undo', () => {
    install(stoneDocument());
    act(() => useAppStore.setState({ selectedCurveIds: ['cmp_stone'] }));
    render(<App />);

    const before = useAppStore.getState().doc.commands.length;
    const width = screen.getByLabelText('Width');
    fireEvent.change(width, { target: { value: '10' } });
    fireEvent.blur(width);

    let commands = useAppStore.getState().doc.commands;
    expect(commands).toHaveLength(before + 1);
    expect(commands[commands.length - 1].command).toMatchObject({
      type: 'component.update',
      changes: { kind: 'stone', widthMm: 10 }
    });

    act(() => useAppStore.getState().undo());
    commands = useAppStore.getState().doc.commands;
    expect(commands).toHaveLength(before);
    expect(useAppStore.getState().doc.project.objects.cmp_stone).toMatchObject({ widthMm: 8 });

    fireEvent.focus(width);
    fireEvent.change(width, { target: { value: '11' } });
    fireEvent.keyDown(width, { key: 'Enter' });
    expect(useAppStore.getState().doc.commands).toHaveLength(before + 1);
    act(() => useAppStore.getState().undo());

    fireEvent.change(width, { target: { value: '-1' } });
    fireEvent.blur(width);
    expect(useAppStore.getState().doc.commands).toHaveLength(before);
    expect(useAppStore.getState().doc.project.objects.cmp_stone).toMatchObject({ widthMm: 8 });
  });

  it('saves project settings as one updateSettings command and one undo', () => {
    render(<App />);
    const before = useAppStore.getState().doc.commands.length;
    fireEvent.click(screen.getByRole('button', { name: /File menu/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Project settings…' }));

    const dialog = within(screen.getByRole('dialog', { name: 'Project settings' }));
    fireEvent.change(dialog.getByLabelText('Project name'), { target: { value: 'Renamed project' } });
    fireEvent.change(dialog.getByLabelText('Modelling tolerance (mm)'), { target: { value: '0.2' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Save settings' }));

    const commands = useAppStore.getState().doc.commands;
    expect(commands).toHaveLength(before + 1);
    expect(commands[commands.length - 1].command).toMatchObject({
      type: 'project.updateSettings',
      name: 'Renamed project',
      tolerances: { modellingMm: 0.2 }
    });

    act(() => useAppStore.getState().undo());
    expect(useAppStore.getState().doc.commands).toHaveLength(before);
    expect(useAppStore.getState().doc.project.name).toBe('M1 functional core');

    fireEvent.click(screen.getByRole('button', { name: /File menu/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Project settings…' }));
    const invalid = within(screen.getByRole('dialog', { name: 'Project settings' }));
    fireEvent.change(invalid.getByLabelText('Modelling tolerance (mm)'), { target: { value: '0' } });
    fireEvent.click(invalid.getByRole('button', { name: 'Save settings' }));
    expect(useAppStore.getState().doc.commands).toHaveLength(before);
    expect(useAppStore.getState().doc.project.tolerances.modellingMm).toBe(0.01);
  });
});

describe('M1 — workspace overlay containment', () => {
  it('mounts the wide assistant inside the workspace host with protected names', () => {
    render(<App />);
    const workspace = document.querySelector('.workspace') as HTMLElement;
    const host = workspace.querySelector('#workspace-overlay-host') as HTMLElement;
    expect(host).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Assistant' }));
    fireEvent.click(screen.getByLabelText('Open the assistant wide'));
    const dialog = screen.getByRole('dialog', { name: 'Bench assistant' });
    expect(dialog.closest('#workspace-overlay-host')).toBe(host);
    expect(screen.getByLabelText('Close the wide assistant')).toBeTruthy();
  });
});

describe('M4 — maker-flow closure', () => {
  it('creates a strand from the selection as one command and one undo', () => {
    const state = curveDocument();
    install(state);
    const sourceSketch = state.project.objects.sk_1;
    if (!sourceSketch || sourceSketch.type !== 'sketch') throw new Error('Expected the source sketch');
    const curves = projectCurves([sourceSketch]);
    const before = useAppStore.getState().doc.commands.length;

    expect(makeStrandFromSelection(
      (command) => useAppStore.getState().dispatchCommand(command),
      state.project.id,
      curves,
      'Pair'
    )).toBe(true);

    const doc = useAppStore.getState().doc;
    expect(doc.commands).toHaveLength(before + 1);
    expect(doc.commands[before].command.type).toBe('strand.fromSelection');
    expect(Object.values(doc.project.objects).filter((object) => object.type === 'strand')).toHaveLength(1);
    expect(Object.values(doc.project.objects).filter((object) => object.type === 'sketch')).toHaveLength(2);
    expect(parseDocument(serializeDocument(doc)).project).toEqual(doc.project);

    act(() => useAppStore.getState().undo());
    expect(useAppStore.getState().doc.commands).toHaveLength(before);
    expect(Object.values(useAppStore.getState().doc.project.objects).some((object) => object.type === 'strand')).toBe(false);
  });

  it('rejects an invalid atomic strand without leaving partial project state', () => {
    const project = curveDocument().project;
    const before = JSON.stringify(project);
    const command: Command = {
      type: 'strand.fromSelection',
      projectId: project.id,
      sketchId: 'sk_atomic',
      sketchFeatureId: 'feat_sk_atomic',
      strandId: 'str_atomic',
      strandFeatureId: 'feat_str_atomic',
      curves: [
        { curveId: 'crv_atomic_1', kind: 'line', segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 1, y: 0 } } },
        { curveId: 'crv_atomic_2', kind: 'line', segment: { type: 'line', start: { x: Number.NaN, y: 0 }, end: { x: 1, y: 0 } } }
      ],
      at: AT
    };

    expect(() => applyCommand(project, command)).toThrow(/finite/);
    expect(JSON.stringify(project)).toBe(before);
    expect(project.objects.sk_atomic).toBeUndefined();
    expect(project.objects.str_atomic).toBeUndefined();
  });

  it('shows the selected feature label after a persisted Bench release', () => {
    const state = releaseReadyCurveDocument();
    install(state);
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Bench menu/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Release…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Set release label' }));
    fireEvent.change(dialog.getByLabelText('Release label'), { target: { value: 'ManufacturingValidated' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Set release label' }));

    const doc = useAppStore.getState().doc;
    expect(doc.project.features.feat_sk_1.confidence).toBe('ManufacturingValidated');
    expect(useAppStore.getState().selectedCurveIds).toContain('sk_1');
    expect(document.querySelector('.preview-badge')?.textContent).toBe('ManufacturingValidated');
    expect(document.querySelector('.preview-badge')?.getAttribute('data-release-label')).toBe('ManufacturingValidated');
    expect(parseDocument(serializeDocument(doc)).project.features.feat_sk_1.confidence).toBe('ManufacturingValidated');
  });

  it('shows severity-coded save state and actionable empty states', () => {
    render(<App />);
    const footer = document.querySelector('.footer-status');
    const save = document.querySelector('.save-status');
    const autosave = document.querySelector('.autosave-status');
    expect(footer?.getAttribute('data-severity')).toBe('neutral');
    expect(save?.getAttribute('data-state')).toBe('saved');
    expect(autosave?.getAttribute('data-save-state')).toBe('saved');
    expect(screen.getByText(/No parameters yet\. Open Edit/)).toBeTruthy();
    expect(screen.getByText(/No sketches yet\. Use Create/)).toBeTruthy();

    act(() => useAppStore.setState({ status: 'Could not save: storage unavailable' }));
    expect(document.querySelector('.footer-status')?.getAttribute('data-severity')).toBe('danger');

    fireEvent.click(screen.getByRole('tab', { name: 'Library' }));
    fireEvent.change(screen.getByTestId('library-search'), { target: { value: 'no-such-library-entry' } });
    expect(screen.getByText(/Nothing matches\. Clear the search/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getAllByTestId('library-entry').length).toBeGreaterThan(0);
  });

  it('lists assistant actions in plain language without removing command execution', async () => {
    const listed = await runAssistantTool('list_commands', {}, {
      runCommand: () => ({ ok: true, message: '' }),
      context: () => ''
    });
    expect(listed.ok).toBe(true);
    expect(listed.content).toContain('Create a strand from the selection');
    const rawGrammar = /\bsketch\s+(?:["']|<\w+>)|\bcircle\s+-?\d+\s+-?\d+\s+-?\d+|\brun\s*:|\b(?:command|cmd)\s*(?:palette|dock|line)\b/i;
    expect(listed.content).not.toMatch(/sketch <name>|curve split <curveId>/);
    expect(listed.content).not.toMatch(rawGrammar);
    const prompt = buildSystemPrompt('', '');
    expect(prompt).not.toContain('Name every command');
    expect(prompt).not.toMatch(rawGrammar);

    const ran: string[] = [];
    const executed = await runAssistantTool('run_command', { command: 'sketch Earring' }, {
      runCommand: (command) => {
        ran.push(command);
        return { ok: true, message: 'done' };
      },
      context: () => ''
    });
    expect(executed.ok).toBe(true);
    expect(ran).toEqual(['sketch Earring']);
  });
});
