/**
 * The bridge from the app's world to the outline of a woven shape.
 *
 * The weave engine keeps its own two-dimensional maths, so that the fork that
 * takes the engine over does not have to carry the app's curve model with it.
 * This module is the other side of that bridge: it turns the curves of a
 * sketch — or one of the parametric shapes — into the outline the engine
 * bends the base wires into.
 */

import { sampleCurve, type CurveSegment } from '../geometry/curves';
import { curveIntersections } from '../geometry/intersect';
import { shapePieces, type ShapeKind, type ShapeParams } from '../geometry/shapes';
import type { SketchCurveRecord, SketchObject } from '../domain/objects';
import {
  polylineSelfIntersects,
  sampleOutline,
  signedAreaMm2,
  type OutlinePoint,
  type ShapeOutline,
  type ShapeSegment
} from '../features/weave/engine/geometry/outline';
import {
  arc as pathArc,
  line as pathLine,
  makePath,
  type Path3D,
  type PathElement3D,
  type Vec3
} from '../features/weave/engine/geometry/path3d';
import type { Vec2 } from '../math/vector';
import { cubicSampleCount } from './sketchGeometry';

/** One curve of a sketch, as the bridge needs it. */
export interface OutlineSourceCurve {
  id: string;
  segment: CurveSegment;
}

/** The outline of a circle, used when nothing else is given. */
export function circleOutline(radiusMm: number, centre = { x: 0, y: 0 }): ShapeOutline {
  return {
    segments: [
      {
        kind: 'arc',
        center: centre,
        radiusMm,
        startAngleRad: 0,
        sweepAngleRad: Math.PI * 2
      }
    ]
  };
}

/** One curve of the sketch as an outline segment. */
function segmentFromCurve(curve: OutlineSourceCurve): ShapeSegment {
  const segment = curve.segment;
  if (segment.type === 'line') {
    return { kind: 'line', from: { ...segment.start }, to: { ...segment.end } };
  }
  if (segment.type === 'arc') {
    return {
      kind: 'arc',
      center: { ...segment.center },
      radiusMm: segment.radiusMm,
      startAngleRad: segment.startAngleRad,
      sweepAngleRad: segment.sweepAngleRad
    };
  }
  // A cubic is flattened here; the engine keeps the pieces of a shape as they
  // are, and a flattened cubic is a chain of points.
  const count = Math.max(2, cubicSampleCount(segment));
  const points = sampleCurve({ id: curve.id, kind: 'cubic', closed: false, segment }, count);
  return { kind: 'poly', points: points.map((point) => ({ x: point.x, y: point.y })) };
}

/** The outline of a list of curves. */
export function outlineFromCurves(curves: OutlineSourceCurve[], sketchId?: string): ShapeOutline {
  const segments = curves.map(segmentFromCurve);
  if (segments.length === 0) throw new Error('A woven shape needs at least one curve');
  return {
    segments,
    ...(sketchId ? { sketchId } : {}),
    curveIds: curves.map((curve) => curve.id)
  };
}

/** The outline of a sketch, or of some of its curves. */
export function outlineFromSketch(sketch: SketchObject, curveIds?: string[]): ShapeOutline {
  const wanted = curveIds && curveIds.length > 0 ? curveIds : sketch.curveIds;
  const curves: OutlineSourceCurve[] = [];
  for (const id of wanted) {
    const record: SketchCurveRecord | undefined = sketch.curves[id];
    if (!record) continue;
    curves.push({ id: record.id, segment: record.segment });
  }
  if (curves.length === 0) throw new Error(`The sketch ${sketch.id} has no curves to weave`);
  return outlineFromCurves(curves, sketch.id);
}

/** The outline of one of the parametric shapes. */
export function outlineFromShape(shape: ShapeKind, params: ShapeParams): ShapeOutline {
  const pieces = shapePieces(shape, params);
  const segments: ShapeSegment[] = pieces.map((piece) => {
    const segment = piece.segment;
    if (segment.type === 'line') {
      return { kind: 'line', from: { ...segment.start }, to: { ...segment.end } };
    }
    if (segment.type === 'arc') {
      return {
        kind: 'arc',
        center: { ...segment.center },
        radiusMm: segment.radiusMm,
        startAngleRad: segment.startAngleRad,
        sweepAngleRad: segment.sweepAngleRad
      };
    }
    const count = Math.max(2, cubicSampleCount(segment));
    const points = sampleCurve({ id: 'shape', kind: 'cubic', closed: false, segment }, count);
    return { kind: 'poly', points: points.map((point) => ({ x: point.x, y: point.y })) };
  });
  return { segments };
}

