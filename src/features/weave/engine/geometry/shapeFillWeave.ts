import type { InterlaceMatrix } from '../matrix/types';
import { cellAt } from '../matrix/types';
import type { WeaveDiagnostic } from '../matrix/rules';
import type { WeaveRecipeParams } from '../recipe';
import { clearanceReport, contactOffset, type WireClearanceOptions } from './clearance';
import {
  OUTLINE_TOLERANCE_MM,
  sampleOutline,
  type OutlinePoint,
  type OutlinePolyline,
  type ShapeOutline
} from './outline';
import { line, makePath, type Path3D, type Vec3 } from './path3d';
import type { SolvedCrossing, SolvedStrand, SolvedWeave } from './solve';

interface AxisSegment {
  start: OutlinePoint;
  end: OutlinePoint;
}

const EPS = 1e-9;

function pointInPolygon(point: OutlinePoint, polygon: OutlinePoint[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const a = polygon[index];
    const b = polygon[previous];
    const intersects = a.y > point.y !== b.y > point.y
      && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointSegmentDistance(point: OutlinePoint, a: OutlinePoint, b: OutlinePoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= EPS) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

function boundaryDistance(point: OutlinePoint, polygon: OutlinePoint[]): number {
  let distance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < polygon.length; index++) {
    distance = Math.min(distance, pointSegmentDistance(point, polygon[index], polygon[(index + 1) % polygon.length]));
  }
  return distance;
}

const MAX_FILL_AXIS_COUNT = 200;
const MIN_FILL_SPACING_MM = 2;

export function minimumFillSpacingMm(
  baseWireMm: number,
  weaveWireMm: number,
  clearanceMm: number
): number {
  return baseWireMm + weaveWireMm + 2 * clearanceMm;
}

interface OutlineBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function angleWithinSweep(angle: number, start: number, sweep: number): boolean {
  const tolerance = 1e-9;
  const normalize = (value: number): number => ((value % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  if (sweep >= 0) {
    const relative = normalize(angle - start);
    return relative <= sweep + tolerance || Math.abs(relative - sweep) <= tolerance;
  }
  const relative = normalize(start - angle);
  return relative <= -sweep + tolerance || Math.abs(relative + sweep) <= tolerance;
}

function outlineBounds(outline: ShapeOutline): OutlineBounds {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const include = (point: OutlinePoint): void => {
    if (point.x < minX) minX = point.x;
    if (point.x > maxX) maxX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.y > maxY) maxY = point.y;
  };
  for (const segment of outline.segments) {
    if (segment.kind === 'line') {
      include(segment.from);
      include(segment.to);
      continue;
    }
    if (segment.kind === 'poly') {
      for (const point of segment.points) include(point);
      continue;
    }
    const radius = Math.abs(segment.radiusMm);
    if (radius <= EPS) {
      include(segment.center);
      continue;
    }
    const start = segment.startAngleRad;
    const sweep = segment.sweepAngleRad;
    include({
      x: segment.center.x + radius * Math.cos(start),
      y: segment.center.y + radius * Math.sin(start)
    });
    include({
      x: segment.center.x + radius * Math.cos(start + sweep),
      y: segment.center.y + radius * Math.sin(start + sweep)
    });
    for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
      if (angleWithinSweep(angle, start, sweep)) {
        include({
          x: segment.center.x + radius * Math.cos(angle),
          y: segment.center.y + radius * Math.sin(angle)
        });
      }
    }
  }
  return { minX, maxX, minY, maxY };
}

function outlineHasArcs(outline: ShapeOutline): boolean {
  return outline.segments.some((segment) => segment.kind === 'arc');
}

function fillSagittaMm(outline: ShapeOutline): number {
  return outlineHasArcs(outline) ? OUTLINE_TOLERANCE_MM : 0;
}

function isConvexPolygon(points: OutlinePoint[]): boolean {
  const count = points.length;
  if (count < 3) return false;
  let sign = 0;
  for (let index = 0; index < count; index++) {
    const a = points[index];
    const b = points[(index + 1) % count];
    const c = points[(index + 2) % count];
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(cross) <= 1e-12) continue;
    const current = cross > 0 ? 1 : -1;
    if (sign === 0) sign = current;
    else if (sign !== current) return false;
  }
  return sign !== 0;
}

