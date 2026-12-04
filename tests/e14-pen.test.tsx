import { beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { createDocument, dispatch, serializeDocument, parseDocument } from '../src/document/store';
import { useAppStore } from '../src/app/store';
import { SketchView } from '../src/app/SketchView';
import { DEFAULT_VIEW, worldToScreen } from '../src/app/canvas/viewTransform';
import { projectCurves } from '../src/app/sketchGeometry';
import {
  moveAnchor,
  mirrorHandle,
  segmentEndpoints,
  segmentFromAnchors,
  splitSegment
} from '../src/geometry/curveEdit';
import { parseCommandLine, withProject } from '../src/app/commandLine';
import type { CurveSegment } from '../src/geometry/curves';
import type { SketchObject, SketchCurveRecord } from '../src/domain/objects';

const SIZE = { width: 800, height: 600 };
const at = (n: number) => `2026-12-04T00:00:${String(n).padStart(2, '0')}.000Z`;

function freshStore() {
  const doc = createDocument('E14 test');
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
      status: 'Ready'
    });
  });
  return doc.project.id;
}

function addSketch(name = 'E14 sketch') {
  const projectId = useAppStore.getState().doc.project.id;
  useAppStore.getState().dispatchCommand({ type: 'sketch.add', projectId, name, at: at(0) } as never);
  return useAppStore.getState().activeSketchId!;
}

function currentSketch(): SketchObject {
  const project = useAppStore.getState().doc.project;
  const id = useAppStore.getState().activeSketchId!;
  return project.objects[id] as SketchObject;
}

function screenOf(world: { x: number; y: number }) {
  return worldToScreen(useAppStore.getState().view, SIZE, world);
}

function Harness() {
  const project = useAppStore((s) => s.doc.project);
  const sketches = project.objectIds
    .map((id) => project.objects[id])
    .filter((o): o is SketchObject => !!o && o.type === 'sketch');
  return <SketchView curves={projectCurves(sketches)} canvasSize={SIZE} />;
}

const curveList = () => Object.values(currentSketch().curves);

describe('curveEdit math', () => {
  it('builds line vs cubic from anchors based on handles', () => {
    const a = { p: { x: 0, y: 0 }, mirror: true };
    const b = { p: { x: 10, y: 0 }, mirror: true };
    expect(segmentFromAnchors(a, b).type).toBe('line');
    const c = segmentFromAnchors({ ...a, hOut: { x: 4, y: 0 } }, b);
    expect(c.type).toBe('cubic');
    if (c.type === 'cubic') {
      expect(c.p1).toEqual({ x: 4, y: 0 });
      expect(c.p2).toEqual({ x: 10, y: 0 });
    }
  });

  it('splits a cubic at t preserving endpoints', () => {
    const seg: CurveSegment = { type: 'cubic', p0: { x: 0, y: 0 }, p1: { x: 0, y: 10 }, p2: { x: 10, y: 10 }, p3: { x: 10, y: 0 } };
    const parts = splitSegment(seg, 0.5)!;
    expect(parts).toHaveLength(2);
    const [first, second] = parts as [Extract<CurveSegment, { type: 'cubic' }>, Extract<CurveSegment, { type: 'cubic' }>];
    expect(first.p0).toEqual(seg.p0);
    expect(second.p3).toEqual(seg.p3);
    expect(first.p3).toEqual(second.p0);
  });

  it('rejects invalid split t and arcs', () => {
    const line: CurveSegment = { type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } };
    expect(splitSegment(line, 0)).toBeNull();
    expect(splitSegment(line, 1)).toBeNull();
    const arc: CurveSegment = { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 5, startAngleRad: 0, sweepAngleRad: Math.PI };
    const parts = splitSegment(arc, 0.5)!;
    expect(parts).toHaveLength(2);
    expect(parts[0].type).toBe('arc');
  });

  it('moveAnchor translates attached handles', () => {
    const seg: CurveSegment = { type: 'cubic', p0: { x: 0, y: 0 }, p1: { x: 2, y: 0 }, p2: { x: 8, y: 0 }, p3: { x: 10, y: 0 } };
    const moved = moveAnchor(seg, 'start', { x: 1, y: 5 });
    expect(moved).toMatchObject({ p0: { x: 1, y: 5 }, p1: { x: 3, y: 5 } });
    expect(moveAnchor(seg, 'end', { x: 0, y: 5 })).toMatchObject({ p3: { x: 10, y: 5 }, p2: { x: 8, y: 5 } });
  });

  it('mirrorHandle reflects across the anchor keeping length', () => {
    const m = mirrorHandle({ x: 0, y: 0 }, { x: 10, y: 0 }, 4);
    expect(m).toEqual({ x: -4, y: 0 });
  });

  it('segmentEndpoints covers line and cubic', () => {
    const seg: CurveSegment = { type: 'cubic', p0: { x: 1, y: 2 }, p1: { x: 3, y: 4 }, p2: { x: 5, y: 6 }, p3: { x: 7, y: 8 } };
    expect(segmentEndpoints(seg)).toEqual([{ x: 1, y: 2 }, { x: 7, y: 8 }]);
  });
});