export interface ShapePathOptions {
  closed?: boolean;
  zMm?: number;
  toleranceMm?: number;
}

function shapeEndpoints(segment: ShapeSegment): { start: OutlinePoint; end: OutlinePoint } {
  if (segment.kind === 'line') return { start: segment.from, end: segment.to };
  if (segment.kind === 'poly') {
    if (segment.points.length < 2) throw new Error('A flattened curve needs at least two points');
    return { start: segment.points[0], end: segment.points[segment.points.length - 1] };
  }
  const at = (angle: number): OutlinePoint => ({
    x: segment.center.x + segment.radiusMm * Math.cos(angle),
    y: segment.center.y + segment.radiusMm * Math.sin(angle)
  });
  return { start: at(segment.startAngleRad), end: at(segment.startAngleRad + segment.sweepAngleRad) };
}

/** Convert 2D shape pieces to a 3D path with explicit open/closed semantics. */
export function pathFromShapeSegments(segments: ShapeSegment[], options: ShapePathOptions = {}): Path3D {
  if (segments.length === 0) throw new Error('A wire sketch needs at least one curve');
  const closed = options.closed ?? false;
  const tolerance = options.toleranceMm ?? 1e-5;
  const z = options.zMm ?? 0;
  const elements: PathElement3D[] = [];
  let cursor: Vec3 | undefined;
  let first: Vec3 | undefined;
  const xyz = (point: OutlinePoint): Vec3 => ({ x: point.x, y: point.y, z });

  for (const segment of segments) {
    const ends = shapeEndpoints(segment);
    const start = xyz(ends.start);
    if (cursor && Math.hypot(cursor.x - start.x, cursor.y - start.y, cursor.z - start.z) > tolerance) {
      throw new Error('The wire sketch contains a gap between curves');
    }
    if (!first) first = start;
    if (segment.kind === 'line') {
      elements.push(pathLine(xyz(segment.from), xyz(segment.to)));
    } else if (segment.kind === 'arc') {
      elements.push(pathArc(
        { x: segment.center.x, y: segment.center.y, z },
        { x: 0, y: 0, z: 1 },
        { x: 1, y: 0, z: 0 },
        segment.radiusMm,
        segment.startAngleRad,
        segment.sweepAngleRad
      ));
    } else {
      for (let i = 1; i < segment.points.length; i++) {
        elements.push(pathLine(xyz(segment.points[i - 1]), xyz(segment.points[i])));
      }
    }
    cursor = xyz(ends.end);
  }
  if (closed && first && cursor && Math.hypot(cursor.x - first.x, cursor.y - first.y, cursor.z - first.z) > tolerance) {
    throw new Error('The wire sketch is open; close its final gap before using it as a closed wire');
  }
  if (elements.length === 0) throw new Error('The wire sketch has no usable geometry');
  return makePath(elements);
}

/** Options for turning a selection into one canonical closed contour. */
export interface CanonicalOutlineOptions {
  /** Maximum endpoint mismatch that is considered a join, in millimetres. */
  toleranceMm?: number;
  sketchId?: string;
}

/** A deterministic, counter-clockwise closed contour and its provenance. */
export interface CanonicalOutlineResult {
  /** Deep-copied curves in traversal order, reversed where necessary. */
  curves: OutlineSourceCurve[];
  curveIds: string[];
  /** The first curve in the contour. Selection order does not affect the seam. */
  seamCurveId: string;
  /** Which endpoint of the original seam curve is the contour's first point. */
  seamEnd: 'start' | 'end';
  /** Signed winding of the returned contour. Canonical contours are CCW. */
  winding: 1 | -1;
  outline: ShapeOutline;
}

interface OrientedOutlineCurve {
  curve: OutlineSourceCurve;
  start: Vec2;
  end: Vec2;
  reversed: boolean;
}

