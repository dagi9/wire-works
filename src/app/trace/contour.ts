import type { ComponentOutlineCurve } from '../../domain/components';
import type { CurveSegment } from '../../geometry/curves';
import type { Vec2 } from '../../math/vector';

/**
 * E27 — tracing a silhouette into an editable outline.
 *
 * The maker draws a shape (or photographs one) and wants a **stone**, a
 * **bead** or a **resin cavity** that has that shape. The trace turns the
 * silhouette into real curve data:
 *
 *   1. **threshold** — points closer together than the noise floor are
 *      dropped; the hand (or the scanner) produces plenty of them.
 *   2. **Douglas–Peucker** — the contour is reduced to the corners that
 *      matter, with a tolerance the maker can see and change.
 *   3. the surviving points become the line segments of a **closed loop** —
 *      editable curve data, not a frozen bitmap shape.
 *
 * The same code traces a bitmap: the image is binarised (dark = object) and
 * the boundary of the object is followed along the pixel grid.
 */

export interface TraceOptions {
  /** Minimum distance between two kept points (mm) — the noise threshold. */
  thresholdMm: number;
  /** Douglas–Peucker tolerance (mm). */
  toleranceMm: number;
}

export const DEFAULT_TRACE_OPTIONS: TraceOptions = {
  thresholdMm: 0.2,
  toleranceMm: 0.3
};

/** A bitmap the tracer can read: RGBA bytes, row-major. */
export interface ImageDataLike {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

export interface ImageTraceOptions extends TraceOptions {
  /** Luminance threshold (0 … 255): a pixel darker than this belongs to the object. */
  threshold: number;
  /** Millimetres per pixel. */
  mmPerPx: number;
  /** Where the top-left corner of the image sits in document millimetres. */
  originMm?: Vec2;
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Drop points that sit closer than `thresholdMm` from the point before them. */
export function thresholdPoints(points: Vec2[], thresholdMm: number): Vec2[] {
  const threshold = Math.max(0, thresholdMm);
  const out: Vec2[] = [];
  for (const point of points ?? []) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const last = out[out.length - 1];
    if (last && distance(last, point) < threshold) continue;
    out.push({ x: point.x, y: point.y });
  }
  return out;
}

/** Perpendicular distance of a point from the line through a and b. */
function pointLineDistance(point: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length <= 1e-12) return Math.hypot(point.x - a.x, point.y - a.y);
  return Math.abs((point.y - a.y) * dx - (point.x - a.x) * dy) / length;
}

/** Douglas–Peucker simplification of an open polyline. */
export function simplifyPolyline(points: Vec2[], toleranceMm: number): Vec2[] {
  if (points.length <= 2) return points.map((point) => ({ ...point }));
  const tolerance = Math.max(0, toleranceMm);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [from, to] = stack.pop()!;
    let worst = 0;
    let worstIndex = -1;
    for (let i = from + 1; i < to; i += 1) {
      const deviation = pointLineDistance(points[i], points[from], points[to]);
      if (deviation > worst) {
        worst = deviation;
        worstIndex = i;
      }
    }
    if (worstIndex >= 0 && worst > tolerance) {
      keep[worstIndex] = 1;
      stack.push([from, worstIndex], [worstIndex, to]);
    }
  }
  const out: Vec2[] = [];
  for (let i = 0; i < points.length; i += 1) {
    if (keep[i]) out.push({ ...points[i] });
  }
  return out;
}

/**
 * Douglas–Peucker for a **closed** contour.
 *
 * A closed ring has no ends, so it is cut at its two extreme points and each
 * half is simplified on its own.
 */
