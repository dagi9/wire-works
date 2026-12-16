import type { CurveSegment, LineSegment, CubicSegment, ArcSegment } from '../geometry/curves';
import { add2, scale2, sub2, type Vec2 } from '../math/vector';

export interface PenAnchor {
  p: Vec2;
  hIn?: Vec2;
  hOut?: Vec2;
  mirror: boolean;
}

export const ENDPOINT_EPS = 1e-9;
export const DEFAULT_CURVE_SPLIT_T = 0.5;
export const CURVE_SPLIT_POSITION_ERROR = 'Curve split position must be between 0 and 1 (exclusive)';

export function isValidCurveSplitPosition(t: number): boolean {
  return Number.isFinite(t) && t > 0 && t < 1;
}

export function pointsClose(a: Vec2, b: Vec2, eps = ENDPOINT_EPS): boolean {
  return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;
}

/** Build the segment between two pen anchors (line if neither carries a handle). */
export function segmentFromAnchors(a: PenAnchor, b: PenAnchor): CurveSegment {
  if (!a.hOut && !b.hIn) return { type: 'line', start: a.p, end: b.p };
  return {
    type: 'cubic',
    p0: a.p,
    p1: a.hOut ?? { ...a.p },
    p2: b.hIn ?? { ...b.p },
    p3: b.p
  };
}

export function segmentEndpoints(segment: CurveSegment): [Vec2, Vec2] {
  switch (segment.type) {
    case 'line':
      return [segment.start, segment.end];
    case 'cubic':
      return [segment.p0, segment.p3];
    case 'arc': {
      const s = pointOnArc(segment, segment.startAngleRad);
      const e = pointOnArc(segment, segment.startAngleRad + segment.sweepAngleRad);
      return [s, e];
    }
  }
}

export function pointOnArc(arc: ArcSegment, angleRad: number): Vec2 {
  return {
    x: arc.center.x + arc.radiusMm * Math.cos(angleRad),
    y: arc.center.y + arc.radiusMm * Math.sin(angleRad)
  };
}

/** Move one endpoint of a line/cubic. Returns null for arcs (unsupported). */
export function moveAnchor(segment: CurveSegment, which: 'start' | 'end', delta: Vec2): CurveSegment | null {
  if (segment.type === 'line') {
    return which === 'start'
      ? { ...segment, start: add2(segment.start, delta) }
      : { ...segment, end: add2(segment.end, delta) };
  }
  if (segment.type === 'cubic') {
    return which === 'start'
      ? { ...segment, p0: add2(segment.p0, delta), p1: add2(segment.p1, delta) }
      : { ...segment, p3: add2(segment.p3, delta), p2: add2(segment.p2, delta) };
  }
  return null;
}

/** Handle positions of a cubic, or null otherwise. `which` selects the out-handle of start or the in-handle of end. */
export function handleOf(segment: CurveSegment, which: 'start' | 'end'): Vec2 | null {
  if (segment.type !== 'cubic') return null;
  return which === 'start' ? segment.p1 : segment.p2;
}

/** Set a cubic handle. `smooth` mirrors the opposite handle of the SAME anchor if both exist within the segment. */
export function setHandle(segment: CurveSegment, which: 'start' | 'end', pos: Vec2): CurveSegment | null {
  if (segment.type !== 'cubic') return null;
  return which === 'start' ? { ...segment, p1: pos } : { ...segment, p2: pos };
}

/** Direction from `anchor` to `handle`, unit length; zero vector if coincident. */
export function handleDirection(anchor: Vec2, handle: Vec2): Vec2 {
  const d = sub2(handle, anchor);
  const len = Math.hypot(d.x, d.y);
  return len === 0 ? { x: 0, y: 0 } : scale2(d, 1 / len);
}

/** Mirror helper: given the anchor and the just-dragged handle, place the partner handle on the opposite ray keeping its length. */
export function mirrorHandle(anchor: Vec2, dragged: Vec2, partnerLength: number): Vec2 {
  const d = handleDirection(anchor, dragged);
  if (d.x === 0 && d.y === 0) return { ...anchor };
  return { x: anchor.x - d.x * partnerLength, y: anchor.y - d.y * partnerLength };
}

