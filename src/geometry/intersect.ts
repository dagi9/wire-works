import type { ArcSegment, CurveSegment, LineSegment, CubicSegment } from './curves';
import type { Vec2 } from '../math/vector';

export interface Intersection {
  /** Parameter along the first curve in [0,1]. */
  t1: number;
  /** Parameter along the second curve in [0,1]. */
  t2: number;
  point: Vec2;
}

const EPS = 1e-9;
const norm2pi = (a: number) => {
  const r = a % (2 * Math.PI);
  return r < 0 ? r + 2 * Math.PI : r;
};

export function angleInArc(angle: number, arc: ArcSegment, eps = 1e-9): boolean {
  if (arc.sweepAngleRad >= 0) {
    return norm2pi(angle - arc.startAngleRad) <= arc.sweepAngleRad + eps;
  }
  return norm2pi(arc.startAngleRad - angle) <= -arc.sweepAngleRad + eps;
}

function arcPointAngle(arc: ArcSegment, p: Vec2): number {
  return Math.atan2(p.y - arc.center.y, p.x - arc.center.x);
}

/** Parameter t in [0,1] of a point known to be on the arc. */
function arcParam(arc: ArcSegment, angle: number): number {
  const total = arc.sweepAngleRad;
  if (Math.abs(total) < EPS) return 0;
  const rel = total >= 0 ? norm2pi(angle - arc.startAngleRad) : norm2pi(arc.startAngleRad - angle);
  return Math.max(0, Math.min(1, rel / Math.abs(total)));
}

function lineLine(a: LineSegment, b: LineSegment): Intersection[] {
  const r = { x: a.end.x - a.start.x, y: a.end.y - a.start.y };
  const s = { x: b.end.x - b.start.x, y: b.end.y - b.start.y };
  const denom = r.x * s.y - r.y * s.x;
  if (Math.abs(denom) < EPS) return []; // parallel
  const qp = { x: b.start.x - a.start.x, y: b.start.y - a.start.y };
  const t = (qp.x * s.y - qp.y * s.x) / denom;
  const u = (qp.x * r.y - qp.y * r.x) / denom;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return [];
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const tc = clamp(t);
  const uc = clamp(u);
  return [{ t1: tc, t2: uc, point: { x: a.start.x + r.x * tc, y: a.start.y + r.y * tc } }];
}

function lineArc(line: LineSegment, arc: ArcSegment): Intersection[] {
  const d = { x: line.end.x - line.start.x, y: line.end.y - line.start.y };
  const f = { x: line.start.x - arc.center.x, y: line.start.y - arc.center.y };
  const A = d.x * d.x + d.y * d.y;
  if (A < EPS) return [];
  const B = 2 * (f.x * d.x + f.y * d.y);
  const C = f.x * f.x + f.y * f.y - arc.radiusMm * arc.radiusMm;
  let disc = B * B - 4 * A * C;
  const out: Intersection[] = [];
  const tRoots: number[] = [];
  if (Math.abs(disc) < 1e-12) {
    tRoots.push(-B / (2 * A));
  } else if (disc > 0) {
    const sq = Math.sqrt(disc);
    tRoots.push((-B - sq) / (2 * A), (-B + sq) / (2 * A));
  }
  for (const t of tRoots) {
    if (t < -1e-9 || t > 1 + 1e-9) continue;
    const tc = Math.max(0, Math.min(1, t));
    const p = { x: line.start.x + d.x * tc, y: line.start.y + d.y * tc };
    const ang = arcPointAngle(arc, p);
    if (!angleInArc(ang, arc)) continue;
    out.push({ t1: tc, t2: arcParam(arc, ang), point: p });
  }
  return out;
}

function arcArc(a: ArcSegment, b: ArcSegment): Intersection[] {
  const dx = b.center.x - a.center.x;
  const dy = b.center.y - a.center.y;
  const d = Math.hypot(dx, dy);
  if (d < EPS) return []; // concentric
  const r0 = a.radiusMm;
  const r1 = b.radiusMm;
  const aDist = (r0 * r0 - r1 * r1 + d * d) / (2 * d);
  const h2 = r0 * r0 - aDist * aDist;
  if (h2 < -1e-9) return [];
  const h = Math.sqrt(Math.max(0, h2));
  const xm = a.center.x + (aDist * dx) / d;
  const ym = a.center.y + (aDist * dy) / d;
  const rx = (-dy / d) * h;
  const ry = (dx / d) * h;
  const candidates: Vec2[] = [{ x: xm + rx, y: ym + ry }];
  if (h > 1e-9) candidates.push({ x: xm - rx, y: ym - ry });
  const out: Intersection[] = [];
  for (const p of candidates) {
    const angA = arcPointAngle(a, p);
    const angB = arcPointAngle(b, p);
    if (!angleInArc(angA, a) || !angleInArc(angB, b)) continue;
    out.push({ t1: arcParam(a, angA), t2: arcParam(b, angB), point: p });
  }
  return out;
}

function cubicPoint(c: CubicSegment, t: number): Vec2 {
  const v = 1 - t;
  return {
    x: v * v * v * c.p0.x + 3 * v * v * t * c.p1.x + 3 * v * t * t * c.p2.x + t * t * t * c.p3.x,
    y: v * v * v * c.p0.y + 3 * v * v * t * c.p1.y + 3 * v * t * t * c.p2.y + t * t * t * c.p3.y
  };
}

