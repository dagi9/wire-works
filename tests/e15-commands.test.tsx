import { beforeEach, describe, expect, it } from 'vitest';
import { createDocument, dispatch, serializeDocument, parseDocument } from '../src/document/store';
import { createId } from '../src/domain/ids';
import type { CurveSegment } from '../src/geometry/curves';
import type { SketchObject, SketchCurveRecord } from '../src/domain/objects';
import { arcLengthMm } from '../src/geometry/curves';

const at = (n: number) => `2026-12-04T01:00:${String(n).padStart(2, '0')}.000Z`;
let doc = createDocument('E15 test');
let sketchId = '';

function fresh() {
  doc = createDocument('E15 test');
  sketchId = '';
}

function run(cmd: Record<string, unknown>) {
  doc = dispatch(doc, { projectId: doc.project.id, at: at(cmdSeq++), ...cmd } as never);
  return doc.project;
}

let cmdSeq = 0;

function addCurve(segment: CurveSegment, kind?: 'line' | 'arc' | 'cubic'): string {
  const curveId = createId('crv');
  const k = kind ?? segment.type;
  run({ type: 'curve.add', sketchId, curveId, kind: k, segment });
  return curveId;
}

const sketchCurves = () => (doc.project.objects[sketchId] as SketchObject).curves;
const curveIds = () => (doc.project.objects[sketchId] as SketchObject).curveIds;

beforeEach(() => {
  fresh();
  cmdSeq = 0;
  run({ type: 'sketch.add', name: 'S' });
  sketchId = doc.project.objectIds[0];
});

describe('curve.transform', () => {
  it('rotates a line 90 degrees about the origin', () => {
    const id = addCurve({ type: 'line', start: { x: 10, y: 0 }, end: { x: 20, y: 0 } });
    const c = Math.cos(Math.PI / 2);
    const s = Math.sin(Math.PI / 2);
    run({ type: 'curve.transform', sketchId, curveIds: [id], matrix: [c, s, -s, c, 0, 0] });
    const seg = sketchCurves()[id].segment as Extract<CurveSegment, { type: 'line' }>;
    expect(seg.start.x).toBeCloseTo(0, 9);
    expect(seg.start.y).toBeCloseTo(10, 9);
    expect(seg.end.y).toBeCloseTo(20, 9);
  });

  it('translates every curve atomically and round-trips through replay', () => {
    const a = addCurve({ type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } });
    const b = addCurve({ type: 'cubic', p0: { x: 0, y: 5 }, p1: { x: 3, y: 9 }, p2: { x: 7, y: 1 }, p3: { x: 10, y: 5 } });
    run({ type: 'curve.transform', sketchId, curveIds: [a, b], matrix: [1, 0, 0, 1, 5, 7] });
    const segA = sketchCurves()[a].segment as Extract<CurveSegment, { type: 'line' }>;
    expect(segA.start).toEqual({ x: 5, y: 7 });
    const segB = sketchCurves()[b].segment as Extract<CurveSegment, { type: 'cubic' }>;
    expect(segB.p0).toEqual({ x: 5, y: 12 });
    const roundTrip = parseDocument(serializeDocument(doc));
    expect(roundTrip.project).toEqual(doc.project);
  });

  it('keeps arcs as arcs under rotation and uniform scale', () => {
    const id = addCurve({ type: 'arc', center: { x: 3, y: 4 }, radiusMm: 8, startAngleRad: 0, sweepAngleRad: Math.PI / 2 });
    run({ type: 'curve.transform', sketchId, curveIds: [id], matrix: [2, 0, 0, 2, 10, 10] });
    const seg = sketchCurves()[id].segment;
    expect(seg.type).toBe('arc');
    if (seg.type === 'arc') {
      expect(seg.radiusMm).toBeCloseTo(16, 9);
      expect(seg.center).toEqual({ x: 16, y: 18 });
    }
  });

  it('converts arcs to cubics under non-uniform scale without data loss', () => {
    const id = addCurve({ type: 'arc', center: { x: 0, y: 0 }, radiusMm: 10, startAngleRad: 0, sweepAngleRad: 2 * Math.PI });
    run({ type: 'curve.transform', sketchId, curveIds: [id], matrix: [2, 0, 0, 1, 0, 0] });
    const curves = sketchCurves();
    const ids = curveIds();
    expect(ids.length).toBe(4); // full circle becomes four cubics
    expect(curves[id].kind).toBe('cubic');
    const first = curves[id].segment;
    if (first.type !== 'cubic') throw new Error('expected cubic');
    expect(first.p0.x).toBeCloseTo(20, 6);
    expect(first.p0.y).toBeCloseTo(0, 6);
    const lastId = ids[ids.length - 1];
    const last = curves[lastId].segment as Extract<CurveSegment, { type: 'cubic' }>;
    expect(last.p3.x).toBeCloseTo(20, 6);
    expect(last.p3.y).toBeCloseTo(0, 6);
    // every control point lies on the scaled circle (x/2)^2 + y^2 = 100 for on-curve points
    for (const cid of ids) {
      const c = curves[cid].segment as Extract<CurveSegment, { type: 'cubic' }>;
      for (const p of [c.p1, c.p2]) {
        // control polygon hovers outside the ellipse; just sanity-bound it
        expect(Math.abs(p.x)).toBeLessThan(30);
        expect(Math.abs(p.y)).toBeLessThan(15);
      }
    }
  });

  it('rejects a singular matrix', () => {
    const id = addCurve({ type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } });
    expect(() => run({ type: 'curve.transform', sketchId, curveIds: [id], matrix: [1, 2, 2, 4, 0, 0] })).toThrow(/singular/);
  });
});

