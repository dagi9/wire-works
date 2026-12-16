import type { OutlinePoint, ShapeOutline, ShapeSegment } from '../features/weave/engine/geometry/outline';

interface WarpBase {
  id: string;
  enabled: boolean;
}

export interface ArcWarpOperation extends WarpBase {
  kind: 'arc';
  /** Horizontal distortion, normally in the -1…1 range. */
  horizontal: number;
  /** Vertical distortion, normally in the -1…1 range. */
  vertical: number;
}

export interface BulgeWarpOperation extends WarpBase {
  kind: 'bulge';
  horizontal: number;
  vertical: number;
}

export interface WaveWarpOperation extends WarpBase {
  kind: 'wave';
  amplitudeMm: number;
  wavelengthMm: number;
  phaseDeg: number;
  /** The direction along which the wave travels; displacement is perpendicular. */
  axis: 'x' | 'y';
}

export interface TwistWarpOperation extends WarpBase {
  kind: 'twist';
  angleDeg: number;
  pivot?: OutlinePoint;
}

export type SketchWarpOperation = ArcWarpOperation | BulgeWarpOperation | WaveWarpOperation | TwistWarpOperation;

const MAX_SAMPLES_PER_SEGMENT = 257;

function clonePoint(point: OutlinePoint): OutlinePoint {
  return { x: point.x, y: point.y };
}

function cloneSegment(segment: ShapeSegment): ShapeSegment {
  if (segment.kind === 'line') return { kind: 'line', from: clonePoint(segment.from), to: clonePoint(segment.to) };
  if (segment.kind === 'poly') return { kind: 'poly', points: segment.points.map(clonePoint) };
  return { ...segment, center: clonePoint(segment.center) };
}

function sample(segment: ShapeSegment): OutlinePoint[] {
  if (segment.kind === 'line') return [clonePoint(segment.from), clonePoint(segment.to)];
  if (segment.kind === 'poly') return segment.points.map(clonePoint);
  const radius = Math.abs(segment.radiusMm);
  const tolerance = 0.02;
  const flat = radius > 0 ? 1 - Math.min(1, tolerance / radius) : -1;
  const step = 2 * Math.acos(Math.max(-1, Math.min(1, flat)));
  const count = Math.min(MAX_SAMPLES_PER_SEGMENT, Math.max(2, Math.ceil(Math.abs(segment.sweepAngleRad) / Math.max(0.001, step))));
  return Array.from({ length: count + 1 }, (_, index) => {
    const angle = segment.startAngleRad + (segment.sweepAngleRad * index) / count;
    return {
      x: segment.center.x + radius * Math.cos(angle),
      y: segment.center.y + radius * Math.sin(angle)
    };
  });
}

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
}

function boundsOf(segments: ShapeSegment[]): Bounds {
  const points = segments.flatMap((segment) => sample(segment));
  if (points.length === 0) throw new Error('A warp needs sketch geometry');
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    width: Math.max(1e-9, maxX - minX),
    height: Math.max(1e-9, maxY - minY)
  };
}

function applyOperation(point: OutlinePoint, operation: SketchWarpOperation, bounds: Bounds): OutlinePoint {
  const nx = (point.x - bounds.cx) / (bounds.width / 2);
  const ny = (point.y - bounds.cy) / (bounds.height / 2);
  if (operation.kind === 'arc') {
    return {
      x: point.x + operation.horizontal * (bounds.width / 2) * Math.max(0, 1 - ny * ny),
      y: point.y + operation.vertical * (bounds.height / 2) * Math.max(0, 1 - nx * nx)
    };
  }
  if (operation.kind === 'bulge') {
    const radial = Math.min(1, (nx * nx + ny * ny) / 2);
    const scale = 1 + (operation.horizontal + operation.vertical) * 0.5 * (1 - radial);
    return { x: bounds.cx + (point.x - bounds.cx) * scale, y: bounds.cy + (point.y - bounds.cy) * scale };
  }
  if (operation.kind === 'wave') {
    const wavelength = Math.max(1e-6, Math.abs(operation.wavelengthMm));
    const phase = (operation.phaseDeg * Math.PI) / 180;
    const offset = operation.amplitudeMm * Math.sin((2 * Math.PI * (operation.axis === 'x' ? point.x : point.y)) / wavelength + phase);
    return operation.axis === 'x' ? { x: point.x, y: point.y + offset } : { x: point.x + offset, y: point.y };
  }
  const pivot = operation.pivot ?? { x: bounds.cx, y: bounds.cy };
  const angle = (operation.angleDeg * Math.PI / 180) * ny;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const x = point.x - pivot.x;
  const y = point.y - pivot.y;
  return { x: pivot.x + x * cos - y * sin, y: pivot.y + x * sin + y * cos };
}

/** Evaluate a non-destructive warp stack without mutating its source outline. */
export function applySketchWarps(outline: ShapeOutline, operations: SketchWarpOperation[]): ShapeOutline {
  const active = operations.filter((operation) => operation.enabled);
  if (active.length === 0) {
    return {
      ...outline,
      segments: outline.segments.map(cloneSegment),
      ...(outline.curveIds ? { curveIds: [...outline.curveIds] } : {})
    };
  }
  let segments: ShapeSegment[] = outline.segments.map((segment) => ({ kind: 'poly', points: sample(segment) }));
  for (const operation of active) {
    if (![operation.id, operation.kind].every((value) => typeof value === 'string')) throw new Error('Invalid warp operation');
    const bounds = boundsOf(segments);
    segments = segments.map((segment) => {
      if (segment.kind !== 'poly') throw new Error('Internal warp sampling error');
      return {
        kind: 'poly',
        points: segment.points.map((point) => {
          const warped = applyOperation(point, operation, bounds);
          if (!Number.isFinite(warped.x) || !Number.isFinite(warped.y)) throw new Error('Warp produced non-finite geometry');
          return warped;
        })
      };
    });
  }
  return {
    ...outline,
    segments,
    ...(outline.curveIds ? { curveIds: [...outline.curveIds] } : {})
  };
}
