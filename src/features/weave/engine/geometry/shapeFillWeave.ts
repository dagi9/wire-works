import type { InterlaceMatrix } from '../matrix/types';
import { cellAt } from '../matrix/types';
import type { WeaveDiagnostic } from '../matrix/rules';
import type { WeaveRecipeParams } from '../recipe';
import { clearanceReport, contactOffset, type WireClearanceOptions } from './clearance';
import { sampleOutline, type OutlinePoint, type ShapeOutline } from './outline';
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
  if (count <= 1) return [(extentMin + extentMax) / 2];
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
}

function deriveShapeFillCounts(
  outline: ShapeOutline,
  baseWireMm: number,
  weaveWireMm: number,
  clearanceMm: number,
  nestStepMm?: number
): ShapeFillGeometryCounts {
  const polygon = sampleOutline(outline).points;
  const xs = polygon.map((point) => point.x);
  const ys = polygon.map((point) => point.y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  const baseAxis: 'x' | 'y' = width >= height ? 'x' : 'y';
  const longExtentMm = baseAxis === 'x' ? width : height;
  const shortExtentMm = baseAxis === 'x' ? height : width;
  const spacingMm = nestStepMm ?? Math.max(baseWireMm + clearanceMm, 2);
  return {
    baseCount: Math.floor((shortExtentMm - baseWireMm) / spacingMm) + 1,
    passCount: Math.floor((longExtentMm - weaveWireMm) / spacingMm) + 1,
    spacingMm,
    baseAxis,
    longExtentMm,
    shortExtentMm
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
  const counts = shapeFillCounts(params);
  if (!counts) throw new Error('A filled shape needs fill parameters and an outline');
  const geometry = deriveShapeFillCounts(
    outline,
    params.baseWireMm,
    params.weaveWireMm,
    params.clearanceMm,
    params.nestStepMm
  );
  const polygon = sampleOutline(outline).points;
  const xs = polygon.map((point) => point.x);
  const ys = polygon.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const baseAxis = geometry.baseAxis;
  const longExtent = geometry.longExtentMm;
  const shortExtent = geometry.shortExtentMm;
  const spacing = counts.spacingMm;
  const baseCount = counts.baseWires;
  const passCount = counts.weavingPasses;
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

  if (baseCount < 2) {
    diagnostics.push({
      severity: 'error',
      code: 'shape-fill-too-small',
      message: `The shape is too small to fill: it fits only ${Math.max(0, baseCount)} base wire${baseCount === 1 ? '' : 's'}. A filled weave needs at least 2 base wires.`,
      fix: 'Make the shape larger or reduce the base-wire spacing.'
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
    baseAxis === 'x' ? minY : minX,
    baseAxis === 'x' ? maxY : maxX,
    baseCount,
    spacing
  );
  const baseIntervals = baseAcross.map((across) => interiorIntervals(polygon, baseAxis, across));
  const passAcross = positions(
    baseAxis === 'x' ? minX : minY,
    baseAxis === 'x' ? maxX : maxY,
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

  const edges = prepareEdges(polygon);
  const baseSegments: AxisSegment[] = [];
  for (const intervals of baseIntervals) {
    const segment = clearanceTrimmedSegment(
      polygon,
      edges,
      intervals[0],
      params.baseWireMm / 2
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
      params.weaveWireMm / 2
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
  passSegments.forEach((pass, passIndex) => {
    const contacts: { point: OutlinePoint; zMm: number; endIndex: number }[] = [];
    baseSegments.forEach((base, endIndex) => {
      const point = baseAxis === 'x'
        ? { x: pass.start.x, y: base.start.y }
        : { x: base.start.x, y: pass.start.y };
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
    contacts.forEach((contact) => crossings.push({
      id: `fill_x_${passIndex}_${contact.endIndex}`,
      pickIndex: passIndex,
      endIndex: contact.endIndex,
      xMm: contact.point.x,
      yMm: contact.point.y,
      zMm: contact.zMm,
      warpOver: cellAt(matrix, passIndex, contact.endIndex) === 'U'
    }));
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
