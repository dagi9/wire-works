import type { ArcSegment, CurveSegment, LineSegment } from './curves';
import { polygonSignedAreaMm2 } from './polygon';
import type { Vec2 } from '../math/vector';

/**
 * E23 geometry for derived geometry.
 *
 * The relations of the E23 design-intent phase need two operations:
 *
 *   1. **Offset a path** — `offsetSegment` moves a wire path sideways by a
 *      distance (used by the `offsetFrom` relation).
 *   2. **Wrap a path around a shape** — `offsetPolygonSegments` builds the
 *      parallel curve of a closed outline: the path a wire follows when it is
 *      bent around a stone, a bead or a resin cavity.
 *
 * The wrap is built from real straights and arcs (never a sampled polyline),
 * so the maker can edit every bend and every straight of the derived frame —
 * which is exactly what a jewellery maker wants to do at the bench.
 *
 * Sign convention: a positive distance offsets to the **left** of the direction
 * of travel for a path, and **outwards** for a closed outline.
 */

const EPS = 1e-9;

function unit(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y);
  if (len < EPS) throw new Error('Cannot normalise a zero-length vector');
  return { x: v.x / len, y: v.y / len };
}

/**
 * Offset one segment sideways by `distanceMm`.
 *
 * Lines are translated along their left normal, arcs change radius. Cubics are
 * not supported: the honest answer is an error, not a silently wrong curve.
 */
export function offsetSegment(segment: CurveSegment, distanceMm: number): CurveSegment {
  if (!Number.isFinite(distanceMm)) throw new Error('Offset distance must be a finite number');
  if (segment.type === 'line') {
    const s = segment;
    const dx = s.end.x - s.start.x;
    const dy = s.end.y - s.start.y;
    const len = Math.hypot(dx, dy);
    if (len < EPS) throw new Error('Cannot offset a zero-length line');
    const nx = (-dy / len) * distanceMm;
    const ny = (dx / len) * distanceMm;
    return { type: 'line', start: { x: s.start.x + nx, y: s.start.y + ny }, end: { x: s.end.x + nx, y: s.end.y + ny } };
  }
  if (segment.type === 'arc') {
    const radiusMm = segment.radiusMm + Math.sign(segment.sweepAngleRad || 1) * distanceMm;
    if (radiusMm <= 1e-6) throw new Error('Offset consumes the arc (the radius would not stay positive)');
    return { ...segment, radiusMm };
  }
  throw new Error('Offset of cubics is not available yet');
}

/** A straight edge of the offset outline, with its direction and outward normal. */
interface OffsetEdge {
  start: Vec2;
  end: Vec2;
  dir: Vec2;
  normal: Vec2;
}

function intersectLines(a0: Vec2, aDir: Vec2, b0: Vec2, bDir: Vec2): Vec2 | null {
  const denom = aDir.x * bDir.y - aDir.y * bDir.x;
  if (Math.abs(denom) < 1e-12) return null;
  const dx = b0.x - a0.x;
  const dy = b0.y - a0.y;
  const t = (dx * bDir.y - dy * bDir.x) / denom;
  return { x: a0.x + aDir.x * t, y: a0.y + aDir.y * t };
}

function projectOnLine(p: Vec2, lineStart: Vec2, lineDir: Vec2): Vec2 {
  const t = (p.x - lineStart.x) * lineDir.x + (p.y - lineStart.y) * lineDir.y;
  return { x: lineStart.x + lineDir.x * t, y: lineStart.y + lineDir.y * t };
}

function signedSweep(from: Vec2, to: Vec2, centre: Vec2): number {
  const a0 = Math.atan2(from.y - centre.y, from.x - centre.x);
  const a1 = Math.atan2(to.y - centre.y, to.x - centre.x);
  let sweep = a1 - a0;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep <= -Math.PI) sweep += 2 * Math.PI;
  return sweep;
}