interface InscribedRect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function largestInscribedRect(
  bounds: OutlineBounds,
  polygon: OutlinePoint[],
  requiredRadiusMm: number,
  sagittaMm: number
): InscribedRect {
  const maxInset = Math.min(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) / 2;
  const tolerance = requiredRadiusMm + sagittaMm;
  const fits = (inset: number): boolean => {
    const minX = bounds.minX + inset;
    const maxX = bounds.maxX - inset;
    const minY = bounds.minY + inset;
    const maxY = bounds.maxY - inset;
    return (
      pointInPolygon({ x: minX, y: minY }, polygon)
      && pointInPolygon({ x: maxX, y: minY }, polygon)
      && pointInPolygon({ x: minX, y: maxY }, polygon)
      && pointInPolygon({ x: maxX, y: maxY }, polygon)
      && boundaryDistance({ x: minX, y: minY }, polygon) >= tolerance - 1e-9
      && boundaryDistance({ x: maxX, y: minY }, polygon) >= tolerance - 1e-9
      && boundaryDistance({ x: minX, y: maxY }, polygon) >= tolerance - 1e-9
      && boundaryDistance({ x: maxX, y: maxY }, polygon) >= tolerance - 1e-9
    );
  };
  if (!fits(maxInset)) {
    return { minX: bounds.minX, maxX: bounds.maxX, minY: bounds.minY, maxY: bounds.maxY };
  }
  let low = 0;
  let high = maxInset;
  for (let iteration = 0; iteration < 60; iteration++) {
    const mid = (low + high) / 2;
    if (fits(mid)) high = mid;
    else low = mid;
  }
  return {
    minX: bounds.minX + high,
    maxX: bounds.maxX - high,
    minY: bounds.minY + high,
    maxY: bounds.maxY - high
  };
}

interface PolygonEdge {
  start: OutlinePoint;
  end: OutlinePoint;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface ParameterInterval {
  start: number;
  end: number;
}

interface Direction {
  x: number;
  y: number;
}

const CLEARANCE_SEARCH_ITERATIONS = 48;
const CLEARANCE_TARGET_EPSILON_MM = 1e-7;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function cross(a: OutlinePoint, b: OutlinePoint): number {
  return a.x * b.y - a.y * b.x;
}

function prepareEdges(polygon: OutlinePoint[]): PolygonEdge[] {
  return polygon.map((start, index) => {
    const end = polygon[(index + 1) % polygon.length];
    return {
      start,
      end,
      minX: Math.min(start.x, end.x),
      maxX: Math.max(start.x, end.x),
      minY: Math.min(start.y, end.y),
      maxY: Math.max(start.y, end.y)
    };
  });
}

function axisPoint(axis: 'x' | 'y', along: number, across: number): OutlinePoint {
  return axis === 'x' ? { x: along, y: across } : { x: across, y: along };
}

function lineIntersections(
  polygon: OutlinePoint[],
  axis: 'x' | 'y',
  across: number
): number[] {
  const hits: number[] = [];
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index];
    const b = polygon[(index + 1) % polygon.length];
    if (axis === 'x') {
      if (Math.abs(b.y - a.y) <= EPS) {
        if (Math.abs(across - a.y) <= EPS) hits.push(a.x, b.x);
        continue;
      }
      if (across < Math.min(a.y, b.y) || across > Math.max(a.y, b.y)) continue;
      const t = (across - a.y) / (b.y - a.y);
      hits.push(a.x + t * (b.x - a.x));
    } else {
      if (Math.abs(b.x - a.x) <= EPS) {
        if (Math.abs(across - a.x) <= EPS) hits.push(a.y, b.y);
        continue;
      }
      if (across < Math.min(a.x, b.x) || across > Math.max(a.x, b.x)) continue;
      const t = (across - a.x) / (b.x - a.x);
      hits.push(a.y + t * (b.y - a.y));
    }
  }
  return [...new Set(hits.map((hit) => Number(hit.toFixed(9))))].sort((a, b) => a - b);
}

