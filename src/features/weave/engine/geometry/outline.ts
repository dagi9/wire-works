/**
 * The outline of a shape weave.
 *
 * A shape weave bends its base wires into a closed shape — a circle, a heart,
 * a free curve the maker drew. This module is the bridge between that shape
 * and the 3D geometry: it samples the shape into a polyline, measures it
 * along its length, and offsets it for the nested rings of the crossing mode.
 *
 * The outline lives in its own plane: millimetres, z = 0. The solver stacks
 * it, offsets it and cuts it into stations; it never moves it.
 */

import { arc, arcEnd, arcStart, line, type PathElement3D, type Vec3 } from './path3d';

/** A point in the outline's plane, in millimetres. */
export interface OutlinePoint {
  x: number;
  y: number;
}

/**
 * One piece of the outline.
 *
 * The three kinds are the ones a sketch can hold: a straight line, a circular
 * arc, and a cubic that has already been flattened into points.
 */
export type ShapeSegment =
  | { kind: 'line'; from: OutlinePoint; to: OutlinePoint }
  | { kind: 'arc'; center: OutlinePoint; radiusMm: number; startAngleRad: number; sweepAngleRad: number }
  | { kind: 'poly'; points: OutlinePoint[] };

/** The shape the base wires are bent into. */
export interface ShapeOutline {
  /** The pieces of the closed shape, in order. */
  segments: ShapeSegment[];
  /** The sketch it came from, when it came from one. */
  sketchId?: string;
  /** The curves it came from. */
  curveIds?: string[];
}

/** The outline sampled into a closed polyline. */
export interface OutlinePolyline {
  /** The points of the closed loop; the last one connects back to the first. */
  points: OutlinePoint[];
  /** The unit tangent at each point, following the direction of travel. */
  tangents: OutlinePoint[];
  /** The unit outward normal at each point. */
  normals: OutlinePoint[];
  /** The length up to the start of each edge; the last entry is the perimeter. */
  cumulativeMm: number[];
  /** The perimeter of the outline. */
  lengthMm: number;
}

/** A place on the outline, with the direction of travel and the outward normal. */
export interface OutlineStation {
  point: OutlinePoint;
  tangent: OutlinePoint;
  normal: OutlinePoint;
}

const EPS = 1e-9;

/** The chord error the outline is sampled to, in millimetres. */
export const OUTLINE_TOLERANCE_MM = 0.02;

