import type { RenderedCurve } from '../sketchGeometry';
import type { Vec2 } from '../../math/vector';

export type SnapKind = 'endpoint' | 'midpoint' | 'center' | 'grid' | 'guide';

export interface SnapResult {
  point: Vec2;
  kind: SnapKind;
}

export interface Guide {
  id: string;
  axis: 'v' | 'h';
  /** World coordinate of the guide line (x for vertical guides, y for horizontal). */
  pos: number;
}

export interface ThreadSnapPoints {
  endpoints: Vec2[];
  midpoints: Vec2[];
  centers: Vec2[];
}

const dist2 = (a: Vec2, b: Vec2) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
};

export function collectSnapPoints(curves: RenderedCurve[]): ThreadSnapPoints {
  const endpoints: Vec2[] = [];
  const midpoints: Vec2[] = [];
  const centers: Vec2[] = [];
  for (const curve of curves) {
    const pts = curve.points;
    if (pts.length === 0) continue;
    endpoints.push(pts[0]);
    if (!curve.closed) endpoints.push(pts[pts.length - 1]);
    if (curve.segment.type === 'arc') {
      centers.push(curve.segment.center);
      const midAngle = curve.segment.startAngleRad + curve.segment.sweepAngleRad / 2;
      midpoints.push({
        x: curve.segment.center.x + curve.segment.radiusMm * Math.cos(midAngle),
        y: curve.segment.center.y + curve.segment.radiusMm * Math.sin(midAngle)
      });
    } else if (curve.segment.type === 'line') {
      const s = curve.segment;
      midpoints.push({ x: (s.start.x + s.end.x) / 2, y: (s.start.y + s.end.y) / 2 });
    } else {
      midpoints.push(pts[Math.floor(pts.length / 2)]);
    }
  }
  return { endpoints, midpoints, centers };
}

export interface SnapOptions {
  curves: RenderedCurve[];
  gridStep: number;
  guides: Guide[];
  /** Snap tolerance in mm. */
  toleranceMm: number;
  /** Allow snapping to the grid intersections. */
  grid?: boolean;
}

/** Snap a world point to the nearest snap target, or null. */
export function findSnap(world: Vec2, options: SnapOptions): SnapResult | null {
  const { curves, gridStep, guides, toleranceMm, grid = true } = options;
  const tol2 = toleranceMm * toleranceMm;
  const snapPoints = collectSnapPoints(curves);

  for (const kind of ['endpoint', 'midpoint', 'center'] as const) {
    const list = kind === 'endpoint' ? snapPoints.endpoints : kind === 'midpoint' ? snapPoints.midpoints : snapPoints.centers;
    let best: Vec2 | null = null;
    let bestD = tol2;
    for (const p of list) {
      const d = dist2(world, p);
      if (d <= bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) return { point: best, kind };
  }

  for (const guide of guides) {
    const d = guide.axis === 'v' ? Math.abs(world.x - guide.pos) : Math.abs(world.y - guide.pos);
    if (d <= toleranceMm) {
      return {
        point: guide.axis === 'v' ? { x: guide.pos, y: world.y } : { x: world.x, y: guide.pos },
        kind: 'guide'
      };
    }
  }

  if (grid && gridStep > 0) {
    const gx = Math.round(world.x / gridStep) * gridStep;
    const gy = Math.round(world.y / gridStep) * gridStep;
    if (dist2(world, { x: gx, y: gy }) <= tol2) return { point: { x: gx, y: gy }, kind: 'grid' };
  }

  return null;
}

const TAU = Math.PI * 2;

/** Closed-form nearest point on a line: orthogonal projection clamped to [0, 1]. */
function nearestOnLine(seg: { start: Vec2; end: Vec2 }, p: Vec2): { t: number; point: Vec2; distance: number } {
  const dx = seg.end.x - seg.start.x;
  const dy = seg.end.y - seg.start.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - seg.start.x) * dx + (p.y - seg.start.y) * dy) / len2));
  const point = { x: seg.start.x + dx * t, y: seg.start.y + dy * t };
  return { t, point, distance: Math.sqrt(dist2(p, point)) };
}