function interiorIntervals(
  polygon: OutlinePoint[],
  axis: 'x' | 'y',
  across: number
): AxisSegment[] {
  const hits = lineIntersections(polygon, axis, across);
  const intervals: AxisSegment[] = [];
  for (let index = 0; index + 1 < hits.length; index++) {
    const start = hits[index];
    const end = hits[index + 1];
    if (end - start <= EPS) continue;
    const midpoint = axisPoint(axis, (start + end) / 2, across);
    if (!pointInPolygon(midpoint, polygon) && boundaryDistance(midpoint, polygon) > 1e-7) continue;
    intervals.push({ start: axisPoint(axis, start, across), end: axisPoint(axis, end, across) });
  }
  return intervals;
}

function distanceAt(edge: PolygonEdge, start: OutlinePoint, direction: Direction, t: number): number {
  return pointSegmentDistance({
    x: start.x + direction.x * t,
    y: start.y + direction.y * t
  }, edge.start, edge.end);
}

function minimumDistance(
  edge: PolygonEdge,
  start: OutlinePoint,
  direction: Direction
): { distance: number; t: number } {
  const directionLengthSquared = direction.x * direction.x + direction.y * direction.y;
  if (directionLengthSquared <= EPS) return { distance: distanceAt(edge, start, direction, 0), t: 0 };

  const edgeVector = {
    x: edge.end.x - edge.start.x,
    y: edge.end.y - edge.start.y
  };
  const edgeLengthSquared = edgeVector.x * edgeVector.x + edgeVector.y * edgeVector.y;
  const startOffset = {
    x: start.x - edge.start.x,
    y: start.y - edge.start.y
  };
  const projection0 = edgeLengthSquared > EPS
    ? (startOffset.x * edgeVector.x + startOffset.y * edgeVector.y) / edgeLengthSquared
    : 0;
  const projectionRate = edgeLengthSquared > EPS
    ? (direction.x * edgeVector.x + direction.y * edgeVector.y) / edgeLengthSquared
    : 0;

  const breakpoints = [0, 1];
  if (Math.abs(projectionRate) > EPS) {
    const first = -projection0 / projectionRate;
    const second = (1 - projection0) / projectionRate;
    if (first > 0 && first < 1) breakpoints.push(first);
    if (second > 0 && second < 1) breakpoints.push(second);
  }
  breakpoints.sort((a, b) => a - b);

  let bestDistance = Number.POSITIVE_INFINITY;
  let bestT = 0;
  for (let index = 0; index + 1 < breakpoints.length; index++) {
    const intervalStart = breakpoints[index];
    const intervalEnd = breakpoints[index + 1];
    if (intervalEnd - intervalStart <= EPS) continue;
    const midpointProjection = projection0 + projectionRate * (intervalStart + intervalEnd) / 2;
    let candidate: number;
    if (edgeLengthSquared <= EPS || midpointProjection <= 0) {
      candidate = clamp(
        ((edge.start.x - start.x) * direction.x + (edge.start.y - start.y) * direction.y) / directionLengthSquared,
        intervalStart,
        intervalEnd
      );
    } else if (midpointProjection >= 1) {
      candidate = clamp(
        ((edge.end.x - start.x) * direction.x + (edge.end.y - start.y) * direction.y) / directionLengthSquared,
        intervalStart,
        intervalEnd
      );
    } else {
      const directionCross = cross(edgeVector, direction);
      const offsetCross = cross(edgeVector, startOffset);
      candidate = Math.abs(directionCross) > EPS
        ? clamp(-offsetCross / directionCross, intervalStart, intervalEnd)
        : intervalStart;
    }
    const distance = distanceAt(edge, start, direction, candidate);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestT = candidate;
    }
  }
  return { distance: bestDistance, t: bestT };
}