const DEFAULT_CANONICAL_TOLERANCE_MM = 1e-6;
const CANONICAL_SAMPLE_LIMIT = 256;

function copyPoint(point: Vec2): Vec2 {
  return { x: point.x, y: point.y };
}

function copySegment(segment: CurveSegment): CurveSegment {
  if (segment.type === 'line') return { type: 'line', start: copyPoint(segment.start), end: copyPoint(segment.end) };
  if (segment.type === 'arc') return { ...segment, center: copyPoint(segment.center) };
  return {
    type: 'cubic',
    p0: copyPoint(segment.p0),
    p1: copyPoint(segment.p1),
    p2: copyPoint(segment.p2),
    p3: copyPoint(segment.p3)
  };
}

function copyCurve(curve: OutlineSourceCurve): OutlineSourceCurve {
  return { id: curve.id, segment: copySegment(curve.segment) };
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function finitePoint(point: Vec2): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function endpoints(segment: CurveSegment): { start: Vec2; end: Vec2 } {
  if (segment.type === 'line') return { start: copyPoint(segment.start), end: copyPoint(segment.end) };
  if (segment.type === 'arc') {
    const endAngle = segment.startAngleRad + segment.sweepAngleRad;
    return {
      start: {
        x: segment.center.x + segment.radiusMm * Math.cos(segment.startAngleRad),
        y: segment.center.y + segment.radiusMm * Math.sin(segment.startAngleRad)
      },
      end: {
        x: segment.center.x + segment.radiusMm * Math.cos(endAngle),
        y: segment.center.y + segment.radiusMm * Math.sin(endAngle)
      }
    };
  }
  return { start: copyPoint(segment.p0), end: copyPoint(segment.p3) };
}

function reverseCurve(curve: OutlineSourceCurve): OutlineSourceCurve {
  const segment = curve.segment;
  if (segment.type === 'line') {
    return { id: curve.id, segment: { type: 'line', start: copyPoint(segment.end), end: copyPoint(segment.start) } };
  }
  if (segment.type === 'arc') {
    return {
      id: curve.id,
      segment: {
        type: 'arc',
        center: copyPoint(segment.center),
        radiusMm: segment.radiusMm,
        startAngleRad: segment.startAngleRad + segment.sweepAngleRad,
        sweepAngleRad: -segment.sweepAngleRad
      }
    };
  }
  return {
    id: curve.id,
    segment: {
      type: 'cubic',
      p0: copyPoint(segment.p3),
      p1: copyPoint(segment.p2),
      p2: copyPoint(segment.p1),
      p3: copyPoint(segment.p0)
    }
  };
}

function orientedCurve(curve: OutlineSourceCurve, reversed = false): OrientedOutlineCurve {
  const oriented = reversed ? reverseCurve(curve) : copyCurve(curve);
  const ends = endpoints(oriented.segment);
  return { curve: oriented, start: ends.start, end: ends.end, reversed };
}

function reverseOrientedCurve(entry: OrientedOutlineCurve): OrientedOutlineCurve {
  const curve = reverseCurve(entry.curve);
  return { curve, start: copyPoint(entry.end), end: copyPoint(entry.start), reversed: !entry.reversed };
}

function assertFiniteCurve(curve: OutlineSourceCurve, toleranceMm: number): void {
  if (!curve.id) throw new Error('Every selected curve needs a non-empty id');
  const segment = curve.segment;
  if (segment.type === 'line') {
    if (!finitePoint(segment.start) || !finitePoint(segment.end)) {
      throw new Error(`Curve ${curve.id} has non-finite line coordinates`);
    }
    if (distance(segment.start, segment.end) <= toleranceMm) {
      throw new Error(`Curve ${curve.id} is zero-length or shorter than the join tolerance`);
    }
    return;
  }
  if (segment.type === 'arc') {
    if (
      !finitePoint(segment.center) ||
      !Number.isFinite(segment.radiusMm) ||
      !Number.isFinite(segment.startAngleRad) ||
      !Number.isFinite(segment.sweepAngleRad)
    ) {
      throw new Error(`Curve ${curve.id} has non-finite arc parameters`);
    }
    if (!(segment.radiusMm > 0)) throw new Error(`Curve ${curve.id} has a non-positive arc radius`);
    if (segment.radiusMm * Math.abs(segment.sweepAngleRad) <= toleranceMm) {
      throw new Error(`Curve ${curve.id} is a zero-length arc`);
    }
    if (Math.abs(segment.sweepAngleRad) > Math.PI * 2 + 1e-9) {
      throw new Error(`Curve ${curve.id} is self-intersecting: an arc cannot sweep more than one turn`);
    }
    return;
  }
  const points = [segment.p0, segment.p1, segment.p2, segment.p3];
  if (!points.every(finitePoint)) throw new Error(`Curve ${curve.id} has non-finite cubic coordinates`);
  if (points.every((point) => distance(point, segment.p0) <= toleranceMm)) {
    throw new Error(`Curve ${curve.id} is a zero-length cubic`);
  }
}

/** Number of connected components when endpoint matches are undirected. */
function connectedComponentCount(curves: readonly OutlineSourceCurve[], toleranceMm: number): number {
  const parents = curves.map((_, index) => index);
  const root = (index: number): number => {
    let current = index;
    while (parents[current] !== current) current = parents[current];
    while (parents[index] !== index) {
      const next = parents[index];
      parents[index] = current;
      index = next;
    }
    return current;
  };
  const join = (a: number, b: number): void => {
    const ra = root(a);
    const rb = root(b);
    if (ra !== rb) parents[rb] = ra;
  };
  const ends = curves.map((curve) => endpoints(curve.segment));
  for (let i = 0; i < curves.length; i++) {
    for (let j = i + 1; j < curves.length; j++) {
      const matches =
        distance(ends[i].start, ends[j].start) <= toleranceMm ||
        distance(ends[i].start, ends[j].end) <= toleranceMm ||
        distance(ends[i].end, ends[j].start) <= toleranceMm ||
        distance(ends[i].end, ends[j].end) <= toleranceMm;
      if (matches) join(i, j);
    }
  }
  return new Set(curves.map((_, index) => root(index))).size;
}

function sampleForCanonicalization(curve: OutlineSourceCurve): Vec2[] {
  const segment = curve.segment;
  if (segment.type === 'line') return [copyPoint(segment.start), copyPoint(segment.end)];
  const count =
    segment.type === 'arc'
      ? Math.min(CANONICAL_SAMPLE_LIMIT, Math.max(16, Math.ceil(Math.abs(segment.sweepAngleRad) / (Math.PI / 64))))
      : Math.min(CANONICAL_SAMPLE_LIMIT, Math.max(2, cubicSampleCount(segment)));
  return sampleCurve({ id: curve.id, kind: segment.type, closed: false, segment }, count).map(copyPoint);
}

function flattenedContour(curves: OutlineSourceCurve[]): Vec2[] {
  const points: Vec2[] = [];
  for (const curve of curves) {
    for (const point of sampleForCanonicalization(curve)) {
      const previous = points[points.length - 1];
      if (previous && distance(previous, point) <= 1e-9) continue;
      points.push(point);
    }
  }
  while (points.length > 1 && distance(points[0], points[points.length - 1]) <= 1e-9) points.pop();
  return points;
}

function signedArea(points: Vec2[]): number {
  let twiceArea = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    twiceArea += a.x * b.y - b.x * a.y;
  }
  return twiceArea / 2;
}

