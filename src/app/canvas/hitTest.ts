import type { Vec2 } from '../../math/vector';
import type { RenderedCurve } from '../sketchGeometry';
import type { RenderedComponent } from '../componentRendering';

export function distanceToSegmentMm(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  let t = lenSq === 0 ? 0 : ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  return Math.hypot(p.x - cx, p.y - cy);
}

export function minDistanceToCurveMm(curve: RenderedCurve, p: Vec2): number {
  let best = Infinity;
  const pts = curve.points;
  for (let i = 0; i < pts.length - 1; i++) {
    best = Math.min(best, distanceToSegmentMm(p, pts[i], pts[i + 1]));
  }
  if (curve.closed && pts.length > 1) {
    best = Math.min(best, distanceToSegmentMm(p, pts[pts.length - 1], pts[0]));
  }
  return best;
}

/** Nearest curve within `toleranceMm`, or undefined. */
export function pickCurve(curves: RenderedCurve[], p: Vec2, toleranceMm: number): RenderedCurve | undefined {
  let best: RenderedCurve | undefined;
  let bestDist = toleranceMm;
  for (const curve of curves) {
    const d = minDistanceToCurveMm(curve, p);
    if (d <= bestDist) {
      bestDist = d;
      best = curve;
    }
  }
  return best;
}

export interface WorldRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function rectFromDrag(a: Vec2, b: Vec2): WorldRect {
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y)
  };
}

export function curveIntersectsRect(curve: RenderedCurve, rect: WorldRect): boolean {
  const pts = curve.points;
  const inRect = (p: Vec2) => p.x >= rect.minX && p.x <= rect.maxX && p.y >= rect.minY && p.y <= rect.maxY;
  if (pts.some(inRect)) return true;
  // Cheap segment-vs-rect test: any segment endpoint inside, or segment crosses a rect edge.
  for (let i = 0; i < pts.length - 1; i++) {
    if (segmentsIntersect(pts[i], pts[i + 1], { x: rect.minX, y: rect.minY }, { x: rect.maxX, y: rect.minY })) return true;
    if (segmentsIntersect(pts[i], pts[i + 1], { x: rect.maxX, y: rect.minY }, { x: rect.maxX, y: rect.maxY })) return true;
    if (segmentsIntersect(pts[i], pts[i + 1], { x: rect.maxX, y: rect.maxY }, { x: rect.minX, y: rect.maxY })) return true;
    if (segmentsIntersect(pts[i], pts[i + 1], { x: rect.minX, y: rect.maxY }, { x: rect.minX, y: rect.minY })) return true;
  }
  if (curve.closed && pts.length > 1) {
    return segmentsIntersect(pts[pts.length - 1], pts[0], { x: rect.minX, y: rect.minY }, { x: rect.maxX, y: rect.minY });
  }
  return false;
}

function segmentsIntersect(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): boolean {
  const d = (o: Vec2, p: Vec2, q: Vec2) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = d(b1, b2, a1);
  const d2 = d(b1, b2, a2);
  const d3 = d(a1, a2, b1);
  const d4 = d(a1, a2, b2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** True when a point lies inside a closed polygon (ray casting). */
export function pointInPolygon(points: Vec2[], p: Vec2): boolean {
  if (points.length < 3) return false;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    const intersects = a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Shortest distance from a point to a closed polygon outline (mm). */
export function distanceToPolygonMm(points: Vec2[], p: Vec2): number {
  if (points.length === 0) return Infinity;
  let best = Infinity;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    best = Math.min(best, distanceToSegmentMm(p, a, b));
  }
  return best;
}

/**
 * Topmost component under the pointer, or undefined.
 * Components are drawn under the wire, so the caller should try curves first.
 */
export function pickComponent(
  components: RenderedComponent[],
  p: Vec2,
  toleranceMm: number
): RenderedComponent | undefined {
  for (let i = components.length - 1; i >= 0; i--) {
    const component = components[i];
    if (!component.visible) continue;
    if (component.closed && pointInPolygon(component.points, p)) return component;
    if (distanceToPolygonMm(component.points, p) <= toleranceMm) return component;
  }
  return undefined;
}

/** True when a component overlaps a marquee rectangle. */
export function componentIntersectsRect(component: RenderedComponent, rect: WorldRect): boolean {
  const inRect = (p: Vec2) => p.x >= rect.minX && p.x <= rect.maxX && p.y >= rect.minY && p.y <= rect.maxY;
  if (component.points.some(inRect)) return true;
  for (let i = 0; i < component.points.length; i++) {
    const a = component.points[i];
    const b = component.points[(i + 1) % component.points.length];
    if (segmentsIntersect(a, b, { x: rect.minX, y: rect.minY }, { x: rect.maxX, y: rect.minY })) return true;
    if (segmentsIntersect(a, b, { x: rect.maxX, y: rect.minY }, { x: rect.maxX, y: rect.maxY })) return true;
    if (segmentsIntersect(a, b, { x: rect.maxX, y: rect.maxY }, { x: rect.minX, y: rect.maxY })) return true;
    if (segmentsIntersect(a, b, { x: rect.minX, y: rect.maxY }, { x: rect.minX, y: rect.minY })) return true;
  }
  return false;
}