describe('curve document commands', () => {
  beforeEach(() => cleanup());

  function dispatch(cmd: Record<string, unknown>) {
    const projectId = useAppStore.getState().doc.project.id;
    return useAppStore.getState().dispatchCommand({ at: at(1), projectId, ...cmd } as never);
  }

  it('setSegments moves an anchor and split adds a curve', () => {
    freshStore();
    const sketchId = addSketch();
    dispatch({ type: 'curve.add', sketchId, kind: 'line', segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 0 } } });
    const lineId = currentSketch().curveIds[0];
    const ok = dispatch({ type: 'curve.setSegments', sketchId, segments: [{ curveId: lineId, segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 25 } } }] });
    expect(ok).toBe(true);
    expect((currentSketch().curves[lineId].segment as any).end).toEqual({ x: 100, y: 25 });
    dispatch({ type: 'curve.split', sketchId, curveId: lineId, t: 0.5 });
    const sketch = currentSketch();
    expect(sketch.curveIds).toHaveLength(2);
    const first = sketch.curves[lineId].segment as Extract<CurveSegment, { type: 'line' }>;
    expect(first.end).toEqual({ x: 50, y: 12.5 });
  });

  it('setSegments rejects a kind mismatch', () => {
    freshStore();
    const sketchId = addSketch();
    dispatch({ type: 'curve.add', sketchId, kind: 'line', segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } } });
    const ok = dispatch({ type: 'curve.setSegments', sketchId, segments: [{ curveId: currentSketch().curveIds[0], segment: { type: 'cubic', p0: { x: 0, y: 0 }, p1: { x: 1, y: 0 }, p2: { x: 9, y: 0 }, p3: { x: 10, y: 0 } } }] });
    expect(ok).toBe(false);
  });

  it('curve.setWireDiameter sets and clears the override', () => {
    freshStore();
    const sketchId = addSketch();
    dispatch({ type: 'curve.add', sketchId, kind: 'line', segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } } });
    const id = currentSketch().curveIds[0];
    dispatch({ type: 'curve.setWireDiameter', sketchId, curveId: id, diameterMm: 1.2 });
    expect(currentSketch().curves[id].wireDiameterMm).toBe(1.2);
    dispatch({ type: 'curve.setWireDiameter', sketchId, curveId: id });
    expect(currentSketch().curves[id].wireDiameterMm).toBeUndefined();
    const before = currentSketch();
    dispatch({ type: 'curve.setWireDiameter', sketchId, curveId: id, diameterMm: 99 });
    expect(useAppStore.getState().doc.project.objects[sketchId]).toBe(before);
  });

  it('curve.remove deletes the sketch curve', () => {
    freshStore();
    const sketchId = addSketch();
    dispatch({ type: 'curve.add', sketchId, kind: 'line', segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } } });
    const id = currentSketch().curveIds[0];
    dispatch({ type: 'curve.remove', sketchId, curveId: id });
    expect(currentSketch().curveIds).toHaveLength(0);
  });

  it('round-trips through serialize/parse deterministically', () => {
    freshStore();
    const sketchId = addSketch();
    dispatch({ type: 'curve.add', sketchId, kind: 'cubic', segment: { type: 'cubic', p0: { x: 0, y: 0 }, p1: { x: 0, y: 30 }, p2: { x: 40, y: 30 }, p3: { x: 40, y: 0 } } });
    const state = useAppStore.getState().doc;
    const parsed = parseDocument(serializeDocument(state));
    expect(parsed.project).toEqual(state.project);
  });
});