/** Closed-form nearest point on a circular arc (clamped to the swept range). */
function nearestOnArc(seg: { center: Vec2; radiusMm: number; startAngleRad: number; sweepAngleRad: number }, p: Vec2): { t: number; point: Vec2; distance: number } {
  const sign = seg.sweepAngleRad >= 0 ? 1 : -1;
  const span = Math.abs(seg.sweepAngleRad);
  const ang = Math.atan2(p.y - seg.center.y, p.x - seg.center.x);
  // angular distance from arc start, measured along the sweep direction, in [0, TAU)
  let rel = sign * (ang - seg.startAngleRad);
  rel = ((rel % TAU) + TAU) % TAU;
  const point = (a: number): Vec2 => ({ x: seg.center.x + seg.radiusMm * Math.cos(a), y: seg.center.y + seg.radiusMm * Math.sin(a) });
  let t: number;
  if (rel <= span) {
    t = rel / span;
  } else if (TAU - rel < rel - span) {
    t = 0; // closer to the start cap
  } else {
    t = 1; // closer to the end cap
  }
  if (!Number.isFinite(t)) t = 0;
  const a = seg.startAngleRad + sign * t * span;
  const pt = point(a);
  return { t, point: pt, distance: Math.sqrt(dist2(p, pt)) };
}

/** Sampled point of a curve nearest to `p` (for the knife tool). Lines and arcs are exact; cubics use golden-section refinement. */
export function nearestOnCurve(curve: RenderedCurve, p: Vec2): { t: number; point: Vec2; distance: number } {
  const seg0 = curve.segment;
  if (seg0.type === 'line') return nearestOnLine(seg0, p);
  if (seg0.type === 'arc') return nearestOnArc(seg0, p);
  const pts = curve.points;
  let best = { t: 0, point: pts[0], distance: Infinity };
  const n = Math.max(pts.length - 1, 1);
  for (let i = 0; i < pts.length; i += 1) {
    const d = dist2(p, pts[i]);
    if (d < best.distance) best = { t: Math.min(1, i / n), point: pts[i], distance: d };
  }
  // Golden-section refine on the best segment
  const i0 = Math.max(0, Math.floor(best.t * n) - 1);
  const i1 = Math.min(pts.length - 1, i0 + 2);
  let a = i0 / n;
  let b = i1 / n;
  const seg = curve.segment;
  const pointAt = (t: number): Vec2 => {
    // sample the analytic segment at t
    if (seg.type === 'line') {
      return { x: seg.start.x + (seg.end.x - seg.start.x) * t, y: seg.start.y + (seg.end.y - seg.start.y) * t };
    }
    if (seg.type === 'arc') {
      const ang = seg.startAngleRad + seg.sweepAngleRad * t;
      return { x: seg.center.x + seg.radiusMm * Math.cos(ang), y: seg.center.y + seg.radiusMm * Math.sin(ang) };
    }
    const v = 1 - t;
    return {
      x: v * v * v * seg.p0.x + 3 * v * v * t * seg.p1.x + 3 * v * t * t * seg.p2.x + t * t * t * seg.p3.x,
      y: v * v * v * seg.p0.y + 3 * v * v * t * seg.p1.y + 3 * v * t * t * seg.p2.y + t * t * t * seg.p3.y
    };
  };
  const gr = (Math.sqrt(5) - 1) / 2;
  let c = b - gr * (b - a);
  let d = a + gr * (b - a);
  for (let i = 0; i < 24; i += 1) {
    const fc = dist2(p, pointAt(c));
    const fd = dist2(p, pointAt(d));
    if (fc < fd) {
      b = d;
      d = c;
      c = b - gr * (b - a);
    } else {
      a = c;
      c = d;
      d = a + gr * (b - a);
    }
  }
  const t = (a + b) / 2;
  const point = pointAt(t);
  return { t, point, distance: Math.sqrt(dist2(p, point)) };
}
