import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { App } from '../src/app/App';
import { importDocumentJson, useAppStore } from '../src/app/store';
import { useAssistantStore } from '../src/app/assistantStore';
import { AUTOSAVE_KEY } from '../src/document/autosave';
import { createDocument, type DocumentState } from '../src/document/store';
import type { SketchObject } from '../src/domain/objects';

vi.mock('../src/app/startup', () => ({
  isLibraryHydrated: () => true,
  startApplicationWarmup: vi.fn(() => Promise.resolve())
}));

vi.mock('../src/geometry/occKernel', () => ({
  createOccKernelIfAvailable: vi.fn(async () => null)
}));

vi.mock('../src/app/SketchView', async () => {
  const { createElement } = await import('react');
  return { SketchView: () => createElement('div', { 'data-testid': 'sketch-view' }) };
});

vi.mock('../src/app/panels/weavePanel', () => ({
  weavePanel: { id: 'weave', region: 'inspector', order: 10, render: () => null }
}));

vi.mock('../src/app/panels/assistantPanel', () => ({
  assistantPanel: { id: 'assistant', region: 'inspector', order: 40, render: () => null }
}));

vi.mock('../src/app/panels/componentPanel', () => ({
  componentPanel: { id: 'components', region: 'inspector', order: 20, render: () => null }
}));

vi.mock('../src/app/panels/designHealthPanel', () => ({
  designHealthPanel: { id: 'design-health', region: 'sidebar', order: 10, render: () => null }
}));

vi.mock('../src/app/panels/groupPanel', () => ({
  groupPanel: { id: 'groups', region: 'sidebar', order: 20, render: () => null }
}));

vi.mock('../src/app/panels/jigPanel', () => ({
  jigPanel: { id: 'jig', region: 'sidebar', order: 30, render: () => null }
}));

vi.mock('../src/app/panels/libraryPanel', () => ({
  libraryPanel: { id: 'library', region: 'sidebar', order: 40, render: () => null }
}));

vi.mock('../src/app/DesktopUpdateStatus', () => ({
  DesktopUpdateStatus: () => null
}));

vi.mock('../src/export/manifest', () => ({
  createExportManifest: () => ({ id: 'manifest_test', format: 'test', fileName: 'test', createdAt: '2026-12-16T00:00:00.000Z', items: [] })
}));

vi.mock('../src/export/svg', () => ({
  svgDocumentForProject: () => '',
  projectJigs: () => [],
  svgJigSheet: () => ''
}));

vi.mock('../src/export/cutList', () => ({ cutListHtml: () => '' }));
vi.mock('../src/export/assemblyChecklist', () => ({ assemblyChecklistHtml: () => '' }));
vi.mock('../src/export/dxf', () => ({ dxfFromProject: () => '' }));
vi.mock('../src/export/interchange', () => ({
  csvJigSchedule: () => '',
  csvWeaveCutList: () => '',
  stlAsciiFromProject: () => '',
  stepAp242Bytes: async () => new Uint8Array()
}));

const RAW_COMMAND_SYNTAX = [
  'product.generate',
  'curve.setSegments',
  'relation.add',
  'relation.update',
  'material.batch.add',
  'calibration.add',
  'fixture.add',
  'calibration.measurement.add',
  'physicalTest.specimen.add',
  'physicalTest.result.record',
  'feature.setReleaseLabel'
];

const AT = '2026-12-16T00:00:00.000Z';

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

function assertNoRawCommandSyntax(): void {
  const text = document.body.textContent ?? '';
  for (const syntax of RAW_COMMAND_SYNTAX) expect(text).not.toContain(syntax);
}

function undo(): void {
  act(() => useAppStore.getState().undo());
}

function redo(): void {
  act(() => useAppStore.getState().redo());
}

function createPendant(name = 'Release pendant'): void {
  fireEvent.click(screen.getByRole('button', { name: /Create menu/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Pendant…' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Create pendant' }));
  fireEvent.change(dialog.getByLabelText('Pendant name (optional)'), { target: { value: name } });
  fireEvent.click(dialog.getByRole('button', { name: 'Create pendant' }));
}

function installPendantForSetup(name = 'Release pendant'): string {
  const projectId = useAppStore.getState().doc.project.id;
  act(() => {
    expect(useAppStore.getState().dispatchCommand({
      type: 'product.generate',
      projectId,
      kind: 'pendant',
      name,
      params: { width: 30, height: 40, bail: 6, corner: 5, wire: 0.8 },
      jig: false,
      at: AT
    })).toBe(true);
  });
  const featureId = Object.keys(useAppStore.getState().doc.project.features)[0];
  expect(featureId).toBeTruthy();
  return featureId;
}