function cross(a: Vec2, b: Vec2, point: Vec2): number {
  return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
}

function onSegment(a: Vec2, b: Vec2, point: Vec2): boolean {
  const epsilon = 1e-9;
  return (
    Math.abs(cross(a, b, point)) <= epsilon &&
    point.x >= Math.min(a.x, b.x) - epsilon &&
    point.x <= Math.max(a.x, b.x) + epsilon &&
    point.y >= Math.min(a.y, b.y) - epsilon &&
    point.y <= Math.max(a.y, b.y) + epsilon
  );
}

function segmentsTouchOrCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const epsilon = 1e-9;
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);
  if (((abC > epsilon && abD < -epsilon) || (abC < -epsilon && abD > epsilon)) &&
      ((cdA > epsilon && cdB < -epsilon) || (cdA < -epsilon && cdB > epsilon))) return true;
  return (
    (Math.abs(abC) <= epsilon && onSegment(a, b, c)) ||
    (Math.abs(abD) <= epsilon && onSegment(a, b, d)) ||
    (Math.abs(cdA) <= epsilon && onSegment(c, d, a)) ||
    (Math.abs(cdB) <= epsilon && onSegment(c, d, b))
  );
}

function assertFlattenedSimple(points: Vec2[]): void {
  if (points.length < 3) throw new Error('The selected contour is degenerate or self-intersecting');
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    for (let j = i + 1; j < points.length; j++) {
      // Neighbouring polyline edges are expected to share one endpoint.
      if (j === i + 1 || (i === 0 && j === points.length - 1)) continue;
      const c = points[j];
      const d = points[(j + 1) % points.length];
      if (segmentsTouchOrCross(a, b, c, d)) {
        throw new Error('The selected contour is self-intersecting or touches itself');
      }
    }
  }
}