function forbiddenInterval(
  edge: PolygonEdge,
  start: OutlinePoint,
  direction: Direction,
  radiusMm: number
): ParameterInterval | undefined {
  const minimum = minimumDistance(edge, start, direction);
  const target = radiusMm;
  if (minimum.distance >= target) return undefined;

  let intervalStart: number;
  if (distanceAt(edge, start, direction, 0) < target) {
    intervalStart = 0;
  } else {
    let outside = 0;
    let inside = minimum.t;
    for (let iteration = 0; iteration < CLEARANCE_SEARCH_ITERATIONS; iteration++) {
      const middle = (outside + inside) / 2;
      if (distanceAt(edge, start, direction, middle) > target) outside = middle;
      else inside = middle;
    }
    intervalStart = outside;
  }

  let intervalEnd: number;
  if (distanceAt(edge, start, direction, 1) < target) {
    intervalEnd = 1;
  } else {
    let inside = minimum.t;
    let outside = 1;
    for (let iteration = 0; iteration < CLEARANCE_SEARCH_ITERATIONS; iteration++) {
      const middle = (inside + outside) / 2;
      if (distanceAt(edge, start, direction, middle) > target) outside = middle;
      else inside = middle;
    }
    intervalEnd = outside;
  }
  return { start: intervalStart, end: intervalEnd };
}

function mergeIntervals(intervals: ParameterInterval[]): ParameterInterval[] {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: ParameterInterval[] = [];
  for (const interval of sorted) {
    const previous = merged[merged.length - 1];
    if (!previous || interval.start > previous.end + EPS) {
      merged.push({ ...interval });
      continue;
    }
    previous.end = Math.max(previous.end, interval.end);
  }
  return merged;
}

function clearanceTrimmedSegment(
  polygon: OutlinePoint[],
  edges: PolygonEdge[],
  interval: AxisSegment,
  radiusMm: number
): AxisSegment | undefined {
  const length = Math.hypot(interval.end.x - interval.start.x, interval.end.y - interval.start.y);
  if (length <= EPS) return undefined;
  const direction = {
    x: interval.end.x - interval.start.x,
    y: interval.end.y - interval.start.y
  };
  const minX = Math.min(interval.start.x, interval.end.x);
  const maxX = Math.max(interval.start.x, interval.end.x);
  const minY = Math.min(interval.start.y, interval.end.y);
  const maxY = Math.max(interval.start.y, interval.end.y);
  const target = radiusMm + CLEARANCE_TARGET_EPSILON_MM;
  const forbidden: ParameterInterval[] = [];

  for (const edge of edges) {
    if (
      edge.minX > maxX + target
      || edge.maxX < minX - target
      || edge.minY > maxY + target
      || edge.maxY < minY - target
    ) continue;
    const unsafe = forbiddenInterval(edge, interval.start, direction, radiusMm);
    if (unsafe) forbidden.push(unsafe);
  }

  const merged = mergeIntervals(forbidden);
  const safe: ParameterInterval[] = [];
  let cursor = 0;
  for (const unsafe of merged) {
    if (unsafe.start > cursor + EPS) safe.push({ start: cursor, end: unsafe.start });
    cursor = Math.max(cursor, unsafe.end);
  }
  if (cursor < 1 - EPS) safe.push({ start: cursor, end: 1 });
  if (safe.length !== 1 || safe[0].start <= EPS || safe[0].end >= 1 - EPS) return undefined;

  const trimmedLength = (safe[0].end - safe[0].start) * length;
  if (trimmedLength <= EPS) return undefined;
  const start = {
    x: interval.start.x + direction.x * safe[0].start,
    y: interval.start.y + direction.y * safe[0].start
  };
  const end = {
    x: interval.start.x + direction.x * safe[0].end,
    y: interval.start.y + direction.y * safe[0].end
  };
  if (
    boundaryDistance(start, polygon) < radiusMm - 1e-9
    || boundaryDistance(end, polygon) < radiusMm - 1e-9
  ) return undefined;
  return { start, end };
}

function positions(extentMin: number, extentMax: number, count: number, spacingMm: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [(extentMin + extentMax) / 2];
  const extent = extentMax - extentMin;
  const offset = (extent - (count - 1) * spacingMm) / 2;
  return Array.from({ length: count }, (_, index) => extentMin + offset + index * spacingMm);
}