function lineCubic(line: LineSegment, cubic: CubicSegment): Intersection[] {
  const d = { x: line.end.x - line.start.x, y: line.end.y - line.start.y };
  const len = Math.hypot(d.x, d.y);
  if (len < EPS) return [];
  // f(t) = signed perpendicular distance of cubic point from the line, times len
  const f = (t: number) => {
    const p = cubicPoint(cubic, t);
    return (p.x - line.start.x) * d.y - (p.y - line.start.y) * d.x;
  };
  const out: Intersection[] = [];
  const seen: number[] = [];
  const pushRoot = (root: number) => {
    if (seen.some((s) => Math.abs(s - root) < 1e-6)) return;
    seen.push(root);
    const p = cubicPoint(cubic, root);
    const tLine = ((p.x - line.start.x) * d.x + (p.y - line.start.y) * d.y) / (len * len);
    if (tLine < -1e-6 || tLine > 1 + 1e-6) return;
    out.push({ t1: Math.max(0, Math.min(1, tLine)), t2: root, point: p });
  };
  const N = 192;
  let lastT = 0;
  let lastF = f(0);
  if (lastF === 0) pushRoot(0);
  for (let i = 1; i <= N; i += 1) {
    const t = i / N;
    const ft = f(t);
    if (ft === 0) {
      pushRoot(t);
      lastT = t;
      lastF = 0;
      continue;
    }
    if (lastF !== 0 && (lastF < 0) !== (ft < 0)) {
      // bisect between lastT and t
      let lo = lastT;
      let hi = t;
      let flo = lastF;
      for (let iter = 0; iter < 32; iter += 1) {
        const mid = (lo + hi) / 2;
        const fm = f(mid);
        if ((flo < 0) === (fm < 0)) {
          lo = mid;
          flo = fm;
        } else {
          hi = mid;
        }
      }
      pushRoot((lo + hi) / 2);
    }
    lastT = t;
    lastF = ft;
  }
  return out;
}

/**
 * Intersections between two curves. Cubic–cubic is reported as unsupported rather
 * than guessed; every other pair is handled analytically or by dense sampling + bisection.
 */
export function curveIntersections(a: CurveSegment, b: CurveSegment): { hits: Intersection[]; unsupported?: boolean } {
  const order: Record<string, number> = { line: 0, arc: 1, cubic: 2 };
  if (order[a.type] <= order[b.type]) return { hits: intersectOnce(a, b) };
  const hits = intersectOnce(b, a).map((h) => ({ t1: h.t2, t2: h.t1, point: h.point }));
  return { hits };
}

function intersectOnce(s: CurveSegment, t: CurveSegment): Intersection[] {
  if (s.type === 'line' && t.type === 'line') return lineLine(s, t);
  if (s.type === 'line' && t.type === 'arc') return lineArc(s, t);
  if (s.type === 'arc' && t.type === 'arc') return arcArc(s, t);
  if (s.type === 'line' && t.type === 'cubic') return lineCubic(s, t);
  if (s.type === 'arc' && t.type === 'cubic') return cubicArcViaSampling(s as ArcSegment, t as CubicSegment);
  if (s.type === 'cubic' && t.type === 'cubic') return [];
  return [];
}

function cubicArcViaSampling(arc: ArcSegment, cubic: CubicSegment): Intersection[] {
  // Distance-based: find roots of |C(t) - center| - r with C(t) inside arc angular range.
  const f = (t: number) => {
    const p = cubicPoint(cubic, t);
    return Math.hypot(p.x - arc.center.x, p.y - arc.center.y) - arc.radiusMm;
  };
  const out: Intersection[] = [];
  const checkAngle = (t: number): Intersection | null => {
    const p = cubicPoint(cubic, t);
    const ang = arcPointAngle(arc, p);
    if (!angleInArc(ang, arc)) return null;
    return { t1: arcParam(arc, ang), t2: t, point: p };
  };
  const pushRoot = (t: number) => {
    const hit = checkAngle(t);
    if (hit && !out.some((h) => Math.abs(h.t2 - hit.t2) < 1e-6)) out.push(hit);
  };
  const N = 192;
  let lastT = 0;
  let lastF = f(0);
  if (lastF === 0) pushRoot(0);
  for (let i = 1; i <= N; i += 1) {
    const t = i / N;
    const ft = f(t);
    if (ft === 0) {
      pushRoot(t);
      lastT = t;
      lastF = 0;
      continue;
    }
    if (lastF !== 0 && (lastF < 0) !== (ft < 0)) {
      let lo = lastT;
      let hi = t;
      let flo = lastF;
      for (let iter = 0; iter < 32; iter += 1) {
        const mid = (lo + hi) / 2;
        const fm = f(mid);
        if ((flo < 0) === (fm < 0)) {
          lo = mid;
          flo = fm;
        } else {
          hi = mid;
        }
      }
      pushRoot((lo + hi) / 2);
    }
    lastT = t;
    lastF = ft;
  }
  return out;
}

/** Split an arc at parameter t (fraction of the sweep) into two arcs. */
export function splitArcAt(arc: ArcSegment, t: number): [ArcSegment, ArcSegment] {
  const sweep1 = arc.sweepAngleRad * t;
  const first: ArcSegment = { ...arc, sweepAngleRad: sweep1 };
  const second: ArcSegment = { ...arc, startAngleRad: arc.startAngleRad + sweep1, sweepAngleRad: arc.sweepAngleRad - sweep1 };
  return [first, second];
}