export function simplifyClosedContour(points: Vec2[], toleranceMm: number): Vec2[] {
  if (points.length <= 3) return points.map((point) => ({ ...point }));
  let minIndex = 0;
  let maxIndex = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].x < points[minIndex].x) minIndex = i;
    if (points[i].x > points[maxIndex].x) maxIndex = i;
  }
  if (minIndex === maxIndex) return simplifyPolyline(points, toleranceMm);

  const first = minIndex < maxIndex ? minIndex : maxIndex;
  const second = minIndex < maxIndex ? maxIndex : minIndex;
  const forward = points.slice(first, second + 1);
  const backward = [...points.slice(second), ...points.slice(0, first + 1)];
  const simplifiedForward = simplifyPolyline(forward, toleranceMm);
  const simplifiedBackward = simplifyPolyline(backward, toleranceMm);
  // The two halves share their end points; keep them once.
  return [...simplifiedForward.slice(0, -1), ...simplifiedBackward.slice(0, -1)];
}

/**
 * The closed loop of line segments that describes a contour.
 *
 * The result is ready for `component.setOutline`: at least three segments,
 * every join exactly closed.
 */
export function outlineFromPoints(points: Vec2[], options: Partial<TraceOptions> = {}): ComponentOutlineCurve[] {
  const thresholdMm = options.thresholdMm ?? DEFAULT_TRACE_OPTIONS.thresholdMm;
  const toleranceMm = options.toleranceMm ?? DEFAULT_TRACE_OPTIONS.toleranceMm;
  const kept = thresholdPoints(points, thresholdMm);
  if (kept.length < 3) {
    throw new Error('The traced silhouette needs at least three points');
  }
  let simplified = simplifyClosedContour(kept, toleranceMm);
  if (simplified.length < 3) simplified = kept;
  if (simplified.length < 3) {
    throw new Error('The traced silhouette needs at least three points');
  }
  const curves: ComponentOutlineCurve[] = simplified.map((point, index) => ({
    id: `cmp_outline_${index}` as ComponentOutlineCurve['id'],
    segment: {
      type: 'line',
      start: { ...point },
      end: { ...simplified[(index + 1) % simplified.length] }
    } as CurveSegment
  }));
  return curves;
}

/** Sample a drawn curve into the points the tracer works on. */
export function pointsFromSegment(segment: CurveSegment, samples = 64): Vec2[] {
  const out: Vec2[] = [];
  const count = Math.max(2, samples);
  if (segment.type === 'line') {
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      out.push({
        x: segment.start.x + (segment.end.x - segment.start.x) * t,
        y: segment.start.y + (segment.end.y - segment.start.y) * t
      });
    }
    return out;
  }
  if (segment.type === 'cubic') {
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      const v = 1 - t;
      out.push({
        x: v * v * v * segment.p0.x + 3 * v * v * t * segment.p1.x + 3 * v * t * t * segment.p2.x + t * t * t * segment.p3.x,
        y: v * v * v * segment.p0.y + 3 * v * v * t * segment.p1.y + 3 * v * t * t * segment.p2.y + t * t * t * segment.p3.y
      });
    }
    return out;
  }
  for (let i = 0; i <= count; i += 1) {
    const angle = segment.startAngleRad + (segment.sweepAngleRad * i) / count;
    out.push({
      x: segment.center.x + segment.radiusMm * Math.cos(angle),
      y: segment.center.y + segment.radiusMm * Math.sin(angle)
    });
  }
  return out;
}

/**
 * Split a bitmap into object and background.
 * A pixel belongs to the object when its luminance is below the threshold
 * (a dark stone on a light bench).
 */
export function binariseImage(image: ImageDataLike, threshold: number): boolean[][] {
  const level = Math.min(255, Math.max(0, threshold));
  const mask: boolean[][] = [];
  for (let y = 0; y < image.height; y += 1) {
    const row: boolean[] = [];
    for (let x = 0; x < image.width; x += 1) {
      const index = (y * image.width + x) * 4;
      const r = image.data[index] ?? 255;
      const g = image.data[index + 1] ?? 255;
      const b = image.data[index + 2] ?? 255;
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      row.push(luminance < level);
    }
    mask.push(row);
  }
  return mask;
}

interface PixelPoint {
  x: number;
  y: number;
}

/**
 * Follow the outline of the object in a binary mask.
 *
 * The boundary is followed along the **crack** between the object and the
 * background (the corner lattice of the pixels), so the result is a closed
 * polygon without holes and without the staircase of the cell centres.
 * Every blob gets its own loop; the longest one is the silhouette.
 */
