import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { weavePanel } from '../src/app/panels/weavePanel';
import { buildShapeWeave } from '../src/features/weave/engine/shapeWeaveFactory';
import { outlineFromShape } from '../src/app/shapeOutline';
import { useAppStore } from '../src/app/store';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';
import { createDocument, dispatch } from '../src/document/store';
import { initFeatures } from '../src/platform/features';

vi.mock('../src/features/weave/engine/shapeWeaveFactory', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/features/weave/engine/shapeWeaveFactory')>();
  return { ...actual, buildShapeWeave: vi.fn(actual.buildShapeWeave) };
});

const SIZE = { width: 800, height: 600 };
const AT = '2026-12-08T00:00:00.000Z';
const RECTANGLE_CORNERS = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 30 },
  { x: 0, y: 30 }
];
const CONCAVE_CORNERS = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 10 },
  { x: 25, y: 10 },
  { x: 25, y: 20 },
  { x: 40, y: 20 },
  { x: 40, y: 30 },
  { x: 0, y: 30 }
];

function resetStoreWithShape() {
  const doc = createDocument('Woven shape UI');
  let state = doc;
  const projectId = doc.project.id;
  // This fixture keeps the legacy plain outline recipe so the station-editing
  // expectations stay valid; M5 changes only new creations to the canonical fill/twill2 path.
  state = dispatch(state, {
    type: 'weave.generate',
    projectId,
    version: 2,
    technique: 'shape',
    weaveId: 'wv_shape',
    featureId: 'feat_shape',
    name: 'Woven shape',
    widthMm: 0,
    heightMm: 0,
    warpCount: 3,
    weftCount: 8,
    wireDiameterMm: 1,
    baseWireMm: 1,
    weaveWireMm: 0.8,
    pattern: 'plain',
    layout: 'outline',
    at: AT
  });
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: [],
      tool: 'select',
      view: { ...DEFAULT_VIEW },
      canvasSize: { ...SIZE },
      activeSketchId: undefined,
      status: 'Ready',
      viewMode: '3d',
      weaveContentsId: null,
      selectedWeaveId: null,
      selectedStrandId: null,
      gizmoMode: 'translate'
    });
  });
  return state;
}

function resetStoreWithSelection(corners = RECTANGLE_CORNERS) {
  let state = createDocument('Woven shape selection UI');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'sketch.add',
    projectId,
    sketchId: 'sk_selection',
    name: 'Drawn shape',
    at: AT
  });
  for (let index = 0; index < corners.length; index++) {
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId: 'sk_selection',
      curveId: `c${index}`,
      kind: 'line',
      closed: false,
      segment: {
        type: 'line',
        start: corners[index],
        end: corners[(index + 1) % corners.length]
      },
      at: AT
    });
  }
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: corners.map((_, index) => `c${index}`),
      tool: 'select',
      view: { ...DEFAULT_VIEW },
      canvasSize: { ...SIZE },
      activeSketchId: 'sk_selection',
      status: 'Ready',
      viewMode: '2d',
      weaveContentsId: null,
      selectedWeaveId: null,
      selectedStrandId: null,
      gizmoMode: 'translate'
    });
  });
  return state;
}

function resetStoreWithFilledShape() {
  const doc = createDocument('Woven filled shape UI');
  let state = doc;
  const projectId = doc.project.id;
  state = dispatch(state, {
    type: 'weave.generate',
    projectId,
    version: 2,
    technique: 'shape',
    weaveId: 'wv_fill',
    featureId: 'feat_fill',
    name: 'Filled shape',
    widthMm: 0,
    heightMm: 0,
    warpCount: 15,
    weftCount: 20,
    wireDiameterMm: 1,
    baseWireMm: 1,
    weaveWireMm: 0.8,
    pattern: 'twill2',
    layout: 'fill',
    outline: outlineFromShape('rect', { cx: 0, cy: 0, w: 40, h: 30 }),
    at: AT
  });
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: [],
      tool: 'select',
      view: { ...DEFAULT_VIEW },
      canvasSize: { ...SIZE },
      activeSketchId: undefined,
      status: 'Ready',
      viewMode: '3d',
      weaveContentsId: null,
      selectedWeaveId: 'wv_fill',
      selectedStrandId: null,
      gizmoMode: 'translate'
    });
  });
  return state;
}

