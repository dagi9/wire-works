import { beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { createDocument } from '../src/document/store';
import { useAppStore } from '../src/app/store';
import { SketchView } from '../src/app/SketchView';
import { DEFAULT_VIEW, worldToScreen } from '../src/app/canvas/viewTransform';
import { projectCurves } from '../src/app/sketchGeometry';
import type { SketchObject, SketchCurveRecord } from '../src/domain/objects';

const SIZE = { width: 800, height: 600 };
const at = (n: number) => `2026-12-04T05:00:${String(n).padStart(2, '0')}.000Z`;

function freshStore() {
  const doc = createDocument('E17 canvas');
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

const currentSketch = (): SketchObject =>
  useAppStore.getState().doc.project.objects[useAppStore.getState().activeSketchId!] as SketchObject;
const curvesOf = (): SketchCurveRecord[] => Object.values(currentSketch().curves);
const toScreen = (p: { x: number; y: number }) => worldToScreen(useAppStore.getState().view, SIZE, p);

describe('knife tool', () => {
  beforeEach(() => {
    cleanup();
    freshStore();
    addSketchWithLine();
    act(() => useAppStore.setState({ tool: 'knife' }));
  });

  it('splits the clicked curve at the clicked point', () => {
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const p = toScreen({ x: 10, y: 0 });
    fireEvent.pointerDown(svg, { clientX: p.x, clientY: p.y, button: 0 });
    fireEvent.pointerUp(svg, { clientX: p.x, clientY: p.y, button: 0 });
    const curves = curvesOf();
    expect(curves).toHaveLength(2);
    const endpoints = curves.flatMap((c) => (c.segment.type === 'line' ? [c.segment.start.x, c.segment.end.x] : []));
    // the split point x≈10 appears once in each piece
    expect(endpoints.filter((x) => Math.abs(x - 10) < 1e-6)).toHaveLength(2);
    expect(Math.min(...endpoints)).toBeCloseTo(-40, 6);
    expect(Math.max(...endpoints)).toBeCloseTo(40, 6);
  });

  it('refuses to split within epsilon of an endpoint', () => {
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const p = toScreen({ x: 40, y: 0.1 });
    fireEvent.pointerDown(svg, { clientX: p.x, clientY: p.y, button: 0 });
    fireEvent.pointerUp(svg, { clientX: p.x, clientY: p.y, button: 0 });
    expect(curvesOf()).toHaveLength(1);
  });
});

describe('shape tool', () => {
  beforeEach(() => {
    cleanup();
    freshStore();
    act(() => {
      const projectId = useAppStore.getState().doc.project.id;
      useAppStore.getState().dispatchCommand({ type: 'sketch.add', projectId, name: 'S', at: at(0) } as never);
    });
  });

  it('dragging out a rect commits 4 edge curves with the dragged corners', () => {
    act(() => useAppStore.setState({ tool: 'shape', shapeKind: 'rect' }));
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const a = toScreen({ x: -10, y: -10 });
    const b = toScreen({ x: 30, y: 10 });
    fireEvent.pointerDown(svg, { clientX: a.x, clientY: a.y, button: 0 });
    fireEvent.pointerMove(svg, { clientX: b.x, clientY: b.y, buttons: 1 });
    fireEvent.pointerUp(svg, { clientX: b.x, clientY: b.y, button: 0 });
    const curves = curvesOf();
    expect(curves).toHaveLength(4);
    expect(curves.every((c) => c.kind === 'line')).toBe(true);
    const xs = curves.flatMap((c) => (c.segment.type === 'line' ? [c.segment.start.x, c.segment.end.x] : []));
    const ys = curves.flatMap((c) => (c.segment.type === 'line' ? [c.segment.start.y, c.segment.end.y] : []));
    expect(Math.min(...xs)).toBeCloseTo(-10, 4);
    expect(Math.max(...xs)).toBeCloseTo(30, 4);
    expect(Math.min(...ys)).toBeCloseTo(-10, 4);
    expect(Math.max(...ys)).toBeCloseTo(10, 4);
    // the four new curves are selected so they can be styled/moved immediately
    expect(useAppStore.getState().selectedCurveIds).toHaveLength(4);
  });

  it('a plain click places a default-size star (10 edges)', () => {
    act(() => useAppStore.setState({ tool: 'shape', shapeKind: 'star' }));
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const p = toScreen({ x: 0, y: 0 });
    fireEvent.pointerDown(svg, { clientX: p.x, clientY: p.y, button: 0 });
    fireEvent.pointerUp(svg, { clientX: p.x, clientY: p.y, button: 0 });
    const curves = curvesOf();
    expect(curves).toHaveLength(10);
    expect(curves.every((c) => c.kind === 'line')).toBe(true);
  });

  it('ellipse drag produces 4 cubics on the dragged bounding box', () => {
    act(() => useAppStore.setState({ tool: 'shape', shapeKind: 'ellipse' }));
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const a = toScreen({ x: -20, y: -10 });
    const b = toScreen({ x: 20, y: 10 });
    fireEvent.pointerDown(svg, { clientX: a.x, clientY: a.y, button: 0 });
    fireEvent.pointerMove(svg, { clientX: b.x, clientY: b.y, buttons: 1 });
    fireEvent.pointerUp(svg, { clientX: b.x, clientY: b.y, button: 0 });
    const curves = curvesOf();
    expect(curves).toHaveLength(4);
    expect(curves.every((c) => c.kind === 'cubic')).toBe(true);
  });
});