function installAcceptedEvidence(featureId: string): void {
  const projectId = useAppStore.getState().doc.project.id;
  act(() => {
    expect(useAppStore.getState().dispatchCommand({
      type: 'material.batch.add',
      projectId,
      batchId: 'mat_journey',
      batch: {
        supplier: 'Bench Supply',
        productName: 'Silver wire',
        lot: 'LOT-7',
        alloy: 'silver',
        temper: 'half-hard',
        surface: 'bare',
        nominalDiameterMm: 0.8,
        measuredDiameterMm: 0.8
      },
      at: AT
    })).toBe(true);
    expect(useAppStore.getState().dispatchCommand({
      type: 'physicalTest.specimen.add',
      projectId,
      specimenId: 'spc_journey',
      specimen: {
        description: 'Release witness',
        materialBatchId: 'mat_journey',
        featureId,
        createdAt: AT
      },
      at: AT
    })).toBe(true);
    expect(useAppStore.getState().dispatchCommand({
      type: 'physicalTest.result.record',
      projectId,
      specimenId: 'spc_journey',
      measuredValue: 1,
      unit: 'mm',
      accepted: true,
      at: AT
    })).toBe(true);
  });
}

function productSketch(): SketchObject {
  const sketch = Object.values(useAppStore.getState().doc.project.objects).find(
    (object): object is SketchObject => object.type === 'sketch' && object.curveIds.length === 9
  );
  expect(sketch).toBeTruthy();
  return sketch as SketchObject;
}

function selectCurve(curveId: string, additive = false): void {
  const sketch = productSketch();
  const curve = sketch.curves[curveId];
  fireEvent.click(screen.getByRole('button', { name: `${curve.kind} ${curveId.slice(-6)}` }), { shiftKey: additive });
}

function curveRadius(curveId: string): number {
  const segment = productSketch().curves[curveId].segment;
  expect(segment.type).toBe('arc');
  return segment.type === 'arc' ? segment.radiusMm : Number.NaN;
}

function onlyRelation(): { id: string; distanceMm: number } {
  const relations = Object.values(useAppStore.getState().doc.project.relations);
  expect(relations).toHaveLength(1);
  const relation = relations[0];
  expect(relation.type).toBe('offsetFrom');
  return relation.type === 'offsetFrom'
    ? { id: relation.id, distanceMm: relation.distanceMm }
    : { id: relation.id, distanceMm: Number.NaN };
}

function openBenchAction(label: string, dialogName: string): HTMLElement {
  fireEvent.click(screen.getByRole('tab', { name: 'Bench' }));
  fireEvent.click(screen.getByRole('button', { name: label }));
  return screen.getByRole('dialog', { name: dialogName });
}

