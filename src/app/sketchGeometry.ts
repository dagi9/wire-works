import { arcLengthMm, sampleCurve, type Curve, type CurveSegment } from '../geometry/curves';
import type { SketchCurveRecord, SketchObject } from '../domain/objects';
import type { Vec2 } from '../math/vector';

export interface RenderedCurve {
  id: string;
  sketchId: string;
  kind: 'line' | 'arc' | 'cubic';
  closed: boolean;
  points: Vec2[];
  lengthMm: number;
  wireDiameterMm?: number;
  /** Raw analytic segment for direct manipulation; rendering uses `points`. */
  segment: CurveSegment;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function toCurve(sketchId: string, record: SketchCurveRecord): Curve {
  return { id: record.id, kind: record.kind, closed: record.closed, segment: record.segment };
}

export const MAX_SAMPLE_POINTS = 257;
/** Chordal-error target for adaptive cubic flattening, in mm. */
const FLATNESS_TOLERANCE_MM = 0.05;

type Cubic = Extract<CurveSegment, { type: 'cubic' }>;

function pointDistToLine(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs((p.y - a.y) * dx - (p.x - a.x) * dy) / len;
}

function splitCubic(s: Cubic): [Cubic, Cubic] {
  const p01 = { x: (s.p0.x + s.p1.x) / 2, y: (s.p0.y + s.p1.y) / 2 };
  const p12 = { x: (s.p1.x + s.p2.x) / 2, y: (s.p1.y + s.p2.y) / 2 };
  const p23 = { x: (s.p2.x + s.p3.x) / 2, y: (s.p2.y + s.p3.y) / 2 };
  const p012 = { x: (p01.x + p12.x) / 2, y: (p01.y + p12.y) / 2 };
  const p123 = { x: (p12.x + p23.x) / 2, y: (p12.y + p23.y) / 2 };
  const mid = { x: (p012.x + p123.x) / 2, y: (p012.y + p123.y) / 2 };
  return [
    { type: 'cubic', p0: s.p0, p1: p01, p2: p012, p3: mid },
    { type: 'cubic', p0: mid, p1: p123, p2: p23, p3: s.p3 }
  ];
}

/**
 * Adaptive sample count for a cubic: recursively subdivide until every leaf is flat enough
 * (chord error ≤ 0.05 mm) or the point budget is exhausted. A nearly-straight cubic gets
 * very few samples; a wiggle-dense one scales up to MAX_SAMPLE_POINTS.
 */
export function cubicSampleCount(segment: Cubic, budget = MAX_SAMPLE_POINTS): number {
  let leaves = 0;
  const stack: Cubic[] = [segment];
  let guard = 0;
  while (stack.length > 0) {
    const s = stack.pop() as Cubic;
    guard += 1;
    const flat =
      Math.max(pointDistToLine(s.p1, s.p0, s.p3), pointDistToLine(s.p2, s.p0, s.p3)) <= FLATNESS_TOLERANCE_MM;
    if (flat || guard > 4096) {
      leaves += 1;
      continue;
    }
    const [a, b] = splitCubic(s);
    stack.push(a, b);
    if (leaves + stack.length >= budget) {
      // Cheap bail-out: budget exhausted, count what we have and stop subdividing.
      leaves += stack.length;
      return Math.min(leaves + 1, budget);
    }
  }
  return Math.min(leaves + 1, budget);
}

export function renderSketch(sketch: SketchObject, opts: { includeHidden?: boolean } = {}): RenderedCurve[] {
  return sketch.curveIds.flatMap((id) => {
    const record = sketch.curves[id];
    if (!opts.includeHidden && record.visible === false) return [];
    const curve = toCurve(sketch.id, record);
    const samples =
      record.segment.type === 'line'
        ? 2
        : record.segment.type === 'arc'
          ? Math.min(MAX_SAMPLE_POINTS - 1, Math.max(12, Math.ceil((Math.abs(record.segment.sweepAngleRad) / (Math.PI / 48)))))
          : Math.min(MAX_SAMPLE_POINTS - 1, cubicSampleCount(record.segment));
    return {
      id: record.id,
      sketchId: sketch.id,
      kind: record.kind,
      closed: record.closed,
      points: sampleCurve(curve, samples),
      lengthMm: arcLengthMm(curve),
      wireDiameterMm: record.wireDiameterMm,
      segment: record.segment
    };
  });
}

export function boundsOfCurves(curves: RenderedCurve[]): Bounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const curve of curves) {
    for (const p of curve.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

export function projectCurves(sketches: SketchObject[], opts: { includeHidden?: boolean } = {}): RenderedCurve[] {
  return sketches.flatMap((sketch) => renderSketch(sketch, opts));
}
