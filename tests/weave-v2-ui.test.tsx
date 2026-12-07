import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { SketchView } from '../src/app/SketchView';
import { weavePanel } from '../src/app/panels/weavePanel';
import { projectWeaves } from '../src/app/weaveRendering';
import { useAppStore } from '../src/app/store';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';
import { createDocument, dispatch } from '../src/document/store';
import { initFeatures } from '../src/platform/features';
import type { WeaveObject } from '../src/domain/objects';

const SIZE = { width: 800, height: 600 };
const AT = '2026-12-05T00:00:00.000Z';

function resetStoreWithWeave() {
  const doc = createDocument('Weave UI');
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
      status: 'Ready'
    });
  });
  return state;
}

const pointerDown = (el: Element, props: Record<string, unknown>) =>
  fireEvent.pointerDown(el, { pointerId: 1, isPrimary: true, ...props });
const pointerMove = (el: Element, props: Record<string, unknown>) =>
  fireEvent.pointerMove(el, { pointerId: 1, isPrimary: true, ...props });
const pointerUp = (el: Element, props: Record<string, unknown>) =>
  fireEvent.pointerUp(el, { pointerId: 1, isPrimary: true, ...props });

beforeEach(() => cleanup());

describe('weave canvas', () => {
  it('draws the plan of a woven panel', () => {
    resetStoreWithWeave();
    const state = useAppStore.getState();
    const weaves = projectWeaves(Object.values(state.doc.project.objects));
    const { container } = render(<SketchView curves={[]} weaves={weaves} canvasSize={SIZE} />);
    const layer = container.querySelector('[data-testid="weave-layer"]')!;
    expect(layer.querySelectorAll('circle.weave-cell')).toHaveLength(16);
    expect(layer.querySelectorAll('polyline')).toHaveLength(4);
    // The first pick of a plain weave starts with the base wire over.
    const first = layer.querySelector('circle') as SVGCircleElement;
    expect(first.getAttribute('data-over')).toBe('warp');
  });

  it('flips a crossing when it is clicked', () => {
    resetStoreWithWeave();
    const state = useAppStore.getState();
    const weaves = projectWeaves(Object.values(state.doc.project.objects));
    const { container } = render(<SketchView curves={[]} weaves={weaves} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const cell = container.querySelector('circle.weave-cell') as SVGCircleElement;
    const view = useAppStore.getState().view;
    const crossing = weaves[0].crossings[0];
    const screenX = SIZE.width / 2 + (crossing.xMm - view.centerX) * view.scale;
    const screenY = SIZE.height / 2 - (crossing.yMm - view.centerY) * view.scale;
    expect(cell).toBeTruthy();
    pointerDown(svg, { clientX: screenX, clientY: screenY });
    pointerUp(svg, { clientX: screenX, clientY: screenY });
    const weave = Object.values(useAppStore.getState().doc.project.objects).find(
      (object): object is WeaveObject => object.type === 'weave'
    )!;
    expect(weave.overrides?.cells?.['0:0']).toBe('D');
  });

  it('drags a base wire sideways', () => {
    resetStoreWithWeave();
    const state = useAppStore.getState();
    const weaves = projectWeaves(Object.values(state.doc.project.objects));
    const { container } = render(<SketchView curves={[]} weaves={weaves} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const view = useAppStore.getState().view;
    const base = weaves[0].strands.find((strand) => strand.role === 'base')!;
    const point = base.points[Math.floor(base.points.length / 2)];
    const screenX = SIZE.width / 2 + (point.x - view.centerX) * view.scale;
    const screenY = SIZE.height / 2 - (point.y - view.centerY) * view.scale;
    pointerDown(svg, { clientX: screenX, clientY: screenY });
    pointerMove(svg, { clientX: screenX, clientY: screenY - 20 });
    pointerUp(svg, { clientX: screenX, clientY: screenY - 20 });
    const weave = Object.values(useAppStore.getState().doc.project.objects).find(
      (object): object is WeaveObject => object.type === 'weave'
    )!;
    const offset = weave.overrides?.baseWireOffsets?.[String(base.index)];
    expect(offset).toBeDefined();
    expect(Math.abs(offset!)).toBeGreaterThan(0.1);
  });
});

/** The panel context the shell hands to a panel. */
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

describe('weave panel', () => {
  it('is available whenever the weave feature is on', () => {
    initFeatures();
    const state = resetStoreWithWeave();
    expect(weavePanel.isVisible?.(panelContext(state))).toBe(true);
  });

  it('shows the cut list and the assembly steps', () => {
    initFeatures();
    const state = resetStoreWithWeave();
    render(weavePanel.render(panelContext(state)) as React.ReactElement);
    expect(screen.getByTestId('weave-panel')).toBeTruthy();
    expect(screen.getByText('Cut list')).toBeTruthy();
    expect(screen.getByText('Assembly')).toBeTruthy();
    // The draft preview shows the interlacement (once for the new weave, once for the active one).
    expect(screen.getAllByTestId('weave-draft-preview').length).toBeGreaterThan(0);
    // The plan preview shows the solved panel: the base wires, the weaving wire and every crossing.
    const plans = screen.getAllByTestId('weave-plan-preview');
    expect(plans.length).toBeGreaterThan(0);
    expect(plans[0].querySelectorAll('polyline').length).toBeGreaterThan(1);
    // The live preview of the new weave (8 base wires × 6 picks) and of the active 4 × 4 weave.
    expect(plans[0].querySelectorAll('circle').length).toBe(48);
    expect(plans[1].querySelectorAll('circle').length).toBe(16);
  });

  it('switches the technique and asks for the fields of a cord', () => {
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
    const technique = screen.getByDisplayValue('Woven panel');
    fireEvent.change(technique, { target: { value: 'cord' } });
    // The fields of the cord replace the fields of the panel.
    expect(screen.getByText('Lay length')).toBeTruthy();
    expect(screen.getByText('Strand Ø')).toBeTruthy();
    expect(screen.queryByText('Base wires')).toBeNull();
    fireEvent.click(screen.getByText('Create cord'));
    const command = commands.at(-1);
    expect(command.type).toBe('weave.generate');
    expect(command.technique).toBe('cord');
    expect(command.strandCount).toBeGreaterThanOrEqual(2);
    expect(command.lengthMm).toBeGreaterThan(0);
  });

  it('switches the technique and asks for the fields of a whip-stitch', () => {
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
    fireEvent.change(screen.getByDisplayValue('Woven panel'), { target: { value: 'whip' } });
    expect(screen.getByText('Whip Ø')).toBeTruthy();
    expect(screen.getByText('Turns')).toBeTruthy();
    fireEvent.click(screen.getByText('Create whip-stitch'));
    const command = commands.at(-1);
    expect(command.type).toBe('weave.generate');
    expect(command.technique).toBe('whip');
    expect(command.pitchMm).toBeGreaterThan(0);
    expect(command.turns).toBeGreaterThan(0);
  });

  it('adds and removes picks and base wires', () => {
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
    fireEvent.click(screen.getByTitle('Add one more pick at the end'));
    expect(commands.at(-1).patch).toMatchObject({ kind: 'addPick' });
    fireEvent.click(screen.getByTitle('Add one more base wire at the end'));
    expect(commands.at(-1).patch).toMatchObject({ kind: 'addEnd' });
    fireEvent.click(screen.getByTitle('Remove the last pick'));
    expect(commands.at(-1).patch).toMatchObject({ kind: 'removePick' });
    fireEvent.click(screen.getByTitle('Remove the last base wire'));
    expect(commands.at(-1).patch).toMatchObject({ kind: 'removeEnd' });
  });

  it('offers a reset of the hand-made edits once the weave was edited', () => {
    initFeatures();
    let state = resetStoreWithWeave();
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_test',
      patch: { kind: 'flipCell', pick: 0, end: 0, state: 'D' },
      at: AT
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
    const reset = screen.getByText('Reset hand edits');
    fireEvent.click(reset);
    expect(commands.at(-1).type).toBe('weave.resolve');
    expect(commands.at(-1).clearOverrides).toBe(true);
  });

  it('makes a test piece that measures the chosen quantity', () => {
    initFeatures();
    let state = resetStoreWithWeave();
    state = dispatch(state, {
      type: 'material.batch.add',
      projectId: state.project.id,
      batchId: 'mat_cu',
      batch: {
        supplier: 'Metal',
        productName: 'Copper',
        lot: 'L-1',
        alloy: 'Cu',
        temper: 'dead-soft',
        surface: 'bare',
        nominalDiameterMm: 0.8
      },
      at: AT
    });
    state = dispatch(state, {
      type: 'weave.setMaterialBatch',
      projectId: state.project.id,
      weaveId: 'wv_test',
      materialBatchId: 'mat_cu',
      at: AT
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
    // The panel shows what the solver predicts for the quantity.
    expect(screen.getByText('Predicted')).toBeTruthy();
    expect(screen.getByText('predictions only')).toBeTruthy();
    fireEvent.click(screen.getByText('Make a test piece'));
    const specimen = commands.at(-1);
    expect(specimen.type).toBe('physicalTest.specimen.add');
    expect(specimen.specimen.featureId).toBe('feat_test');
    expect(specimen.specimen.materialBatchId).toBe('mat_cu');
    expect(specimen.specimen.quantity).toBe('bandWidthMm');
  });

  it('promotes the panel once an accepted result is on file', () => {
    initFeatures();
    let state = resetStoreWithWeave();
    state = dispatch(state, {
      type: 'material.batch.add',
      projectId: state.project.id,
      batchId: 'mat_cu',
      batch: {
        supplier: 'Metal',
        productName: 'Copper',
        lot: 'L-1',
        alloy: 'Cu',
        temper: 'dead-soft',
        surface: 'bare',
        nominalDiameterMm: 0.8
      },
      at: AT
    });
    state = dispatch(state, {
      type: 'physicalTest.specimen.add',
      projectId: state.project.id,
      specimenId: 'spc_test',
      specimen: {
        description: 'Test weave — band width',
        featureId: 'feat_test',
        materialBatchId: 'mat_cu',
        quantity: 'bandWidthMm',
        createdAt: AT
      },
      at: AT
    });
    const expected = state.project.specimens['spc_test'].expected!.value;
    state = dispatch(state, {
      type: 'physicalTest.result.record',
      projectId: state.project.id,
      specimenId: 'spc_test',
      measuredValue: expected,
      unit: 'mm',
      at: AT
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
    expect(screen.getByText('accepted')).toBeTruthy();
    expect(screen.getByText('verified on the bench')).toBeTruthy();
    const promote = screen.getByText('Mark as ManufacturingValidated');
    expect((promote as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(promote);
    expect(commands.at(-1).type).toBe('feature.setReleaseLabel');
    expect(commands.at(-1).label).toBe('ManufacturingValidated');
  });
});
