import { beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { createDocument } from '../src/document/store';
import { useAppStore } from '../src/app/store';
import { SketchView } from '../src/app/SketchView';
import { DEFAULT_VIEW, worldToScreen } from '../src/app/canvas/viewTransform';
import { projectCurves } from '../src/app/sketchGeometry';
import type { SketchObject, SketchCurveRecord } from '../src/domain/objects';
import type { CurveSegment } from '../src/geometry/curves';

const SIZE = { width: 800, height: 600 };
const at = (n: number) => `2026-12-04T02:00:${String(n).padStart(2, '0')}.000Z`;

function freshStore() {
  const doc = createDocument('E15 canvas');
  act(() => {
    useAppStore.setState({
      base: doc.project,
      doc,
      future: [],
      selectedCurveIds: [],
      tool: 'select',
      view: { ...DEFAULT_VIEW },
      canvasSize: { ...SIZE },
      activeSketchId: undefined,
      guides: [],
      guidePlacement: null,
      snapEnabled: true,
      status: 'Ready'
    });
  });
  return doc.project.id;
}

function addSketchWithLine() {
  const projectId = useAppStore.getState().doc.project.id;
  useAppStore.getState().dispatchCommand({ type: 'sketch.add', projectId, name: 'S', at: at(0) } as never);
  const sketchId = useAppStore.getState().activeSketchId!;
  useAppStore.getState().dispatchCommand({
    type: 'curve.add',
    projectId,
    sketchId,
    kind: 'line',
    segment: { type: 'line', start: { x: -40, y: 0 }, end: { x: 40, y: 0 } },
    at: at(1)
  } as never);
  return sketchId;
}

function Harness() {
  const project = useAppStore((s) => s.doc.project);
  const sketches = project.objectIds
    .map((id) => project.objects[id])
    .filter((o): o is SketchObject => !!o && o.type === 'sketch');
  return <SketchView curves={projectCurves(sketches)} canvasSize={SIZE} />;
}

function currentSketch(): SketchObject {
  const project = useAppStore.getState().doc.project;
  return project.objects[useAppStore.getState().activeSketchId!] as SketchObject;
}

const curvesOf = (): SketchCurveRecord[] => Object.values(currentSketch().curves);
const toScreen = (p: { x: number; y: number }) => worldToScreen(useAppStore.getState().view, SIZE, p);

describe('snap + guides on canvas', () => {
  beforeEach(() => {
    cleanup();
    freshStore();
    addSketchWithLine();
  });

  it('pen anchor snaps to the line endpoint when close', () => {
    act(() => useAppStore.setState({ tool: 'pen' }));
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const target = toScreen({ x: 40.5, y: 0.6 }); // near the (40,0) endpoint
    fireEvent.pointerDown(svg, { clientX: target.x, clientY: target.y, button: 0 });
    fireEvent.pointerUp(svg, { clientX: target.x, clientY: target.y, button: 0 });
    const far = toScreen({ x: -20, y: 30 });
    fireEvent.pointerDown(svg, { clientX: far.x, clientY: far.y, button: 0 });
    fireEvent.pointerUp(svg, { clientX: far.x, clientY: far.y, button: 0 });
    const segs = curvesOf().map((c) => c.segment);
    const penLine = segs.find((s) => s.type === 'line' && s.start.x === 40 && s.start.y === 0);
    expect(penLine, 'pen stroke should start exactly on the snapped endpoint').toBeTruthy();
  });

  it('clicking with a placement armed adds a guide and disarms', () => {
    act(() => useAppStore.setState({ guidePlacement: 'v' }));
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const p = toScreen({ x: 17, y: 0 });
    fireEvent.pointerDown(svg, { clientX: p.x, clientY: p.y, button: 0 });
    fireEvent.pointerUp(svg, { clientX: p.x, clientY: p.y, button: 0 });
    const state = useAppStore.getState();
    expect(state.guides).toHaveLength(1);
    expect(state.guides[0].axis).toBe('v');
    expect(state.guides[0].pos).toBeCloseTo(17, 0);
    expect(state.guidePlacement).toBeNull();
  });

  it('snapping can be toggled off', () => {
    act(() => useAppStore.setState({ tool: 'pen', snapEnabled: false }));
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const target = toScreen({ x: 40.6, y: 0.7 });
    const other = toScreen({ x: -20, y: 50 });
    fireEvent.pointerDown(svg, { clientX: target.x, clientY: target.y, button: 0 });
    fireEvent.pointerUp(svg, { clientX: target.x, clientY: target.y, button: 0 });
    fireEvent.pointerDown(svg, { clientX: other.x, clientY: other.y, button: 0 });
    fireEvent.pointerUp(svg, { clientX: other.x, clientY: other.y, button: 0 });
    // the committed pen segment must keep the raw click point, not the snapped one
    const segs = curvesOf().map((c) => c.segment);
    const penLine = segs.find((s) => s.type === 'line' && Math.abs((s as Extract<CurveSegment, { type: 'line' }>).start.x - 40.6) < 0.5);
    expect(penLine, 'pen stroke should start at the raw click point').toBeTruthy();
    if (penLine?.type === 'line') expect(penLine.start).not.toEqual({ x: 40, y: 0 });
  });
});