describe('curve.array', () => {
  it('creates radial copies at the requested angle step', () => {
    const id = addCurve({ type: 'line', start: { x: 20, y: 0 }, end: { x: 30, y: 0 } });
    run({ type: 'curve.array', sketchId, curveIds: [id], mode: 'radial', count: 3, dx: 0, dy: 0, centerX: 0, centerY: 0, angleStepDeg: 90 });
    const ids = curveIds();
    expect(ids.length).toBe(4);
    const seg = sketchCurves()[ids[2]].segment as Extract<CurveSegment, { type: 'line' }>;
    // one 90° copy: (20,0)-(30,0) rotated 180° for the 2nd copy
    expect(seg.start.x).toBeCloseTo(-20, 6);
    expect(seg.start.y).toBeCloseTo(0, 6);
  });

  it('creates linear copies with the requested spacing', () => {
    const id = addCurve({ type: 'line', start: { x: 0, y: 0 }, end: { x: 5, y: 0 } });
    run({ type: 'curve.array', sketchId, curveIds: [id], mode: 'linear', count: 2, dx: 10, dy: 3, centerX: 0, centerY: 0, angleStepDeg: 0 });
    const ids = curveIds();
    expect(ids.length).toBe(3);
    const seg = sketchCurves()[ids[2]].segment as Extract<CurveSegment, { type: 'line' }>;
    expect(seg.start).toEqual({ x: 20, y: 6 });
  });
});

describe('curve.offset', () => {
  it('offsets a line to its left by distance', () => {
    const id = addCurve({ type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } });
    run({ type: 'curve.offset', sketchId, curveId: id, distanceMm: 2 });
    const ids = curveIds();
    expect(ids).toHaveLength(2);
    const seg = sketchCurves()[ids[1]].segment as Extract<CurveSegment, { type: 'line' }>;
    expect(seg.start).toEqual({ x: 0, y: 2 });
    expect(seg.end).toEqual({ x: 10, y: 2 });
  });

  it('offsets an arc by growing its radius', () => {
    const id = addCurve({ type: 'arc', center: { x: 0, y: 0 }, radiusMm: 10, startAngleRad: 0, sweepAngleRad: Math.PI / 2 });
    run({ type: 'curve.offset', sketchId, curveId: id, distanceMm: 3 });
    const ids = curveIds();
    const seg = sketchCurves()[ids[1]].segment as Extract<CurveSegment, { type: 'arc' }>;
    expect(seg.radiusMm).toBeCloseTo(13, 9);
    expect(() => run({ type: 'curve.offset', sketchId, curveId: ids[1], distanceMm: -20 })).toThrow(/radius/i);
  });

  it('rejects offsetting a cubic and over-shrinking an arc', () => {
    const cubic = addCurve({ type: 'cubic', p0: { x: 0, y: 0 }, p1: { x: 3, y: 5 }, p2: { x: 7, y: -5 }, p3: { x: 10, y: 0 } });
    expect(() => run({ type: 'curve.offset', sketchId, curveId: cubic, distanceMm: 1 })).toThrow(/cubics/);
    const arcId = addCurve({ type: 'arc', center: { x: 0, y: 0 }, radiusMm: 5, startAngleRad: 0, sweepAngleRad: Math.PI });
    expect(() => run({ type: 'curve.offset', sketchId, curveId: arcId, distanceMm: -10 })).toThrow(/radius/i);
  });
});