beforeEach(() => {
  cleanup();
  window.localStorage.clear();
  install(createDocument('koko App journey'));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('koko App journey', () => {
  it('creates one piece and commits one numeric curve edit per undo step', () => {
    render(<App />);

    createPendant();
    expect(useAppStore.getState().doc.commands).toHaveLength(1);
    expect(useAppStore.getState().doc.commands[0].command.type).toBe('product.generate');
    expect(useAppStore.getState().future).toHaveLength(0);
    assertNoRawCommandSyntax();

    undo();
    expect(useAppStore.getState().doc.commands).toHaveLength(0);
    expect(useAppStore.getState().future).toHaveLength(1);

    redo();
    expect(useAppStore.getState().doc.commands).toHaveLength(1);
    expect(useAppStore.getState().future).toHaveLength(0);

    const sketch = productSketch();
    const arcId = sketch.curveIds.find((curveId) => sketch.curves[curveId].kind === 'arc');
    expect(arcId).toBeTruthy();
    selectCurve(arcId as string);
    const radius = screen.getByLabelText('Radius');
    fireEvent.change(radius, { target: { value: '6.5' } });
    fireEvent.blur(radius);
    expect(useAppStore.getState().doc.commands).toHaveLength(2);
    expect(useAppStore.getState().doc.commands[1].command.type).toBe('curve.setSegments');
    expect(curveRadius(arcId as string)).toBe(6.5);

    undo();
    expect(useAppStore.getState().doc.commands).toHaveLength(1);
    expect(curveRadius(arcId as string)).toBe(5);

    redo();
    expect(curveRadius(arcId as string)).toBe(6.5);
    assertNoRawCommandSyntax();
  });

  it('commits one relation edit, undoes and redoes it, then restores the saved document', () => {
    installPendantForSetup();
    const app = render(<App />);
    const sketch = productSketch();
    const lineIds = sketch.curveIds.filter((curveId) => sketch.curves[curveId].kind === 'line');
    selectCurve(lineIds[0]);
    selectCurve(lineIds[1], true);
    fireEvent.change(screen.getByLabelText('Offset distance'), { target: { value: '1.5' } });
    fireEvent.click(screen.getByTestId('relation-offset'));
    expect(useAppStore.getState().doc.commands).toHaveLength(2);
    expect(useAppStore.getState().doc.commands[1].command.type).toBe('relation.add');
    expect(onlyRelation().distanceMm).toBe(1.5);

    const relationDistance = screen.getByLabelText('Offset distance for Offset from');
    fireEvent.change(relationDistance, { target: { value: '2.25' } });
    fireEvent.blur(relationDistance);
    expect(useAppStore.getState().doc.commands).toHaveLength(3);
    expect(useAppStore.getState().doc.commands[2].command.type).toBe('relation.update');
    expect(onlyRelation().distanceMm).toBe(2.25);

    const beforeUndo = useAppStore.getState().doc;
    undo();
    expect(useAppStore.getState().doc.commands).toHaveLength(2);
    expect(onlyRelation().distanceMm).toBe(1.5);

    redo();
    expect(useAppStore.getState().doc).toEqual(beforeUndo);
    expect(onlyRelation().distanceMm).toBe(2.25);
    assertNoRawCommandSyntax();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(document.querySelector('.save-status')?.textContent).toBe('Saved');
    expect(document.querySelector('.autosave-status')?.textContent).toBe('Autosave on');
    const saved = window.localStorage.getItem(AUTOSAVE_KEY);
    expect(saved).toBeTruthy();

    const savedDocument = JSON.parse(saved as string) as DocumentState;
    expect(savedDocument.commands).toHaveLength(3);
    expect(savedDocument.project.relations[onlyRelation().id].type).toBe('offsetFrom');

    app.unmount();
    act(() => {
      expect(importDocumentJson(saved as string)).toBe(true);
    });
    render(<App />);
    expect(useAppStore.getState().doc.commands).toHaveLength(3);
    expect(useAppStore.getState().doc.project.id).toBe(savedDocument.project.id);
    expect(onlyRelation().distanceMm).toBe(2.25);
    expect(document.querySelector('.save-status')?.textContent).toBe('Saved');
    expect(document.querySelector('.autosave-status')?.textContent).toBe('Autosave on');
    assertNoRawCommandSyntax();
  });

  it('exports the production document payload and reopens the same project', async () => {
    installPendantForSetup();
    render(<App />);
    const projectId = useAppStore.getState().doc.project.id;

    const urlApi = URL as unknown as Record<string, unknown>;
    const priorCreateObjectUrl = urlApi.createObjectURL;
    const priorRevokeObjectUrl = urlApi.revokeObjectURL;
    const priorAnchorClick = HTMLAnchorElement.prototype.click;
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:koko-journey');
    const revokeObjectURL = vi.fn();
    urlApi.createObjectURL = createObjectURL;
    urlApi.revokeObjectURL = revokeObjectURL;
    HTMLAnchorElement.prototype.click = vi.fn();
    try {
      fireEvent.click(screen.getByRole('button', { name: /File menu/i }));
      fireEvent.click(screen.getByRole('button', { name: 'Export project JSON' }));
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const exportedBlob = createObjectURL.mock.calls[0][0] as Blob;
      const exportedText = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(exportedBlob);
      });
      const exported = JSON.parse(exportedText) as DocumentState;
      expect(exported.project.id).toBe(projectId);
      expect(exported.commands).toHaveLength(1);
      expect(exported.commands[0].command.type).toBe('product.generate');
      expect(Object.values(exported.project.features).every((feature) => feature.confidence === 'Preview')).toBe(true);

      const exportedProject = exported.project;
      act(() => {
        expect(importDocumentJson(exportedText)).toBe(true);
      });
      expect(useAppStore.getState().doc.project).toEqual(exportedProject);
    } finally {
      HTMLAnchorElement.prototype.click = priorAnchorClick;
      if (priorCreateObjectUrl) urlApi.createObjectURL = priorCreateObjectUrl;
      else delete urlApi.createObjectURL;
      if (priorRevokeObjectUrl) urlApi.revokeObjectURL = priorRevokeObjectUrl;
      else delete urlApi.revokeObjectURL;
    }

    assertNoRawCommandSyntax();
  });

  it('refuses ManufacturingValidated before physical evidence and keeps Preview', async () => {
    const featureId = installPendantForSetup();
    render(<App />);

    const release = within(openBenchAction('Release', 'Set release label'));
    fireEvent.change(release.getByLabelText('Release label'), { target: { value: 'ManufacturingValidated' } });
    fireEvent.click(release.getByRole('button', { name: 'Set release label' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ManufacturingValidated requires an accepted physical test result for the feature or its material batch'
    );
    expect(useAppStore.getState().doc.commands).toHaveLength(1);
    expect(useAppStore.getState().doc.project.features[featureId].confidence).toBe('Preview');
    expect(document.querySelector('.preview-badge')?.textContent).toBe('Preview');
    assertNoRawCommandSyntax();
  });

  it('records the complete bench evidence chain through the real forms', () => {
    const featureId = installPendantForSetup();
    render(<App />);

    let dialog = within(openBenchAction('Add material', 'Add material batch'));
    fireEvent.change(dialog.getByLabelText('Supplier'), { target: { value: 'Bench Supply' } });
    fireEvent.change(dialog.getByLabelText('Product name'), { target: { value: 'Silver wire' } });
    fireEvent.change(dialog.getByLabelText('Lot / batch'), { target: { value: 'LOT-7' } });
    fireEvent.change(dialog.getByLabelText('Temper'), { target: { value: 'half-hard' } });
    fireEvent.change(dialog.getByLabelText('Measured diameter (mm)'), { target: { value: '0.8' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Add material batch' }));

    dialog = within(openBenchAction('Add set', 'Add calibration set'));
    fireEvent.change(dialog.getByLabelText('Material family'), { target: { value: 'silver' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Add calibration set' }));

    dialog = within(openBenchAction('Add fixture', 'Add calibration fixture'));
    fireEvent.change(dialog.getByLabelText('Fixture name'), { target: { value: 'Mandrel set' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Add fixture' }));

    const calibrationId = Object.keys(useAppStore.getState().doc.project.calibrations)[0];
    dialog = within(openBenchAction('Add measurement', 'Add calibration measurement'));
    fireEvent.change(dialog.getByLabelText('Calibration set'), { target: { value: calibrationId } });
    fireEvent.change(dialog.getByLabelText('Operator'), { target: { value: 'Maker' } });
    fireEvent.change(dialog.getByLabelText('Specimen identifier'), { target: { value: 'SPEC-7' } });
    fireEvent.change(dialog.getByLabelText('Method'), { target: { value: 'Mandrel wrap and unload' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Add measurement' }));

    dialog = within(openBenchAction('Add specimen', 'Add physical specimen'));
    fireEvent.change(dialog.getByLabelText('Description'), { target: { value: 'Release witness' } });
    fireEvent.change(dialog.getByLabelText('Feature'), { target: { value: featureId } });
    fireEvent.click(dialog.getByRole('button', { name: 'Add specimen' }));

    dialog = within(openBenchAction('Record result', 'Record physical result'));
    fireEvent.change(dialog.getByLabelText('Measured value'), { target: { value: '1' } });
    fireEvent.change(dialog.getByLabelText('Decision'), { target: { value: 'accepted' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Record result' }));

    const commands = useAppStore.getState().doc.commands.map((envelope) => envelope.command.type);
    expect(commands).toEqual([
      'product.generate',
      'material.batch.add',
      'calibration.add',
      'fixture.add',
      'calibration.measurement.add',
      'physicalTest.specimen.add',
      'physicalTest.result.record'
    ]);
    const results = Object.values(useAppStore.getState().doc.project.testResults);
    expect(results).toHaveLength(1);
    expect(results[0].accepted).toBe(true);
    expect(useAppStore.getState().doc.project.features[featureId].confidence).toBe('Preview');
    assertNoRawCommandSyntax();
  });

  it('promotes the evidenced feature and persists the ManufacturingValidated header label', () => {
    const featureId = installPendantForSetup();
    installAcceptedEvidence(featureId);
    render(<App />);

    const release = within(openBenchAction('Release', 'Set release label'));
    fireEvent.change(release.getByLabelText('Feature'), { target: { value: featureId } });
    fireEvent.change(release.getByLabelText('Release label'), { target: { value: 'ManufacturingValidated' } });
    fireEvent.click(release.getByRole('button', { name: 'Set release label' }));

    expect(useAppStore.getState().doc.project.features[featureId].confidence).toBe('ManufacturingValidated');
    expect(document.querySelector('.preview-badge')?.textContent).toBe('ManufacturingValidated');
    expect(document.querySelector('.preview-badge')?.getAttribute('data-release-label')).toBe('ManufacturingValidated');
    assertNoRawCommandSyntax();
  });
});