/**
 * The parallel curve of a closed outline: the path a wire follows around it.
 *
 * `distanceMm` is the gap between the outline and the **centreline** of the
 * wire (wire radius + working clearance). `cornerRadiusMm` is the bend radius
 * of the corners; it defaults to the offset distance itself, which is the
 * mathematically exact parallel curve.
 *
 * The outline must be convex; a concave corner has no single tangency arc.
 */
export function offsetPolygonSegments(
  points: Vec2[],
  distanceMm: number,
  cornerRadiusMm?: number
): CurveSegment[] {
  if (points.length < 3) throw new Error('A wrap outline needs at least 3 points');
  if (!Number.isFinite(distanceMm)) throw new Error('Offset distance must be a finite number');
  if (distanceMm === 0) throw new Error('Offset distance must not be zero');
  const radius = cornerRadiusMm === undefined ? Math.abs(distanceMm) : cornerRadiusMm;
  if (!Number.isFinite(radius) || radius <= 0) throw new Error('Corner radius must be a positive number');

  // Work counter-clockwise so the outward normal is consistent.
  const polygon = polygonSignedAreaMm2(points) < 0 ? [...points].reverse() : [...points];
  const count = polygon.length;

  const edges: OffsetEdge[] = polygon.map((a, index) => {
    const b = polygon[(index + 1) % count];
    const dir = unit({ x: b.x - a.x, y: b.y - a.y });
    // For a counter-clockwise polygon the interior is left of the direction of
    // travel, so the outward normal is to the right.
    const normal = { x: dir.y, y: -dir.x };
    return {
      start: { x: a.x + normal.x * distanceMm, y: a.y + normal.y * distanceMm },
      end: { x: b.x + normal.x * distanceMm, y: b.y + normal.y * distanceMm },
      dir,
      normal
    };
  });

  const corners: { centre: Vec2; onPrevious: Vec2; onEdge: Vec2 }[] = [];

  for (let i = 0; i < count; i++) {
    const previous = edges[(i - 1 + count) % count];
    const edge = edges[i];
    // The fillet centre is the intersection of the two offset lines, each
    // pulled in by the corner radius.
    const centre = intersectLines(
      { x: previous.start.x - previous.normal.x * radius, y: previous.start.y - previous.normal.y * radius },
      previous.dir,
      { x: edge.start.x - edge.normal.x * radius, y: edge.start.y - edge.normal.y * radius },
      edge.dir
    );
    if (!centre) {
      // Collinear neighbours: the corner is straight, no bend is needed.
      corners.push({ centre: previous.end, onPrevious: previous.end, onEdge: edge.start });
      continue;
    }
    const onPrevious = projectOnLine(centre, previous.start, previous.dir);
    const onEdge = projectOnLine(centre, edge.start, edge.dir);
    const alongPrevious = (onPrevious.x - previous.start.x) * previous.dir.x + (onPrevious.y - previous.start.y) * previous.dir.y;
    const edgeLength = Math.hypot(previous.end.x - previous.start.x, previous.end.y - previous.start.y);
    if (alongPrevious < -EPS || alongPrevious > edgeLength + EPS) {
      throw new Error('Corner radius does not fit on the edge; use a smaller radius or a bigger component');
    }
    corners.push({ centre, onPrevious, onEdge });
  }

  const segments: CurveSegment[] = [];
  for (let i = 0; i < count; i++) {
    // Edge i runs from the touch point of corner i to the touch point of corner i+1.
    const line: LineSegment = {
      type: 'line',
      start: corners[i].onEdge,
      end: corners[(i + 1) % count].onPrevious
    };
    segments.push(line);
    const corner = corners[(i + 1) % count];
    const sweep = signedSweep(corner.onPrevious, corner.onEdge, corner.centre);
    if (Math.abs(sweep) < 1e-9) continue;
    const arc: ArcSegment = {
      type: 'arc',
      center: corner.centre,
      radiusMm: radius,
      startAngleRad: Math.atan2(corner.onPrevious.y - corner.centre.y, corner.onPrevious.x - corner.centre.x),
      sweepAngleRad: sweep
    };
    segments.push(arc);
  }
  return segments;
}