function sharedEndpoints(a: OrientedOutlineCurve, b: OrientedOutlineCurve, toleranceMm: number): Vec2[] {
  const shared: Vec2[] = [];
  for (const point of [a.start, a.end]) {
    if (distance(point, b.start) <= toleranceMm || distance(point, b.end) <= toleranceMm) shared.push(point);
  }
  return shared;
}

function assertAnalyticallySimple(curves: OrientedOutlineCurve[], toleranceMm: number): void {
  for (let i = 0; i < curves.length; i++) {
    for (let j = i + 1; j < curves.length; j++) {
      const a = curves[i];
      const b = curves[j];
      const adjacent = j === i + 1 || (i === 0 && j === curves.length - 1);
      const allowed = adjacent ? sharedEndpoints(a, b, toleranceMm) : [];
      const { hits } = curveIntersections(a.curve.segment, b.curve.segment);
      for (const hit of hits) {
        if (allowed.some((point) => distance(point, hit.point) <= Math.max(toleranceMm * 4, 1e-7))) continue;
        throw new Error(`The selected contour is self-intersecting at curves ${a.curve.id} and ${b.curve.id}`);
      }
    }
  }
}

/**
 * Canonicalize an unordered selection into exactly one simple closed contour.
 *
 * Curves and their control points are copied, never edited in place. The seam
 * is the lexicographically smallest curve id and the result is CCW, so input
 * order and individual curve directions do not affect the result.
 */
