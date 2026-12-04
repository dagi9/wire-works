import type { Vec2 } from '../math/vector';

/**
 * Polygon helpers shared by the canvas and the makeability engine.
 * Polygons are simple (non-self-intersecting) closed outlines in document space.
 */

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

function distanceToSegmentMm(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  let t = lenSq === 0 ? 0 : ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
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

/** Axis-aligned bounds of a point list. */
export function polygonBounds(points: Vec2[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { minX, minY, maxX, maxY };
}

/** Rectangle corners as a closed polygon. */
export function rectanglePolygon(centre: Vec2, width: number, height: number): Vec2[] {
  const hw = width / 2;
  const hh = height / 2;
  return [
    { x: centre.x - hw, y: centre.y - hh },
    { x: centre.x + hw, y: centre.y - hh },
    { x: centre.x + hw, y: centre.y + hh },
    { x: centre.x - hw, y: centre.y + hh }
  ];
}

/** Ellipse as a closed polygon (used for bead silhouettes). */
export function ellipsePolygon(centre: Vec2, radiusX: number, radiusY: number, segments = 48): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    points.push({ x: centre.x + Math.cos(angle) * radiusX, y: centre.y + Math.sin(angle) * radiusY });
  }
  return points;
}