function distance(a: OutlinePoint, b: OutlinePoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function normalize(point: OutlinePoint): OutlinePoint {
  const length = Math.hypot(point.x, point.y);
  if (length < EPS) return { x: 0, y: 0 };
  return { x: point.x / length, y: point.y / length };
}

/** The signed area of the closed polyline; positive when it runs counter-clockwise. */
export function signedAreaMm2(points: OutlinePoint[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

/**
 * The points of one segment, sampled so that the curve stays within
 * `toleranceMm` of the polyline that replaces it.
 */
function sampleSegment(segment: ShapeSegment, toleranceMm: number): OutlinePoint[] {
  if (segment.kind === 'line') return [{ ...segment.from }, { ...segment.to }];
  if (segment.kind === 'poly') return segment.points.map((point) => ({ ...point }));

  const radius = Math.abs(segment.radiusMm);
  const sweep = segment.sweepAngleRad;
  // The sagitta of a chord of a circle of radius R that spans theta is
  // R·(1 − cos(theta/2)); solve that for the biggest step that stays flat.
  const flat = radius > EPS ? 1 - Math.min(1, toleranceMm / radius) : -1;
  const maxStep = 2 * Math.acos(Math.max(-1, Math.min(1, flat)));
  const steps = Math.max(2, Math.ceil(Math.abs(sweep) / Math.max(1e-3, maxStep)));
  const points: OutlinePoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = segment.startAngleRad + (sweep * i) / steps;
    points.push({
      x: segment.center.x + radius * Math.cos(angle),
      y: segment.center.y + radius * Math.sin(angle)
    });
  }
  return points;
}

/**
 * Sample the outline into a closed polyline with tangents, outward normals
 * and the length along the shape.
 */
export function sampleOutline(outline: ShapeOutline, toleranceMm = OUTLINE_TOLERANCE_MM): OutlinePolyline {
  const points: OutlinePoint[] = [];
  for (const segment of outline.segments) {
    for (const point of sampleSegment(segment, toleranceMm)) {
      const last = points[points.length - 1];
      if (last && Math.abs(last.x - point.x) < 1e-7 && Math.abs(last.y - point.y) < 1e-7) continue;
      points.push(point);
    }
  }
  // A closed shape repeats its first point at the end; one copy is enough.
  while (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (Math.abs(first.x - last.x) < 1e-7 && Math.abs(first.y - last.y) < 1e-7) points.pop();
    else break;
  }
  if (points.length < 2) throw new Error('The shape outline needs at least two points');

  const count = points.length;
  const tangents: OutlinePoint[] = [];
  for (let i = 0; i < count; i++) {
    const previous = points[(i - 1 + count) % count];
    const next = points[(i + 1) % count];
    tangents.push(normalize({ x: next.x - previous.x, y: next.y - previous.y }));
  }

  const counterClockwise = signedAreaMm2(points) >= 0;
  const normals = tangents.map((tangent) =>
    counterClockwise ? { x: tangent.y, y: -tangent.x } : { x: -tangent.y, y: tangent.x }
  );

  const cumulativeMm: number[] = [0];
  for (let i = 0; i < count; i++) {
    cumulativeMm.push(cumulativeMm[i] + distance(points[i], points[(i + 1) % count]));
  }

  return { points, tangents, normals, cumulativeMm, lengthMm: cumulativeMm[count] };
}

/**
 * The place on the outline at a given length along it, with the direction of
 * travel and the outward normal there.
 */
export function pointAtArcLength(polyline: OutlinePolyline, arcLengthMm: number): OutlineStation {
  const total = polyline.lengthMm;
  if (!(total > 0)) throw new Error('The shape outline has no length');
  let target = arcLengthMm % total;
  if (target < 0) target += total;

  const count = polyline.points.length;
  // The edge that holds the target length.
  let edge = count - 1;
  for (let i = 0; i < count; i++) {
    if (target < polyline.cumulativeMm[i + 1]) {
      edge = i;
      break;
    }
  }
  const start = polyline.cumulativeMm[edge];
  const length = polyline.cumulativeMm[edge + 1] - start;
  const t = length > EPS ? (target - start) / length : 0;

  const a = polyline.points[edge];
  const b = polyline.points[(edge + 1) % count];
  const tangent = normalize({
    x: polyline.tangents[edge].x + (polyline.tangents[(edge + 1) % count].x - polyline.tangents[edge].x) * t,
    y: polyline.tangents[edge].y + (polyline.tangents[(edge + 1) % count].y - polyline.tangents[edge].y) * t
  });
  const normal = normalize({
    x: polyline.normals[edge].x + (polyline.normals[(edge + 1) % count].x - polyline.normals[edge].x) * t,
    y: polyline.normals[edge].y + (polyline.normals[(edge + 1) % count].y - polyline.normals[edge].y) * t
  });

  return {
    point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
    tangent,
    normal
  };
}

/**
 * Move the outline outwards (or inwards, with a negative distance).
 *
 * Every point keeps its place in the list, so a point of the offset outline
 * still belongs to the point of the original outline it came from. That is
 * what lets a weaving wire cross the nested rings at the right places.
 */
export function offsetOutlinePoints(polyline: OutlinePolyline, distanceMm: number): OutlinePoint[] {
  return polyline.points.map((point, index) => ({
    x: point.x + distanceMm * polyline.normals[index].x,
    y: point.y + distanceMm * polyline.normals[index].y
  }));
}

/** True when the closed polyline crosses itself. */
export function polylineSelfIntersects(points: OutlinePoint[]): boolean {
  const count = points.length;
  for (let i = 0; i < count; i++) {
    const a1 = points[i];
    const a2 = points[(i + 1) % count];
    for (let j = i + 2; j < count; j++) {
      if (i === 0 && j === count - 1) continue;
      const b1 = points[j];
      const b2 = points[(j + 1) % count];
      if (segmentsCross(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

function segmentsCross(a1: OutlinePoint, a2: OutlinePoint, b1: OutlinePoint, b2: OutlinePoint): boolean {
  const d1 = cross(b1, b2, a1);
  const d2 = cross(b1, b2, a2);
  const d3 = cross(a1, a2, b1);
  const d4 = cross(a1, a2, b2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function cross(a: OutlinePoint, b: OutlinePoint, p: OutlinePoint): number {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

/**
 * Where a ray from a point meets the closed polyline.
 *
 * The hit nearest to `expectedMm` is returned, so a ray that meets the shape
 * more than once still finds the crossing it was aimed at.
 */
export function rayPolylineHit(
  origin: OutlinePoint,
  direction: OutlinePoint,
  points: OutlinePoint[],
  expectedMm?: number
): number | undefined {
  const hits: number[] = [];
  const count = points.length;
  for (let i = 0; i < count; i++) {
    const hit = raySegmentHit(origin, direction, points[i], points[(i + 1) % count]);
    if (hit !== undefined) hits.push(hit);
  }
  if (hits.length === 0) return undefined;
  if (expectedMm === undefined) return Math.min(...hits);
  return hits.reduce((best, hit) => (Math.abs(hit - expectedMm) < Math.abs(best - expectedMm) ? hit : best));
}

/** How the outline is turned into a path. */
export interface OutlinePathOptions {
  /** The height the outline is lifted to, in millimetres. */
  zMm?: number;
  /** How far the outline is moved outwards, in millimetres (negative moves it inwards). */
  offsetMm?: number;
}

/**
 * The outline as path elements, with its arcs kept as arcs.
 *
 * The sampled polyline is good enough to measure and to place the stations,
 * but a base wire bent into a circle has to *be* a circle: a wire cannot
 * have corners in it. So the path is built from the pieces of the outline
 * itself — a line stays a line, an arc stays an arc — and only the flattened
 * cubics become polylines.
 */
export function outlinePathElements(outline: ShapeOutline, options: OutlinePathOptions = {}): PathElement3D[] {
  const z = options.zMm ?? 0;
  const offset = options.offsetMm ?? 0;
  const polyline = sampleOutline(outline);
  const counterClockwise = signedAreaMm2(polyline.points) >= 0;
  const elements: PathElement3D[] = [];
  let cursor: Vec3 | undefined;

  const add = (element: PathElement3D): void => {
    const start = element.kind === 'line' ? element.from : arcStart(element);
    if (cursor && distance3(start, cursor) > 1e-6) elements.push(line(cursor, start));
    elements.push(element);
    cursor = element.kind === 'line' ? element.to : arcEnd(element);
  };

  for (const segment of outline.segments) {
    if (segment.kind === 'line') {
      const dx = segment.to.x - segment.from.x;
      const dy = segment.to.y - segment.from.y;
      const length = Math.hypot(dx, dy);
      if (length < EPS) continue;
      const tx = dx / length;
      const ty = dy / length;
      // The outward normal is to the right of the direction of travel.
      const nx = counterClockwise ? ty : -ty;
      const ny = counterClockwise ? -tx : tx;
      add(
        line(
          { x: segment.from.x + offset * nx, y: segment.from.y + offset * ny, z },
          { x: segment.to.x + offset * nx, y: segment.to.y + offset * ny, z }
        )
      );
      continue;
    }

    if (segment.kind === 'arc') {
      const radius = Math.abs(segment.radiusMm);
      // A convex arc — one that turns the same way as the outline — grows
      // when the outline is moved outwards; a concave one shrinks.
      const convex = segment.sweepAngleRad >= 0 === counterClockwise;
      const target = convex ? radius + offset : radius - offset;
      if (target <= EPS) continue;
      add(
        arc(
          { x: segment.center.x, y: segment.center.y, z },
          { x: 0, y: 0, z: 1 },
          { x: 1, y: 0, z: 0 },
          target,
          segment.startAngleRad,
          segment.sweepAngleRad
        )
      );
      continue;
    }

    const points = segment.points;
    if (points.length < 2) continue;
    const normals = polyNormals(points, counterClockwise);
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i];
      const b = points[i + 1];
      add(
        line(
          { x: a.x + offset * normals[i].x, y: a.y + offset * normals[i].y, z },
          { x: b.x + offset * normals[i + 1].x, y: b.y + offset * normals[i + 1].y, z }
        )
      );
    }
  }

  // Close the loop when the pieces do not meet exactly.
  const first = firstPoint(elements);
  if (first && cursor && distance3(first, cursor) > 1e-6) elements.push(line(cursor, first));
  return elements;
}

/** The outward normal at every point of a flattened cubic. */
function polyNormals(points: OutlinePoint[], counterClockwise: boolean): OutlinePoint[] {
  return points.map((_, index) => {
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const tangent = normalize({ x: next.x - previous.x, y: next.y - previous.y });
    return counterClockwise ? { x: tangent.y, y: -tangent.x } : { x: -tangent.y, y: tangent.x };
  });
}

/** The start of a path. */
function firstPoint(elements: PathElement3D[]): Vec3 | undefined {
  const first = elements[0];
  if (!first) return undefined;
  return first.kind === 'line' ? first.from : arcStart(first);
}

/** The distance between two points in space. */
function distance3(a: Vec3, b: Vec3): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

function raySegmentHit(
  origin: OutlinePoint,
  direction: OutlinePoint,
  a: OutlinePoint,
  b: OutlinePoint
): number | undefined {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const denominator = direction.x * ey - direction.y * ex;
  if (Math.abs(denominator) < 1e-12) return undefined;
  const ox = a.x - origin.x;
  const oy = a.y - origin.y;
  const t = (ox * ey - oy * ex) / denominator;
  const u = (ox * direction.y - oy * direction.x) / denominator;
  if (t <= 1e-9 || u < -1e-9 || u > 1 + 1e-9) return undefined;
  return t;
}