function resetStoreWithOutlineShapeSelection() {
  let state = resetStoreWithSelection();
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'weave.convert',
    projectId,
    sourceSketchId: 'sk_selection',
    curveIds: ['c0', 'c1', 'c2', 'c3'],
    weaveId: 'wv_outline_shape',
    featureId: 'feat_outline_shape',
    name: 'Outlined shape',
    warpCount: 3,
    weftCount: 8,
    wireDiameterMm: 1,
    baseWireMm: 1,
    weaveWireMm: 0.8,
    pattern: 'twill2',
    layout: 'outline',
    at: AT
  });
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: ['c0', 'c1', 'c2', 'c3'],
      activeSketchId: 'sk_selection',
      selectedWeaveId: 'wv_outline_shape',
      weaveContentsId: null,
      selectedStrandId: null
    });
  });
  return state;
}

function panelContext(
  state: ReturnType<typeof resetStoreWithShape>,
  dispatchCommand: (command: any) => boolean = () => true,
  selectedIds: string[] = []
) {
  return {
    project: state.project,
    curves: [],
    components: [],
    selectedIds,
    dispatchCommand,
    findings: [],
    selectEntity: () => {},
    setSelection: () => {}
  };
}

beforeEach(() => cleanup());

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function openShapeForm() {
  const form = document.querySelector('[data-testid="weave-new"]') as HTMLDetailsElement;
  if (!form.open) fireEvent.click(screen.getByText('New weave'));
  const technique = screen.getAllByRole('combobox').find((element) =>
    (element as HTMLSelectElement).value === 'weave'
  ) as HTMLSelectElement;
  fireEvent.change(technique, { target: { value: 'shape' } });
}

