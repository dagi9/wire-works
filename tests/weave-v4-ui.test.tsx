import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { weavePanel } from '../src/app/panels/weavePanel';
import { useAppStore } from '../src/app/store';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';
import { createDocument, dispatch } from '../src/document/store';
import { initFeatures } from '../src/platform/features';

const SIZE = { width: 800, height: 600 };
const AT = '2026-12-05T00:00:00.000Z';

function resetStoreWithWeave() {
  const doc = createDocument('Smart object UI');
  let state = doc;
  const projectId = doc.project.id;
  state = dispatch(state, {
    type: 'weave.generate',
    projectId,
    version: 2,
    weaveId: 'wv_test',
    featureId: 'feat_test',
    name: 'Test weave',
    widthMm: 40,
    heightMm: 30,
    warpCount: 4,
    weftCount: 4,
    wireDiameterMm: 0.8,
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

function panelContext(state: ReturnType<typeof resetStoreWithWeave>, dispatchCommand: (command: any) => boolean = () => true) {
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

describe('weave panel — the panel as a smart object', () => {
  it('shows where the panel stands and how it is turned', () => {
    initFeatures();
    const state = resetStoreWithWeave();
    render(weavePanel.render(panelContext(state)) as React.ReactElement);
    expect(screen.getByText('Placement')).toBeTruthy();
    // The fields show the place of the panel in the project.
    const x = screen.getByTestId('weave-placement-x') as HTMLInputElement;
    expect(x.value).toBe('20');
    expect(screen.getByText('Turn Z °')).toBeTruthy();
  });

  it('moves the panel as one object', () => {
    initFeatures();
    const state = resetStoreWithWeave();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    const x = screen.getByTestId('weave-placement-x') as HTMLInputElement;
    fireEvent.change(x, { target: { value: '55' } });
    expect(commands).toHaveLength(0);
    fireEvent.blur(x);
    const command = commands.at(-1);
    expect(command.type).toBe('weave.setPlacement');
    expect(command.positionMm).toEqual({ x: 55 });
    expect(command.weaveId).toBe('wv_test');
  });

  it('turns the panel around its centre', () => {
    initFeatures();
    const state = resetStoreWithWeave();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    const turn = screen.getByTestId('weave-placement-rz') as HTMLInputElement;
    fireEvent.change(turn, { target: { value: '30' } });
    expect(commands).toHaveLength(0);
    fireEvent.blur(turn);
    const command = commands.at(-1);
    expect(command.type).toBe('weave.setPlacement');
    expect(command.rotationDeg).toEqual({ z: 30 });
  });

  it('puts the panel back where it was solved', () => {
    initFeatures();
    const state = resetStoreWithWeave();
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    fireEvent.click(screen.getByText('Reset placement'));
    const command = commands.at(-1);
    expect(command.type).toBe('weave.setPlacement');
    expect(command.reset).toBe(true);
  });

  it('opens the contents of the panel in 3D', () => {
    initFeatures();
    const state = resetStoreWithWeave();
    render(weavePanel.render(panelContext(state)) as React.ReactElement);
    fireEvent.click(screen.getByText('Edit contents in 3D'));
    const store = useAppStore.getState();
    expect(store.weaveContentsId).toBe('wv_test');
    expect(store.viewMode).toBe('3d');
    expect(store.selectedWeaveId).toBe('wv_test');
  });

  it('lists the wires of the panel when the contents are open', () => {
    initFeatures();
    const state = resetStoreWithWeave();
    act(() => {
      useAppStore.setState({ weaveContentsId: 'wv_test', viewMode: '3d' });
    });
    render(weavePanel.render(panelContext(state)) as React.ReactElement);
    expect(screen.getByText('Wire in 3D')).toBeTruthy();
    const select = screen.getByDisplayValue('— pick a wire —') as HTMLSelectElement;
    // Four base wires and four weaving wires.
    expect(select.options).toHaveLength(9);
    expect(select.options[1].textContent).toContain('base wire 1');
    expect(select.options[5].textContent).toContain('weaving wire 1');
  });

  it('moves a wire of the contents with a number', () => {
    initFeatures();
    const state = resetStoreWithWeave();
    act(() => {
      useAppStore.setState({ weaveContentsId: 'wv_test', viewMode: '3d', selectedStrandId: 'wv_base_0' });
    });
    const commands: any[] = [];
    render(
      weavePanel.render(
        panelContext(state, (command: any) => {
          commands.push(command);
          return true;
        })
      ) as React.ReactElement
    );
    const moveZ = screen.getByTestId('weave-strand-move-z') as HTMLInputElement;
    fireEvent.change(moveZ, { target: { value: '2.5' } });
    expect(commands).toHaveLength(0);
    fireEvent.blur(moveZ);
    const command = commands.at(-1);
    expect(command.type).toBe('weave.setOverride');
    expect(command.patch.kind).toBe('moveStrand');
    expect(command.patch.strandKey).toBe('base:0');
    expect(command.patch.dzMm).toBe(2.5);
  });
});