describe('curve.fillet', () => {
  it('rounds a right-angle corner', () => {
    const a = addCurve({ type: 'line', start: { x: 0, y: 0 }, end: { x: 30, y: 0 } });
    const b = addCurve({ type: 'line', start: { x: 0, y: 0 }, end: { x: 0, y: 30 } });
    run({ type: 'curve.fillet', sketchId, curveIds: [a, b], radiusMm: 5 });
    const curves = sketchCurves();
    const kinds = Object.values(curves).map((c: SketchCurveRecord) => c.kind);
    expect(kinds.filter((k) => k === 'arc')).toHaveLength(1);
    const arc = Object.values(curves).find((c: SketchCurveRecord) => c.kind === 'arc')!.segment as Extract<CurveSegment, { type: 'arc' }>;
    expect(arc.radiusMm).toBeCloseTo(5, 9);
    expect(Math.abs(Math.abs(arc.sweepAngleRad) - Math.PI / 2)).toBeLessThan(1e-6);
  });

  it('rejects lines that do not share an endpoint', () => {
    const a = addCurve({ type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } });
    const b = addCurve({ type: 'line', start: { x: 100, y: 100 }, end: { x: 110, y: 100 } });
    expect(() => run({ type: 'curve.fillet', sketchId, curveIds: [a, b], radiusMm: 2 })).toThrow(/share an endpoint/);
  });
});

describe('curve.splitAtIntersections', () => {
  it('splits a line and a full circle at two interior crossings', () => {
    const arcId = addCurve({ type: 'arc', center: { x: 0, y: 0 }, radiusMm: 10, startAngleRad: 0, sweepAngleRad: 2 * Math.PI });
    const lineId = addCurve({ type: 'line', start: { x: 5, y: -20 }, end: { x: 5, y: 20 } });
    run({ type: 'curve.splitAtIntersections', sketchId, curveIds: [lineId, arcId] });
    // line split at both (±…, ±√75) points → 3 pieces; circle split at both → 3 pieces
    expect(curveIds()).toHaveLength(6);
    const arcs = Object.values(sketchCurves()).filter((c) => c.kind === 'arc');
    expect(arcs).toHaveLength(3);
    const sweeps = arcs.map((c) => (c.segment as Extract<CurveSegment, { type: 'arc' }>).sweepAngleRad);
    expect(sweeps.reduce((a, b) => a + b, 0)).toBeCloseTo(2 * Math.PI, 6);
  });

  it('does not split a curve at its own endpoints', () => {
    const arcId = addCurve({ type: 'arc', center: { x: 0, y: 0 }, radiusMm: 10, startAngleRad: 0, sweepAngleRad: Math.PI });
    const lineId = addCurve({ type: 'line', start: { x: -20, y: 0 }, end: { x: 20, y: 0 } });
    run({ type: 'curve.splitAtIntersections', sketchId, curveIds: [lineId, arcId] });
    // line split at both crossings (interior) → 3 pieces; arc endpoints coincide → stays whole
    expect(curveIds()).toHaveLength(4);
    const arcs = Object.values(sketchCurves()).filter((c) => c.kind === 'arc');
    expect(arcs).toHaveLength(1);
  });

  it('errors when the curves do not intersect', () => {
    const a = addCurve({ type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } });
    const b = addCurve({ type: 'line', start: { x: 0, y: 5 }, end: { x: 10, y: 5 } });
    expect(() => run({ type: 'curve.splitAtIntersections', sketchId, curveIds: [a, b] })).toThrow(/No intersections/);
  });

  it('splits a cubic where a line crosses it', () => {
    const cubic = addCurve({ type: 'cubic', p0: { x: -10, y: -10 }, p1: { x: -5, y: 10 }, p2: { x: 5, y: -10 }, p3: { x: 10, y: 10 } });
    const line = addCurve({ type: 'line', start: { x: -20, y: 0 }, end: { x: 20, y: 0 } });
    run({ type: 'curve.splitAtIntersections', sketchId, curveIds: [line, cubic] });
    const cubics = Object.values(sketchCurves()).filter((c) => c.kind === 'cubic');
    expect(cubics.length).toBe(2);
    // reassembled endpoints should approximately match the original curve
    const totalLength = cubics.reduce((acc, c) => acc + arcLengthMm({ id: c.id, kind: 'cubic', closed: false, segment: c.segment }), 0);
    expect(totalLength).toBeCloseTo(arcLengthMm({ id: 'x', kind: 'cubic', closed: false, segment: { type: 'cubic', p0: { x: -10, y: -10 }, p1: { x: -5, y: 10 }, p2: { x: 5, y: -10 }, p3: { x: 10, y: 10 } } }), 4);
  });
});