/** De Casteljau split. For lines: linear interpolation. Arcs are not splittable. */
export function splitSegment(segment: CurveSegment, t: number): [CurveSegment, CurveSegment] | null {
  if (!(t > 0 && t < 1)) return null;
  if (segment.type === 'line') {
    const mid = { x: segment.start.x + (segment.end.x - segment.start.x) * t, y: segment.start.y + (segment.end.y - segment.start.y) * t };
    const a: LineSegment = { type: 'line', start: segment.start, end: mid };
    const b: LineSegment = { type: 'line', start: mid, end: segment.end };
    return [a, b];
  }
  if (segment.type === 'arc') {
    const sweep1 = segment.sweepAngleRad * t;
    return [
      { ...segment, sweepAngleRad: sweep1 },
      { ...segment, startAngleRad: segment.startAngleRad + sweep1, sweepAngleRad: segment.sweepAngleRad - sweep1 }
    ];
  }
  if (segment.type !== 'cubic') return null;
  const lerp = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const q0 = lerp(segment.p0, segment.p1);
  const q1 = lerp(segment.p1, segment.p2);
  const q2 = lerp(segment.p2, segment.p3);
  const r0 = lerp(q0, q1);
  const r1 = lerp(q1, q2);
  const s = lerp(r0, r1);
  const first: CubicSegment = { type: 'cubic', p0: segment.p0, p1: q0, p2: r0, p3: s };
  const second: CubicSegment = { type: 'cubic', p0: s, p1: r1, p2: q2, p3: segment.p3 };
  return [first, second];
}

/** Convert an arc to a chain of cubic Béziers (max sweep per cubic). */
export function arcToCubics(arc: ArcSegment, maxStepRad = Math.PI / 2): import('./curves').CubicSegment[] {
  const total = arc.sweepAngleRad;
  const n = Math.max(1, Math.ceil(Math.abs(total) / maxStepRad));
  const step = total / n;
  const point = (angle: number) => ({
    x: arc.center.x + arc.radiusMm * Math.cos(angle),
    y: arc.center.y + arc.radiusMm * Math.sin(angle)
  });
  const tangent = (angle: number) => ({ x: -Math.sin(angle), y: Math.cos(angle) });
  const out: import('./curves').CubicSegment[] = [];
  for (let i = 0; i < n; i += 1) {
    const a0 = arc.startAngleRad + i * step;
    const a1 = a0 + step;
    const kappa = (4 / 3) * Math.tan(step / 4);
    const p0 = point(a0);
    const p3 = point(a1);
    const t0 = tangent(a0);
    const t1 = tangent(a1);
    out.push({
      type: 'cubic',
      p0,
      p1: { x: p0.x + kappa * arc.radiusMm * t0.x, y: p0.y + kappa * arc.radiusMm * t0.y },
      p2: { x: p3.x - kappa * arc.radiusMm * t1.x, y: p3.y - kappa * arc.radiusMm * t1.y },
      p3
    });
  }
  return out;
}

/** Split a segment at multiple sorted parameters in (0,1). Returns 1..n+1 segments. */
export function splitAtMany(segment: CurveSegment, ts: number[]): CurveSegment[] {
  const sorted = [...new Set(ts.filter((t) => t > 0 && t < 1))].sort((a, b) => a - b);
  if (sorted.length === 0) return [segment];
  const pieces: CurveSegment[] = [];
  let rest: CurveSegment = segment;
  let offset = 0; // fraction of the ORIGINAL segment already consumed
  for (const t of sorted) {
    const local = (t - offset) / (1 - offset);
    const [first, second] = splitSegment(rest, local) ?? [rest, rest];
    pieces.push(first);
    rest = second;
    offset = t;
  }
  pieces.push(rest);
  return pieces;
}

export function segmentLengthApprox(segment: CurveSegment): number {
  // Exact for line/arc; Simpson for cubic.
  if (segment.type === 'line') return Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
  if (segment.type === 'arc') return Math.abs(segment.sweepAngleRad) * segment.radiusMm;
  const f = (t: number) => {
    const v = 1 - t;
    const dx = 3 * v * v * (segment.p1.x - segment.p0.x) + 6 * v * t * (segment.p2.x - segment.p1.x) + 3 * t * t * (segment.p3.x - segment.p2.x);
    const dy = 3 * v * v * (segment.p1.y - segment.p0.y) + 6 * v * t * (segment.p2.y - segment.p1.y) + 3 * t * t * (segment.p3.y - segment.p2.y);
    return Math.hypot(dx, dy);
  };
  const n = 64;
  const h = 1 / n;
  let sum = f(0) + f(1);
  for (let i = 1; i < n; i += 1) sum += (i % 2 === 0 ? 2 : 4) * f(i * h);
  return (sum * h) / 3;
}