function contains(segment: AxisSegment, point: OutlinePoint): boolean {
  const minX = Math.min(segment.start.x, segment.end.x) - 1e-7;
  const maxX = Math.max(segment.start.x, segment.end.x) + 1e-7;
  const minY = Math.min(segment.start.y, segment.end.y) - 1e-7;
  const maxY = Math.max(segment.start.y, segment.end.y) + 1e-7;
  return point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
}

function pathOf(segment: AxisSegment): Path3D {
  const from: Vec3 = { x: segment.start.x, y: segment.start.y, z: 0 };
  const to: Vec3 = { x: segment.end.x, y: segment.end.y, z: 0 };
  return makePath([line(from, to)]);
}

interface ShapeFillGeometryCounts {
  baseCount: number;
  passCount: number;
  spacingMm: number;
  baseAxis: 'x' | 'y';
  longExtentMm: number;
  shortExtentMm: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  rectMinX: number;
  rectMaxX: number;
  rectMinY: number;
  rectMaxY: number;
}

function deriveShapeFillCounts(
  outline: ShapeOutline,
  baseWireMm: number,
  weaveWireMm: number,
  clearanceMm: number,
  nestStepMm?: number
): ShapeFillGeometryCounts {
  if (!Number.isFinite(baseWireMm) || baseWireMm <= 0) {
    throw new Error('The base wire diameter must be a finite number greater than zero.');
  }
  if (!Number.isFinite(weaveWireMm) || weaveWireMm <= 0) {
    throw new Error('The weaving wire diameter must be a finite number greater than zero.');
  }
  if (!Number.isFinite(clearanceMm) || clearanceMm < 0) {
    throw new Error('The clearance must be a finite number greater than or equal to zero.');
  }
  const bounds = outlineBounds(outline);
  if (
    !Number.isFinite(bounds.minX)
    || !Number.isFinite(bounds.maxX)
    || !Number.isFinite(bounds.minY)
    || !Number.isFinite(bounds.maxY)
    || bounds.maxX - bounds.minX <= EPS
    || bounds.maxY - bounds.minY <= EPS
  ) {
    throw new Error('The shape outline is degenerate (zero width or height) and cannot be filled.');
  }
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const baseAxis: 'x' | 'y' = width >= height ? 'x' : 'y';
  const sampled = sampleOutline(outline);
  const polygon = sampled.points;
  const sagittaMm = fillSagittaMm(outline);
  const requiredRadiusMm = Math.max(baseWireMm, weaveWireMm) / 2 + sagittaMm;
  const inscribed = isConvexPolygon(polygon)
    ? largestInscribedRect(bounds, polygon, requiredRadiusMm, sagittaMm)
    : bounds;
  const inscribedWidth = inscribed.maxX - inscribed.minX;
  const inscribedHeight = inscribed.maxY - inscribed.minY;
  const longExtentMm = baseAxis === 'x' ? inscribedWidth : inscribedHeight;
  const shortExtentMm = baseAxis === 'x' ? inscribedHeight : inscribedWidth;
  const dMin = minimumFillSpacingMm(baseWireMm, weaveWireMm, clearanceMm);
  let spacingMm: number;
  if (nestStepMm === undefined) {
    spacingMm = Math.max(dMin, MIN_FILL_SPACING_MM);
  } else {
    if (!Number.isFinite(nestStepMm) || nestStepMm <= 0) {
      throw new Error('The nest step must be a finite number greater than zero.');
    }
    spacingMm = nestStepMm;
  }
  const baseCount = Math.floor((shortExtentMm - baseWireMm) / spacingMm) + 1;
  const passCount = Math.floor((longExtentMm - weaveWireMm) / spacingMm) + 1;
  if (!Number.isFinite(baseCount) || !Number.isFinite(passCount)) {
    throw new Error('The fill grid counts are not finite. Check the shape size, wire diameters and nest step.');
  }
  if (baseCount > MAX_FILL_AXIS_COUNT || passCount > MAX_FILL_AXIS_COUNT) {
    throw new Error(
      `The fill grid is too large: one axis needs ${Math.max(baseCount, passCount)} wires or passes, above the ${MAX_FILL_AXIS_COUNT} per-axis limit. Use a wider nest step or a smaller shape.`
    );
  }
  if (nestStepMm !== undefined && nestStepMm < dMin) {
    throw new Error(
      `The weaving wire does not fit between the base wires at this spacing — use a wider spacing or thinner wire (minimum ${dMin.toFixed(2)} mm for ${baseWireMm} mm base, ${weaveWireMm} mm weave and ${clearanceMm} mm clearance).`
    );
  }
  return {
    baseCount,
    passCount,
    spacingMm,
    baseAxis,
    longExtentMm,
    shortExtentMm,
    minX: bounds.minX,
    maxX: bounds.maxX,
    minY: bounds.minY,
    maxY: bounds.maxY,
    rectMinX: inscribed.minX,
    rectMaxX: inscribed.maxX,
    rectMinY: inscribed.minY,
    rectMaxY: inscribed.maxY
  };
}