describe('weave panel — the woven shape', () => {
  it('offers the woven shape with its own fields', () => {
    initFeatures();
    const state = resetStoreWithShape();
    render(weavePanel.render(panelContext(state)) as React.ReactElement);
    // The station strip shows one cell per station.
    const strip = screen.getByTestId('weave-station-strip');
    expect(strip).toBeTruthy();
    expect(screen.getByTestId('weave-station-0')).toBeTruthy();
    expect(screen.getByTestId('weave-station-7')).toBeTruthy();
    // The fields of the shape are there.
    expect((screen.getByTestId('weave-shape-base-wires') as HTMLInputElement).value).toBe('3');
    expect((screen.getByTestId('weave-shape-stations') as HTMLInputElement).value).toBe('8');
    expect((screen.getByTestId('weave-shape-mode') as HTMLSelectElement).value).toBe('threading');
  });

  it('commits one numeric edit as one command and one undo', () => {
    initFeatures();
    const state = resetStoreWithShape();
    render(weavePanel.render(panelContext(state, useAppStore.getState().dispatchCommand)) as React.ReactElement);

    const before = useAppStore.getState().doc.commands.length;
    const input = screen.getByTestId('weave-shape-base-wires') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '4' } });
    expect(useAppStore.getState().doc.commands.length).toBe(before);

    fireEvent.blur(input);
    expect(useAppStore.getState().doc.commands.length).toBe(before + 1);
    const command = useAppStore.getState().doc.commands.at(-1)?.command;
    expect(command).toMatchObject({ type: 'weave.setParam', changes: { endCount: 4 } });

    act(() => useAppStore.getState().undo());
    expect(useAppStore.getState().doc.commands.length).toBe(before);
  });

  it('leaves the document unchanged when a numeric edit is invalid', () => {
    initFeatures();
    const state = resetStoreWithShape();
    render(weavePanel.render(panelContext(state, useAppStore.getState().dispatchCommand)) as React.ReactElement);

    const before = useAppStore.getState().doc.commands.length;
    const input = screen.getByTestId('weave-shape-base-wires') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);

    expect(useAppStore.getState().doc.commands.length).toBe(before);
    expect(input.value).toBe('3');
  });

  it('switches a station off when it is clicked', () => {
    initFeatures();
    const state = resetStoreWithShape();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    fireEvent.click(screen.getByTestId('weave-station-2'));
    const command = commands.at(-1);
    expect(command.type).toBe('weave.setOverride');
    expect(command.patch).toEqual({ kind: 'setStation', station: 2, enabled: false });
  });

  it('paints a run of stations with a shift-click', () => {
    initFeatures();
    const state = resetStoreWithShape();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    fireEvent.click(screen.getByTestId('weave-station-1'));
    commands.length = 0;
    fireEvent.click(screen.getByTestId('weave-station-4'), { shiftKey: true });
    const stations = commands.map((command) => command.patch.station).sort((a: number, b: number) => a - b);
    expect(stations).toEqual([1, 2, 3, 4]);
  });

  it('paints a run of stations with a drag', () => {
    initFeatures();
    const state = resetStoreWithShape();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    const strip = screen.getByTestId('weave-station-strip');
    fireEvent.pointerDown(screen.getByTestId('weave-station-2'), { buttons: 1 });
    fireEvent.pointerMove(screen.getByTestId('weave-station-3'), { buttons: 1 });
    fireEvent.pointerMove(screen.getByTestId('weave-station-5'), { buttons: 1 });
    fireEvent.pointerUp(strip, { buttons: 0 });
    const stations = commands.map((command) => command.patch.station);
    expect(stations).toEqual([2, 3, 5]);
    // Every station of the drag gets the same state.
    const states = commands.map((command) => command.patch.enabled);
    expect(new Set(states).size).toBe(1);
  });

  it('switches the crossing from threading to crossing', () => {
    initFeatures();
    const state = resetStoreWithShape();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    fireEvent.change(screen.getByTestId('weave-shape-mode'), { target: { value: 'crossing' } });
    const command = commands.at(-1);
    expect(command.type).toBe('weave.setParam');
    expect(command.changes.shapeMode).toBe('crossing');
  });

  it('turns a cell of the interlacement over', () => {
    initFeatures();
    const state = resetStoreWithShape();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    // The last drawdown is the one of the piece on screen; the first belongs
    // to the creation form.
    const grids = screen.getAllByTestId('weave-draft-preview');
    const cells = grids[grids.length - 1].querySelectorAll('rect');
    expect(cells.length).toBe(24);
    fireEvent.click(cells[5]);
    const command = commands.at(-1);
    expect(command.type).toBe('weave.setOverride');
    expect(command.patch.kind).toBe('flipCell');
    expect(command.patch.pick).toBe(1);
    expect(command.patch.end).toBe(2);
  });

  it('puts a loop into one base wire', () => {    initFeatures();
    const state = resetStoreWithShape();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    const buttons = screen.getAllByTitle('Put a loop into this wire');
    expect(buttons.length).toBe(3);
    fireEvent.click(buttons[1]);
    const command = commands.at(-1);
    expect(command.patch.kind).toBe('shapeWire');
    expect(command.patch.op.end).toBe(1);
    expect(command.patch.op.kind).toBe('loop');
  });

  it('keeps the command sequence for a fixed editing script', () => {
    initFeatures();
    const state = resetStoreWithShape();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );

    fireEvent.click(screen.getByTestId('weave-station-1'));
    fireEvent.click(screen.getByTestId('weave-station-4'), { shiftKey: true });
    const baseWires = screen.getByTestId('weave-shape-base-wires') as HTMLInputElement;
    fireEvent.change(baseWires, { target: { value: '4' } });
    fireEvent.blur(baseWires);
    fireEvent.change(screen.getByTestId('weave-shape-mode'), { target: { value: 'crossing' } });
    const grids = screen.getAllByTestId('weave-draft-preview');
    const cells = grids[grids.length - 1].querySelectorAll('rect');
    fireEvent.click(cells[5]);

    expect(commands.map((command) => ({
      type: command.type,
      patch: command.patch,
      changes: command.changes
    }))).toEqual([
      { type: 'weave.setOverride', patch: { kind: 'setStation', station: 1, enabled: false }, changes: undefined },
      { type: 'weave.setOverride', patch: { kind: 'setStation', station: 1, enabled: false }, changes: undefined },
      { type: 'weave.setOverride', patch: { kind: 'setStation', station: 2, enabled: false }, changes: undefined },
      { type: 'weave.setOverride', patch: { kind: 'setStation', station: 3, enabled: false }, changes: undefined },
      { type: 'weave.setOverride', patch: { kind: 'setStation', station: 4, enabled: false }, changes: undefined },
      { type: 'weave.setParam', patch: undefined, changes: { endCount: 4 } },
      { type: 'weave.setParam', patch: undefined, changes: { shapeMode: 'crossing' } },
      { type: 'weave.setOverride', patch: { kind: 'flipCell', pick: 1, end: 2, state: 'U' }, changes: undefined }
    ]);
  });

  it('honours the selected pattern in a primitive shape preview and payload', () => {
    initFeatures();
    const state = resetStoreWithShape();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    openShapeForm();
    fireEvent.change(screen.getByTestId('weave-pattern'), { target: { value: 'plain' } });

    const previewCall = vi.mocked(buildShapeWeave).mock.calls.at(-1);
    expect(previewCall?.[1].pattern).toBe('plain');
    expect(vi.mocked(buildShapeWeave).mock.results.at(-1)?.value.recipe?.source).toMatchObject({
      kind: 'library',
      patternId: 'plain'
    });

    fireEvent.click(screen.getByText('Create woven shape'));
    expect(commands.at(-1)).toMatchObject({ type: 'weave.generate', technique: 'shape', pattern: 'plain' });
  });

  it('honours the selected pattern in a drawn shape preview and payload', () => {
    initFeatures();
    const state = resetStoreWithSelection();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(
          state,
          (command: any) => {
            commands.push(command);
            return true;
          },
          ['c0', 'c1', 'c2', 'c3']
        )
      ) as React.ReactElement
    );
    openShapeForm();
    fireEvent.change(screen.getByTestId('weave-pattern'), { target: { value: 'plain' } });
    fireEvent.change(screen.getByDisplayValue('circle'), { target: { value: 'selection' } });

    const previewCall = vi.mocked(buildShapeWeave).mock.calls.at(-1);
    expect(previewCall?.[1].pattern).toBe('plain');
    expect(vi.mocked(buildShapeWeave).mock.results.at(-1)?.value.recipe?.source).toMatchObject({
      kind: 'library',
      patternId: 'plain'
    });

    fireEvent.click(screen.getByText('Create woven shape'));
    expect(commands.at(-1)).toMatchObject({ type: 'weave.convert', pattern: 'plain' });
  });

  it('shows engine-derived fill counts and keeps count inputs for the outline', async () => {
    initFeatures();
    const state = resetStoreWithSelection();
    render(
      weavePanel.render(
        panelContext(state, () => true, ['c0', 'c1', 'c2', 'c3'])
      ) as React.ReactElement
    );
    openShapeForm();
    fireEvent.change(screen.getByDisplayValue('circle'), { target: { value: 'selection' } });

    expect(screen.queryByText('Base wires')).toBeNull();
    expect(screen.queryByText('Stations')).toBeNull();

    const baseWire = screen.getByText('Base Ø').closest('label')?.querySelector('input');
    const weaveWire = screen.getByText('Weave Ø').closest('label')?.querySelector('input');
    fireEvent.change(baseWire!, { target: { value: '1.2' } });
    fireEvent.change(weaveWire!, { target: { value: '1.2' } });

    // Derive the expectation from the engine itself, not from a fixture count:
    // the default fill spacing can change without this test drifting.
    const [params, options] = vi.mocked(buildShapeWeave).mock.calls.at(-1)!;
    const actual = await vi.importActual<typeof import('../src/features/weave/engine/shapeWeaveFactory')>(
      '../src/features/weave/engine/shapeWeaveFactory'
    );
    const engineWeave = actual.buildShapeWeave(params, options);
    const strands = engineWeave.strands ?? [];
    const baseWires = strands.filter((strand) => strand.role === 'base').length;
    const passes = strands.filter((strand) => strand.role === 'weft').length;
    expect(engineWeave.warpCount).toBe(baseWires);
    expect(engineWeave.weftCount).toBe(passes);
    expect(Object.keys(engineWeave.crossings)).toHaveLength(baseWires * passes);
    expect(screen.getByTestId('weave-shape-derived-counts').textContent).toBe(
      `${baseWires} base wires × ${passes} passes`
    );

    fireEvent.click(screen.getByTestId('weave-layout-outline'));
    expect(screen.getByText('Base wires')).toBeTruthy();
    expect(screen.getByText('Stations')).toBeTruthy();
  });

  it('shows a muted note when fill counts cannot be previewed', () => {
    initFeatures();
    const state = resetStoreWithSelection();
    render(weavePanel.render(panelContext(state)) as React.ReactElement);
    openShapeForm();
    fireEvent.change(screen.getByDisplayValue('circle'), { target: { value: 'selection' } });

    expect(screen.getByTestId('weave-shape-counts-unavailable').textContent).toContain(
      'Counts are unavailable'
    );
    expect(screen.queryByTestId('weave-shape-derived-counts')).toBeNull();
  });

  it('shows an inline error instead of a partial fill for a shape with a notch', () => {
    initFeatures();
    const state = resetStoreWithSelection(CONCAVE_CORNERS);
    const curveIds = CONCAVE_CORNERS.map((_, index) => `c${index}`);
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(
          state,
          (command: any) => {
            commands.push(command);
            return true;
          },
          curveIds
        )
      ) as React.ReactElement
    );
    openShapeForm();
    fireEvent.change(screen.getByDisplayValue('circle'), { target: { value: 'selection' } });

    const error = screen.getByTestId('weave-create-error');
    expect(error.textContent).toMatch(/wrap the outline/i);
    expect(screen.queryByTestId('weave-plan-preview')).toBeNull();
    expect(screen.queryByTestId('weave-shape-derived-counts')).toBeNull();
    expect(screen.getByTestId('weave-shape-counts-unavailable').textContent).toMatch(/wrap the outline/i);

    fireEvent.click(screen.getByText('Create woven shape'));
    expect(commands).toHaveLength(0);

    fireEvent.click(screen.getByTestId('weave-layout-outline'));
    expect(screen.queryByTestId('weave-create-error')).toBeNull();
    expect(screen.getByTestId('weave-plan-preview')).toBeTruthy();
  });

  it('creates a woven shape from the form', () => {
    initFeatures();
    const state = resetStoreWithShape();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    // Open the form and choose the woven shape.
    openShapeForm();
    fireEvent.click(screen.getByText('Create woven shape'));
    const command = commands.find((entry) => entry.type === 'weave.generate');
    expect(command).toBeTruthy();
    expect(command.technique).toBe('shape');
    expect(command.outline.segments.length).toBeGreaterThan(0);
    // M5 replaced the legacy plain preview/new-shape mismatch with the canonical
    // twill2 recipe and made fill the explicit default for new creations.
    expect(command.pattern).toBe('twill2');
    expect(command.layout).toBe('fill');
  });

  it('dispatches the chosen layout for primitive woven shapes', () => {
    initFeatures();
    const state = resetStoreWithShape();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    openShapeForm();

    expect((screen.getByTestId('weave-layout-fill') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByText('Create woven shape'));
    expect(commands.at(-1)).toMatchObject({ type: 'weave.generate', technique: 'shape', layout: 'fill' });

    fireEvent.click(screen.getByTestId('weave-layout-outline'));
    expect((screen.getByTestId('weave-layout-outline') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByText('Create woven shape'));
    expect(commands.at(-1)).toMatchObject({ type: 'weave.generate', technique: 'shape', layout: 'outline' });
  });

  it('converts the active sketch selection through the canonical command', () => {
    initFeatures();
    const state = resetStoreWithSelection();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(
          state,
          (command: any) => {
            commands.push(command);
            return true;
          },
          ['c0', 'c1', 'c2', 'c3']
        )
      ) as React.ReactElement
    );
    openShapeForm();
    fireEvent.change(screen.getByDisplayValue('circle'), { target: { value: 'selection' } });
    fireEvent.click(screen.getByText('Create woven shape'));

    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({
      type: 'weave.convert',
      projectId: state.project.id,
      sourceSketchId: 'sk_selection',
      curveIds: ['c0', 'c1', 'c2', 'c3'],
      name: 'Woven shape',
      layout: 'fill',
      pattern: 'twill2'
    });
    expect(commands[0].at).toBeTruthy();
  });

  it('builds the shape preview through the shared factory with creation parameters', () => {
    initFeatures();
    const state = resetStoreWithShape();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    openShapeForm();
    const previewParams = vi.mocked(buildShapeWeave).mock.calls.at(-1)?.[0];
    expect(previewParams).toBeTruthy();

    fireEvent.click(screen.getByText('Create woven shape'));
    const command = commands.at(-1);
    expect(previewParams).toMatchObject({
      technique: 'shape',
      layout: command.layout,
      endCount: command.warpCount,
      pickCount: command.weftCount,
      baseWireMm: command.baseWireMm,
      weaveWireMm: command.weaveWireMm,
      bendFactor: command.bendFactor,
      clearanceMm: command.clearanceMm,
      tailMm: command.tailMm,
      outline: command.outline,
      shapeSemanticsVersion: 2
    });
  });

  it('shows the store message when the conversion is rejected', () => {
    initFeatures();
    const state = resetStoreWithSelection();
    render(
      weavePanel.render(
        panelContext(
          state,
          () => {
            useAppStore.setState({ status: 'The selection is not one closed contour' });
            return false;
          },
          ['c0', 'c1', 'c2', 'c3']
        )
      ) as React.ReactElement
    );
    openShapeForm();
    fireEvent.change(screen.getByDisplayValue('circle'), { target: { value: 'selection' } });
    fireEvent.click(screen.getByText('Create woven shape'));

    expect(screen.getByTestId('weave-create-error').textContent).toContain('The selection is not one closed contour');
  });

  it('does not re-solve the fill preview for a parameter the fill ignores', () => {
    initFeatures();
    const state = resetStoreWithSelection();
    render(
      weavePanel.render(
        panelContext(state, () => true, ['c0', 'c1', 'c2', 'c3'])
      ) as React.ReactElement
    );
    openShapeForm();
    fireEvent.change(screen.getByDisplayValue('circle'), { target: { value: 'selection' } });

    const before = vi.mocked(buildShapeWeave).mock.calls.length;
    const tail = screen.getByText('Tail').closest('label')?.querySelector('input') as HTMLInputElement;
    fireEvent.change(tail, { target: { value: '9' } });
    fireEvent.blur(tail);
    expect(vi.mocked(buildShapeWeave).mock.calls.length).toBe(before);
  });

  it('marks the outline-only controls unavailable in fill mode', () => {
    initFeatures();
    const state = resetStoreWithFilledShape();
    render(weavePanel.render(panelContext(state)) as React.ReactElement);

    expect(screen.getByTestId('weave-stations-unavailable')).toHaveTextContent(
      /not available for a filled shape/i
    );
    expect(screen.queryByTestId('weave-station-0')).toBeNull();

    expect(screen.getAllByTitle('Put a loop into this wire')[0]).toBeDisabled();
    expect(screen.getAllByTitle('Ripple a stretch of this wire')[0]).toBeDisabled();
    expect(screen.getAllByTitle('Bend this wire into the curve you drew on the canvas')[0]).toBeDisabled();
    expect(screen.getByTestId('weave-shape-edits-unavailable')).toBeTruthy();

    act(() => {
      useAppStore.setState({ weaveContentsId: 'wv_fill', viewMode: '3d' });
    });
    const select = screen.getByDisplayValue('— pick a wire —') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: select.options[1].value } });
    expect(screen.getByTestId('weave-strand-move-z')).toBeDisabled();
    expect(screen.getByTestId('weave-strand-edits-unavailable')).toBeTruthy();
    expect(screen.getByTestId('weave-edit-contents')).toBeDisabled();
    expect(screen.getByTestId('weave-add-drawn')).toBeDisabled();
  });

  it('keeps the outline-only controls available in outline mode', () => {
    initFeatures();
    const state = resetStoreWithOutlineShapeSelection();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        }, ['c0', 'c1', 'c2', 'c3'])
      ) as React.ReactElement
    );

    expect(screen.getByTestId('weave-station-0')).toBeEnabled();
    fireEvent.click(screen.getByTestId('weave-station-2'));
    expect(commands.at(-1)).toMatchObject({
      type: 'weave.setOverride',
      patch: { kind: 'setStation', station: 2, enabled: false }
    });

    expect(screen.getAllByTitle('Put a loop into this wire')[0]).toBeEnabled();
    fireEvent.click(screen.getAllByTitle('Put a loop into this wire')[1]);
    expect(commands.at(-1)).toMatchObject({
      type: 'weave.setOverride',
      patch: { kind: 'shapeWire', op: { kind: 'loop', end: 1 } }
    });

    expect(screen.getAllByTitle('Bend this wire into the curve you drew on the canvas')[0]).toBeEnabled();
    expect(screen.getByTestId('weave-add-drawn')).toBeEnabled();
    expect(screen.getByTestId('weave-edit-contents')).toBeEnabled();

    act(() => {
      useAppStore.setState({ weaveContentsId: 'wv_outline_shape', viewMode: '3d' });
    });
    const select = screen.getByDisplayValue('— pick a wire —') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: select.options[1].value } });
    expect(screen.getByTestId('weave-strand-move-z')).toBeEnabled();
    const moveZ = screen.getByTestId('weave-strand-move-z') as HTMLInputElement;
    fireEvent.change(moveZ, { target: { value: '2.5' } });
    fireEvent.blur(moveZ);
    expect(commands.at(-1)).toMatchObject({
      type: 'weave.setOverride',
      patch: { kind: 'moveStrand', strandKey: expect.any(String), dzMm: 2.5 }
    });
  });

  it('carries the explicit layout in both conversion and primitive creation payloads', () => {
    initFeatures();

    const createPrimitive = (layout: 'fill' | 'outline') => {
      const state = resetStoreWithShape();
      const commands: any[] = [];
      const view = render(
        weavePanel.render(
          panelContext(state, (command: any) => {
            commands.push(command);
            return true;
          })
        ) as React.ReactElement
      );
      openShapeForm();
      fireEvent.click(screen.getByTestId(`weave-layout-${layout}`));
      fireEvent.click(screen.getByText('Create woven shape'));
      view.unmount();
      return commands.at(-1);
    };

    expect(createPrimitive('fill')).toMatchObject({
      type: 'weave.generate',
      technique: 'shape',
      layout: 'fill'
    });
    expect(createPrimitive('outline')).toMatchObject({
      type: 'weave.generate',
      technique: 'shape',
      layout: 'outline'
    });

    const createSelection = (layout: 'fill' | 'outline') => {
      const state = resetStoreWithSelection();
      const commands: any[] = [];
      const view = render(
        weavePanel.render(
          panelContext(
            state,
            (command: any) => {
              commands.push(command);
              return true;
            },
            ['c0', 'c1', 'c2', 'c3']
          )
        ) as React.ReactElement
      );
      openShapeForm();
      fireEvent.change(screen.getByDisplayValue('circle'), { target: { value: 'selection' } });
      fireEvent.click(screen.getByTestId(`weave-layout-${layout}`));
      fireEvent.click(screen.getByText('Create woven shape'));
      view.unmount();
      return commands.at(-1);
    };

    expect(createSelection('fill')).toMatchObject({ type: 'weave.convert', layout: 'fill' });
    expect(createSelection('outline')).toMatchObject({ type: 'weave.convert', layout: 'outline' });
  });
});