export function canonicalizeOutlineCurves(
  curves: readonly OutlineSourceCurve[],
  options: CanonicalOutlineOptions = {}
): CanonicalOutlineResult {
  const toleranceMm = options.toleranceMm ?? DEFAULT_CANONICAL_TOLERANCE_MM;
  if (!Number.isFinite(toleranceMm) || toleranceMm <= 0) {
    throw new Error('The outline join tolerance must be positive and finite');
  }
  if (curves.length === 0) throw new Error('A woven shape needs at least one curve');
  const ids = new Set<string>();
  for (const curve of curves) {
    if (ids.has(curve.id)) throw new Error(`The selection contains duplicate curve id ${curve.id}`);
    ids.add(curve.id);
    assertFiniteCurve(curve, toleranceMm);
  }
  if (curves.length > 1 && connectedComponentCount(curves, toleranceMm) !== 1) {
    throw new Error('The selected curves contain disconnected components or multiple loops');
  }

  const sorted = curves.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let ordered: OrientedOutlineCurve[] = [];
  if (sorted.length === 1) {
    const only = orientedCurve(sorted[0]);
    if (distance(only.start, only.end) > toleranceMm) {
      throw new Error(`Curve ${only.curve.id} does not form a closed contour; its endpoints have a gap`);
    }
    if (only.curve.segment.type === 'line') throw new Error('A single line cannot form a closed contour');
    ordered = [only];
  } else {
    const unused = new Set(sorted.map((_, index) => index));
    const firstIndex = 0;
    const first = orientedCurve(sorted[firstIndex]);
    unused.delete(firstIndex);
    ordered.push(first);
    let current = first;
    while (unused.size > 0) {
      const matches: { index: number; reversed: boolean }[] = [];
      for (const index of unused) {
        const ends = endpoints(sorted[index].segment);
        const startMatches = distance(current.end, ends.start) <= toleranceMm;
        const endMatches = distance(current.end, ends.end) <= toleranceMm;
        if (startMatches && endMatches) {
          throw new Error(`The selection branches at closed curve ${sorted[index].id}; this is a self-intersection`);
        }
        if (startMatches) matches.push({ index, reversed: false });
        else if (endMatches) matches.push({ index, reversed: true });
      }
      if (matches.length === 0) {
        throw new Error(`The selected contour has a gap after curve ${current.curve.id}`);
      }
      if (matches.length > 1) {
        throw new Error(`The selected contour branches or self-intersects after curve ${current.curve.id}`);
      }
      const match = matches[0];
      const next = orientedCurve(sorted[match.index], match.reversed);
      ordered.push(next);
      unused.delete(match.index);
      current = next;
    }
    if (distance(current.end, first.start) > toleranceMm) {
      throw new Error(
        `The selected contour has a closing gap of ${distance(current.end, first.start)} mm between curves ${current.curve.id} and ${first.curve.id}`
      );
    }
  }

  assertAnalyticallySimple(ordered, toleranceMm);
  const initialPoints = flattenedContour(ordered.map((entry) => entry.curve));
  assertFlattenedSimple(initialPoints);
  let area = signedArea(initialPoints);
  if (!Number.isFinite(area) || Math.abs(area) <= 1e-12) {
    throw new Error('The selected contour has zero area or is self-intersecting');
  }

  if (area < 0) {
    ordered = ordered.slice().reverse().map(reverseOrientedCurve);
    const seamIndex = ordered.findIndex((entry) => entry.curve.id === sorted[0].id);
    ordered = ordered.slice(seamIndex).concat(ordered.slice(0, seamIndex));
    area = -area;
  }

  const canonicalCurves = ordered.map((entry) => copyCurve(entry.curve));
  const curveIds = canonicalCurves.map((curve) => curve.id);
  const outline = outlineFromCurves(canonicalCurves, options.sketchId);
  return {
    curves: canonicalCurves,
    curveIds,
    seamCurveId: ordered[0].curve.id,
    seamEnd: ordered[0].reversed ? 'end' : 'start',
    winding: area >= 0 ? 1 : -1,
    outline
  };
}

/** Controls conversion of independent sketch curves to a three-dimensional path. */
export interface CurvePathOptions {
  /** Closed selections are canonicalized; open selections retain their given order and direction. */
  closed: boolean;
  zMm?: number;
  /** Endpoint join tolerance for closed selections, in millimetres. */
  toleranceMm?: number;
}

function point3(point: Vec2, zMm: number): Vec3 {
  return { x: point.x, y: point.y, z: zMm };
}

/**
 * Convert curves to a Path3D without inventing geometry for open wire paths.
 * Lines and arcs stay analytic; cubics become bounded chains of line elements.
 * Closed paths use canonicalization. Open paths never receive joining or
 * closing elements and retain the caller's curve order and directions.
 */
export function pathFromCurves(curves: readonly OutlineSourceCurve[], options: CurvePathOptions): Path3D {
  const zMm = options.zMm ?? 0;
  if (!Number.isFinite(zMm)) throw new Error('The path height must be finite');
  const source = options.closed
    ? canonicalizeOutlineCurves(curves, { toleranceMm: options.toleranceMm }).curves
    : curves.map(copyCurve);
  const elements: PathElement3D[] = [];
  for (const curve of source) {
    const segment = curve.segment;
    if (segment.type === 'line') {
      elements.push(pathLine(point3(segment.start, zMm), point3(segment.end, zMm)));
      continue;
    }
    if (segment.type === 'arc') {
      elements.push(
        pathArc(
          point3(segment.center, zMm),
          { x: 0, y: 0, z: 1 },
          { x: 1, y: 0, z: 0 },
          segment.radiusMm,
          segment.startAngleRad,
          segment.sweepAngleRad
        )
      );
      continue;
    }
    const count = Math.min(CANONICAL_SAMPLE_LIMIT, Math.max(2, cubicSampleCount(segment)));
    const points = sampleCurve({ id: curve.id, kind: 'cubic', closed: false, segment }, count);
    for (let i = 0; i + 1 < points.length; i++) {
      elements.push(pathLine(point3(points[i], zMm), point3(points[i + 1], zMm)));
    }
  }
  return makePath(elements);
}