export function traceSilhouette(mask: boolean[][]): PixelPoint[] {
  const loops = traceBoundaryLoops(mask);
  if (loops.length === 0) return [];
  return loops.reduce((best, loop) => (loop.length > best.length ? loop : best), loops[0]);
}

/** Every closed boundary loop of a binary mask. */
export function traceBoundaryLoops(mask: boolean[][]): PixelPoint[][] {
  const height = mask.length;
  if (height === 0) return [];
  const width = mask[0].length;
  if (width === 0) return [];

  const isObject = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && y < height && x < width && mask[y][x];

  // The directed boundary edges. The object always lies on the right.
  const edges = new Map<string, PixelPoint[]>();
  const push = (from: PixelPoint, to: PixelPoint) => {
    const key = `${from.x},${from.y}`;
    const list = edges.get(key);
    if (list) list.push(to);
    else edges.set(key, [to]);
  };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y][x]) continue;
      if (!isObject(x, y - 1)) push({ x, y }, { x: x + 1, y });
      if (!isObject(x + 1, y)) push({ x: x + 1, y }, { x: x + 1, y: y + 1 });
      if (!isObject(x, y + 1)) push({ x: x + 1, y: y + 1 }, { x, y: y + 1 });
      if (!isObject(x - 1, y)) push({ x, y: y + 1 }, { x, y });
    }
  }

  const loops: PixelPoint[][] = [];
  const visited = new Set<string>();
  for (const [startKey, targets] of edges) {
    for (const target of targets) {
      if (visited.has(`${startKey}>${target.x},${target.y}`)) continue;
      const start: PixelPoint = { x: Number(startKey.split(',')[0]), y: Number(startKey.split(',')[1]) };
      const loop: PixelPoint[] = [start];
      let edgeFrom = start;
      let edgeTo = target;
      let guard = 0;
      while (guard < 1_000_000) {
        guard += 1;
        visited.add(`${edgeFrom.x},${edgeFrom.y}>${edgeTo.x},${edgeTo.y}`);
        if (edgeTo.x === start.x && edgeTo.y === start.y) break;
        loop.push({ x: edgeTo.x, y: edgeTo.y });
        const options = edges.get(`${edgeTo.x},${edgeTo.y}`);
        if (!options || options.length === 0) break;
        const next = options.find(
          (option) => !visited.has(`${edgeTo.x},${edgeTo.y}>${option.x},${option.y}`)
        );
        if (!next) break;
        edgeFrom = edgeTo;
        edgeTo = next;
      }
      if (loop.length >= 4) loops.push(loop);
    }
  }
  return loops;
}

/**
 * The silhouette of a picture, in document millimetres.
 *
 * The image is binarised (dark = object), the boundary of the object is
 * followed and the result is placed on the canvas with the scale of the
 * underlay.
 */
export function silhouettePointsFromImage(
  image: ImageDataLike,
  options: Partial<ImageTraceOptions> = {}
): Vec2[] {
  const threshold = options.threshold ?? 128;
  const mmPerPx = options.mmPerPx ?? 1;
  const origin = options.originMm ?? { x: 0, y: 0 };
  const mask = binariseImage(image, threshold);
  const loop = traceSilhouette(mask);
  if (loop.length < 4) {
    throw new Error('No silhouette found in the image');
  }
  return loop.map((point) => ({
    x: origin.x + point.x * mmPerPx,
    y: origin.y - point.y * mmPerPx
  }));
}

/**
 * The whole picture → outline pipeline: binarise, follow the silhouette,
 * simplify, and build the closed loop.
 */
export function outlineFromImage(image: ImageDataLike, options: Partial<ImageTraceOptions> = {}): ComponentOutlineCurve[] {
  const millimetres = silhouettePointsFromImage(image, options);
  return outlineFromPoints(millimetres, {
    thresholdMm: options.thresholdMm ?? 0,
    toleranceMm: options.toleranceMm ?? DEFAULT_TRACE_OPTIONS.toleranceMm
  });
}
