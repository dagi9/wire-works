import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { weavePanel } from '../src/app/panels/weavePanel';
import { useAppStore } from '../src/app/store';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';
import { createDocument, dispatch } from '../src/document/store';
import { initFeatures } from '../src/platform/features';

const SIZE = { width: 800, height: 600 };
const AT = '2026-12-08T00:00:00.000Z';

function resetStoreWithShape() {
  const doc = createDocument('Woven shape UI');
  let state = doc;
  const projectId = doc.project.id;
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

function panelContext(state: ReturnType<typeof resetStoreWithShape>, dispatchCommand: (command: any) => boolean = () => true) {
  return {
    project: state.project,
    curves: [],
    components: [],
    selectedIds: [],
    dispatchCommand,
    findings: [],
    selectEntity: () => {},
    setSelection: () => {}
  };
}

beforeEach(() => cleanup());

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
    const summary = screen.getByText('New weave');
    fireEvent.click(summary);
    const select = screen.getAllByRole('combobox').find((element) =>
      (element as HTMLSelectElement).value === 'weave'
    ) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'shape' } });
    fireEvent.click(screen.getByText('Create woven shape'));
    const command = commands.find((entry) => entry.type === 'weave.generate');
    expect(command).toBeTruthy();
    expect(command.technique).toBe('shape');
    expect(command.outline.segments.length).toBeGreaterThan(0);
  });
});