describe('pen tool interaction', () => {
  beforeEach(() => {
    cleanup();
    freshStore();
    addSketch();
  });

  const clickAt = (svg: Element, wx: number, wy: number) => {
    const p = screenOf({ x: wx, y: wy });
    fireEvent.pointerDown(svg, { clientX: p.x, clientY: p.y, button: 0 });
    fireEvent.pointerUp(svg, { clientX: p.x, clientY: p.y, button: 0 });
  };

  it('commits a straight segment after two clicks', () => {
    act(() => useAppStore.setState({ tool: 'pen' }));
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    clickAt(svg, -40, 0);
    clickAt(svg, 40, 0);
    const segs = curveList().map((c: SketchCurveRecord) => c.segment);
    expect(segs).toHaveLength(1);
    expect(segs[0].type).toBe('line');
  });

  it('creates a smooth cubic when the first anchor is drag-placed', () => {
    act(() => useAppStore.setState({ tool: 'pen' }));
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const p0 = screenOf({ x: 0, y: 0 });
    const p1 = screenOf({ x: 20, y: 0 });
    fireEvent.pointerDown(svg, { clientX: p0.x, clientY: p0.y, button: 0 });
    fireEvent.pointerMove(svg, { clientX: p1.x, clientY: p1.y, buttons: 1 });
    fireEvent.pointerUp(svg, { clientX: p1.x, clientY: p1.y, button: 0 });
    clickAt(svg, 60, 0);
    const segs = curveList().map((c: SketchCurveRecord) => c.segment);
    expect(segs).toHaveLength(1);
    expect(segs[0].type).toBe('cubic');
    if (segs[0].type === 'cubic') expect(segs[0].p1.x).toBeCloseTo(20, 6);
  });

  it('Escape cancels the in-progress chain', () => {
    act(() => useAppStore.setState({ tool: 'pen' }));
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    clickAt(svg, 0, 0);
    fireEvent.keyDown(window, { key: 'Escape' });
    clickAt(svg, 30, 0);
    clickAt(svg, 60, 0);
    const segs = curveList().map((c: SketchCurveRecord) => c.segment);
    expect(segs).toHaveLength(1);
    expect(segs[0].type).toBe('line');
    if (segs[0].type === 'line') {
      expect(segs[0].start.x).toBeCloseTo(30, 6);
      expect(segs[0].end.x).toBeCloseTo(60, 6);
    }
  });

  it('dragging an anchor of the selected curve edits it', () => {
    // Draw a line via the store so it exists deterministically.
    const sketchId = useAppStore.getState().activeSketchId!;
    const projectId = useAppStore.getState().doc.project.id;
    useAppStore.getState().dispatchCommand({
      type: 'curve.add',
      projectId,
      sketchId,
      kind: 'line',
      segment: { type: 'line', start: { x: -30, y: 0 }, end: { x: 30, y: 0 } },
      at: at(2)
    } as never);
    const lineId = currentSketch().curveIds[0];
    useAppStore.setState({ tool: 'select', selectedCurveIds: [lineId] });
    const { container } = render(<Harness />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const from = screenOf({ x: 30, y: 0 });
    const to = screenOf({ x: 30, y: 16 });
    fireEvent.pointerDown(svg, { clientX: from.x, clientY: from.y, button: 0 });
    fireEvent.pointerMove(svg, { clientX: to.x, clientY: to.y, buttons: 1 });
    fireEvent.pointerUp(svg, { clientX: to.x, clientY: to.y, button: 0 });
    const seg = currentSketch().curves[lineId].segment as Extract<CurveSegment, { type: 'line' }>;
    expect(seg.end.y).toBeCloseTo(16, 4);
  });
});

describe('command line grammar', () => {
  const parse = (text: string) => withProject(parseCommandLine(text), 'prj_test', 'sk_test');

  it('parses curve split/delete/wire', () => {
    const split = parse('curve split crv_1 0.25');
    expect(split.ok && split.command.type).toBe('curve.split');
    if (split.ok && split.command.type === 'curve.split') expect(split.command.t).toBe(0.25);
    const del = parse('curve delete crv_1');
    expect(del.ok && del.command.type).toBe('curve.remove');
    const wire = parse('curve wire crv_1 1.2');
    expect(wire.ok && wire.command.type).toBe('curve.setWireDiameter');
    const off = parse('curve wire crv_1 off');
    expect(off.ok && (off.command as { diameterMm?: number }).diameterMm).toBeUndefined();
    expect(parse('curve wire crv_1 99').ok).toBe(false);
    expect(parse('curve split crv_1 1.5').ok).toBe(false);
  });
});