export function shapeFillCounts(params: WeaveRecipeParams): { baseWires: number; weavingPasses: number; spacingMm: number } | undefined {
  if (params.layout !== 'fill' || !params.outline || params.outline.segments.length === 0) return undefined;
  const counts = deriveShapeFillCounts(
    params.outline,
    params.baseWireMm,
    params.weaveWireMm,
    params.clearanceMm,
    params.nestStepMm
  );
  return {
    baseWires: counts.baseCount,
    weavingPasses: counts.passCount,
    spacingMm: counts.spacingMm
  };
}

export function solveFillShapeWeave(
  matrix: InterlaceMatrix,
  params: WeaveRecipeParams
): SolvedWeave {
  const diagnostics: WeaveDiagnostic[] = [];
  const outline = params.outline;
  if (!outline) throw new Error('A filled shape needs an outline');
  const geometry = deriveShapeFillCounts(
    outline,
    params.baseWireMm,
    params.weaveWireMm,
    params.clearanceMm,
    params.nestStepMm
  );
  const sampled = sampleOutline(outline);
  const polygon = sampled.points;
  const baseAxis = geometry.baseAxis;
  const longExtent = geometry.longExtentMm;
  const shortExtent = geometry.shortExtentMm;
  const spacing = geometry.spacingMm;
  const baseCount = geometry.baseCount;
  const passCount = geometry.passCount;
  const clearanceOptions: WireClearanceOptions = {
    baseWireMm: params.baseWireMm,
    weaveWireMm: params.weaveWireMm,
    bendFactor: 2,
    clearanceMm: params.clearanceMm
  };
  const clearance = clearanceReport(clearanceOptions);
  const h = contactOffset(clearanceOptions);

  diagnostics.push({
    severity: 'info',
    code: 'shape-fill-counts',
    message: `${baseCount} base wires × ${passCount} weaving passes`,
    fix: `Base wires are spaced ${spacing.toFixed(2)} mm across the shape.`
  });

  if (baseCount < 2 || passCount < 1) {
    const missingBase = baseCount < 2;
    const missingPass = passCount < 1;
    const passWord = passCount === 1 ? 'pass' : 'passes';
    diagnostics.push({
      severity: 'error',
      code: 'shape-fill-too-small',
      message: `The shape is too small to fill: it fits only ${Math.max(0, baseCount)} base wires${missingBase ? ' (at least 2 are needed)' : ''}${missingPass ? ` and ${Math.max(0, passCount)} weaving ${passWord} (at least 1 is needed)` : ''}. A filled weave needs at least 2 base wires and 1 weaving pass.`,
      fix: 'Make the shape larger or reduce the wire spacing.'
    });
    return {
      technique: 'shape',
      strands: [],
      crossings: [],
      diagnostics,
      baseGapMm: spacing - params.baseWireMm,
      transitionGapMm: spacing - params.baseWireMm,
      actualHeightMm: 0,
      pickSpacingMm: spacing,
      transitionRadiusMm: Number.POSITIVE_INFINITY,
      transitionBendFactor: Number.POSITIVE_INFINITY,
      clearance,
      outlineLengthMm: sampleOutline(outline).lengthMm,
      stationPitchMm: spacing,
      stackHeightMm: shortExtent,
      fillLongExtentMm: longExtent,
      fillShortExtentMm: shortExtent
    };
  }

  const baseAcross = positions(
    baseAxis === 'x'
      ? geometry.rectMinY + params.baseWireMm / 2
      : geometry.rectMinX + params.baseWireMm / 2,
    baseAxis === 'x'
      ? geometry.rectMaxY - params.baseWireMm / 2
      : geometry.rectMaxX - params.baseWireMm / 2,
    baseCount,
    spacing
  );
  const baseIntervals = baseAcross.map((across) => interiorIntervals(polygon, baseAxis, across));
  const passAcross = positions(
    baseAxis === 'x'
      ? geometry.rectMinX + params.weaveWireMm / 2
      : geometry.rectMinY + params.weaveWireMm / 2,
    baseAxis === 'x'
      ? geometry.rectMaxX - params.weaveWireMm / 2
      : geometry.rectMaxY - params.weaveWireMm / 2,
    passCount,
    spacing
  );
  const passIntervals = passAcross.map((across) =>
    interiorIntervals(polygon, baseAxis === 'x' ? 'y' : 'x', across)
  );
  const hasSplitInterval = [...baseIntervals, ...passIntervals].some((intervals) => intervals.length > 1);
  const hasMissingInterval = [...baseIntervals, ...passIntervals].some((intervals) => intervals.length === 0);
  if (hasSplitInterval || hasMissingInterval) {
    diagnostics.push({
      severity: 'error',
      code: 'shape-fill-not-realizable',
      message: 'This shape cannot be filled with straight base wires yet — use Wrap the outline',
      fix: 'Choose Wrap the outline, or use a shape that every straight base wire and weaving pass can cross once.'
    });
    return {
      technique: 'shape',
      strands: [],
      crossings: [],
      diagnostics,
      baseGapMm: spacing - params.baseWireMm,
      transitionGapMm: spacing - params.baseWireMm,
      actualHeightMm: 0,
      pickSpacingMm: spacing,
      transitionRadiusMm: Number.POSITIVE_INFINITY,
      transitionBendFactor: Number.POSITIVE_INFINITY,
      clearance,
      outlineLengthMm: sampleOutline(outline).lengthMm,
      stationPitchMm: spacing,
      stackHeightMm: shortExtent,
      fillLongExtentMm: longExtent,
      fillShortExtentMm: shortExtent
    };
  }

  const clearanceSagittaMm = fillSagittaMm(outline);
  const edges = prepareEdges(polygon);
  const baseSegments: AxisSegment[] = [];
  for (const intervals of baseIntervals) {
    const segment = clearanceTrimmedSegment(
      polygon,
      edges,
      intervals[0],
      params.baseWireMm / 2 + clearanceSagittaMm
    );
    if (!segment) {
      diagnostics.push({
        severity: 'error',
        code: 'shape-fill-not-realizable',
        message: 'This shape cannot be filled with straight base wires yet — use Wrap the outline',
        fix: 'Choose Wrap the outline, or use a shape that every straight base wire and weaving pass can cross once.'
      });
      return {
        technique: 'shape',
        strands: [],
        crossings: [],
        diagnostics,
        baseGapMm: spacing - params.baseWireMm,
        transitionGapMm: spacing - params.baseWireMm,
        actualHeightMm: 0,
        pickSpacingMm: spacing,
        transitionRadiusMm: Number.POSITIVE_INFINITY,
        transitionBendFactor: Number.POSITIVE_INFINITY,
        clearance,
        outlineLengthMm: sampleOutline(outline).lengthMm,
        stationPitchMm: spacing,
        stackHeightMm: shortExtent,
        fillLongExtentMm: longExtent,
        fillShortExtentMm: shortExtent
      };
    }
    baseSegments.push(segment);
  }
  const passSegments: AxisSegment[] = [];
  for (const intervals of passIntervals) {
    const segment = clearanceTrimmedSegment(
      polygon,
      edges,
      intervals[0],
      params.weaveWireMm / 2 + clearanceSagittaMm
    );
    if (!segment) {
      diagnostics.push({
        severity: 'error',
        code: 'shape-fill-not-realizable',
        message: 'This shape cannot be filled with straight base wires yet — use Wrap the outline',
        fix: 'Choose Wrap the outline, or use a shape that every straight base wire and weaving pass can cross once.'
      });
      return {
        technique: 'shape',
        strands: [],
        crossings: [],
        diagnostics,
        baseGapMm: spacing - params.baseWireMm,
        transitionGapMm: spacing - params.baseWireMm,
        actualHeightMm: 0,
        pickSpacingMm: spacing,
        transitionRadiusMm: Number.POSITIVE_INFINITY,
        transitionBendFactor: Number.POSITIVE_INFINITY,
        clearance,
        outlineLengthMm: sampleOutline(outline).lengthMm,
        stationPitchMm: spacing,
        stackHeightMm: shortExtent,
        fillLongExtentMm: longExtent,
        fillShortExtentMm: shortExtent
      };
    }
    passSegments.push(segment);
  }

  const strands: SolvedStrand[] = [];
  baseSegments.forEach((segment, index) => {
    const path = pathOf(segment);
    strands.push({
      id: `fill_base_${index}`,
      role: 'base',
      index,
      wireDiameterMm: params.baseWireMm,
      lengthMm: path.lengthMm,
      path
    });
  });

  const crossings: SolvedCrossing[] = [];
  const gridPoint = (passIndex: number, endIndex: number): OutlinePoint => baseAxis === 'x'
    ? { x: passAcross[passIndex], y: baseAcross[endIndex] }
    : { x: baseAcross[endIndex], y: passAcross[passIndex] };
  passSegments.forEach((pass, passIndex) => {
    const contacts: { point: OutlinePoint; zMm: number; endIndex: number }[] = [];
    baseSegments.forEach((base, endIndex) => {
      const point = gridPoint(passIndex, endIndex);
      if (!contains(pass, point) || !contains(base, point)) return;
      const state = cellAt(matrix, passIndex, endIndex);
      contacts.push({ point, zMm: state === 'U' ? -h : h, endIndex });
    });
    contacts.sort((a, b) => baseAxis === 'x'
      ? a.point.y - b.point.y
      : a.point.x - b.point.x);
    const points: Vec3[] = [
      { x: pass.start.x, y: pass.start.y, z: 0 },
      ...contacts.map((contact) => ({ x: contact.point.x, y: contact.point.y, z: contact.zMm })),
      { x: pass.end.x, y: pass.end.y, z: 0 }
    ];
    const path = makePath(points.slice(1).map((point, index) => line(points[index], point)));
    strands.push({
      id: `fill_weft_${passIndex}`,
      role: 'weft',
      index: passIndex,
      wireDiameterMm: params.weaveWireMm,
      lengthMm: path.lengthMm,
      path
    });
    baseSegments.forEach((_base, endIndex) => {
      const point = gridPoint(passIndex, endIndex);
      const state = cellAt(matrix, passIndex, endIndex);
      crossings.push({
        id: `fill_x_${passIndex}_${endIndex}`,
        pickIndex: passIndex,
        endIndex,
        xMm: point.x,
        yMm: point.y,
        zMm: state === 'U' ? -h : h,
        warpOver: state === 'U'
      });
    });
  });

  return {
    technique: 'shape',
    strands,
    crossings,
    diagnostics,
    baseGapMm: spacing - params.baseWireMm,
    transitionGapMm: spacing - params.baseWireMm,
    actualHeightMm: shortExtent,
    pickSpacingMm: spacing,
    transitionRadiusMm: Number.POSITIVE_INFINITY,
    transitionBendFactor: Number.POSITIVE_INFINITY,
    clearance,
    outlineLengthMm: sampleOutline(outline).lengthMm,
    stationPitchMm: spacing,
    stackHeightMm: shortExtent,
    fillLongExtentMm: longExtent,
    fillShortExtentMm: shortExtent
  };
}
