import type { CubicSegment, CurveSegment } from '../../geometry/curves';
import type { Vec2 } from '../../math/vector';
import { dedupePoints } from './stabilizer';

/**
 * E27 — a freehand gesture becomes real geometry.
 *
 * The maker draws a gesture; the app has to turn it into **editable** curves —
 * Béziers with anchors and handles, not a frozen polyline. The fit is a
 * centripetal Catmull–Rom spline:
 *
 *   - the raw trail is resampled at a fixed spacing, so the anchors do not
 *     pile up where the hand was slow;
 *   - the spline passes **exactly** through those anchors, so the curve stays
 *     where the hand was;
 *   - centripetal (α = 0.5) instead of uniform parameterisation, because the
 *     uniform one overshoots and loops when two anchors are close together —
 *     the very thing a freehand trail does all the time.
 */

export interface FitSplineOptions {
  /** Maximum distance between two fitted anchors (mm). */
  maxSegmentLengthMm: number;
  /** Catmull–Rom parameter: 0.5 = centripetal, 1 = uniform. */
  alpha: number;
}

export const DEFAULT_FIT_SPLINE_OPTIONS: FitSplineOptions = {
  maxSegmentLengthMm: 4,
  alpha: 0.5
};

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Walk a polyline and emit a point every `spacingMm`, keeping the last point
 * of the trail exactly.
 */
export function resamplePolyline(points: Vec2[], spacingMm: number): Vec2[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [{ ...points[0] }];
  const spacing = Math.max(1e-6, spacingMm);
  const out: Vec2[] = [{ ...points[0] }];
  let carry = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const length = distance(a, b);
    if (length <= 1e-12) continue;
    let position = spacing - carry;
    while (position <= length) {
      const t = position / length;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      position += spacing;
    }
    carry = length - (position - spacing);
  }
  const last = points[points.length - 1];
  const tail = out[out.length - 1];
  if (distance(tail, last) > spacing * 0.25) out.push({ ...last });
  else out[out.length - 1] = { ...last };
  return out;
}

/** The phantom point before/after the ends: the end mirrored in its neighbour. */
function reflect(anchor: Vec2, neighbour: Vec2): Vec2 {
  return { x: 2 * anchor.x - neighbour.x, y: 2 * anchor.y - neighbour.y };
}

/**
 * The two control points of the Bézier that replaces one Catmull–Rom span.
 * Non-uniform (centripetal) formulation: the knots follow the distances.
 */
export function catmullRomControls(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, alpha = 0.5): [Vec2, Vec2] {
  const exponent = alpha <= 0 ? 0 : alpha;
  const d01 = Math.max(1e-6, Math.pow(distance(p0, p1), exponent));
  const d12 = Math.max(1e-6, Math.pow(distance(p1, p2), exponent));
  const d23 = Math.max(1e-6, Math.pow(distance(p2, p3), exponent));
  const t0 = 0;
  const t1 = t0 + d01;
  const t2 = t1 + d12;
  const t3 = t2 + d23;

  const m1x = (p1.x - p0.x) / (t1 - t0) - (p2.x - p0.x) / (t2 - t0) + (p2.x - p1.x) / (t2 - t1);
  const m1y = (p1.y - p0.y) / (t1 - t0) - (p2.y - p0.y) / (t2 - t0) + (p2.y - p1.y) / (t2 - t1);
  const m2x = (p3.x - p1.x) / (t3 - t1) - (p3.x - p2.x) / (t3 - t2) + (p2.x - p1.x) / (t2 - t1);
  const m2y = (p3.y - p1.y) / (t3 - t1) - (p3.y - p2.y) / (t3 - t2) + (p2.y - p1.y) / (t2 - t1);

  const span = (t2 - t1) / 3;
  return [
    { x: p1.x + m1x * span, y: p1.y + m1y * span },
    { x: p2.x - m2x * span, y: p2.y - m2y * span }
  ];
}

/**
 * Fit smooth Bézier segments to a trail of points.
 *
 * The result is a chain: the end of every segment is the start of the next,
 * and every anchor of the chain lies on the input trail.
 */
export function fitSpline(points: Vec2[], options: Partial<FitSplineOptions> = {}): CurveSegment[] {
  const spacing = options.maxSegmentLengthMm ?? DEFAULT_FIT_SPLINE_OPTIONS.maxSegmentLengthMm;
  const alpha = options.alpha ?? DEFAULT_FIT_SPLINE_OPTIONS.alpha;
  const clean = dedupePoints(points);
  if (clean.length < 2) return [];

  const anchors = resamplePolyline(clean, spacing);
  if (anchors.length < 2) return [];

  const segments: CurveSegment[] = [];
  for (let i = 0; i < anchors.length - 1; i += 1) {
    const p0 = i > 0 ? anchors[i - 1] : reflect(anchors[0], anchors[1]);
    const p1 = anchors[i];
    const p2 = anchors[i + 1];
    const p3 = i + 2 < anchors.length ? anchors[i + 2] : reflect(anchors[anchors.length - 1], anchors[anchors.length - 2]);
    const [c1, c2] = catmullRomControls(p0, p1, p2, p3, alpha);
    const segment: CubicSegment = { type: 'cubic', p0: p1, p1: c1, p2: c2, p3: p2 };
    segments.push(segment);
  }
  return segments;
}

/** The anchors a fitted chain runs through (the start of every segment). */
export function splineAnchors(segments: CurveSegment[]): Vec2[] {
  return segments.map((segment) => (segment.type === 'cubic' ? segment.p0 : { x: 0, y: 0 }));
}
