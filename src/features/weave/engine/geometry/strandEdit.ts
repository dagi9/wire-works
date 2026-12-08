/**
 * Hand-made 3D edits of the strands of a weave — the "contents" of the smart
 * object.
 *
 * Two edits are enough for a wire bench:
 *
 *   • `moveStrand` — grab a whole wire and slide it (lift a base wire over
 *     the panel, push a weaving wire aside).
 *   • `pullStrand` — grab one spot of a wire and pull it; the rest of the
 *     wire follows smoothly, the way a real wire is bent.
 *
 * Both edits are stored as *deltas*, not as finished geometry. The solver
 * rebuilds the panel from the recipe and applies the deltas again, so a
 * parameter change keeps the maker's hand shape and `weave.resolve` still
 * goes back to the parametric panel.
 *
 * A shape weave has two more, given to a single base wire: `loop` puts a
 * loop of wire into the base wire and `wave` ripples a stretch of it. They
 * are parametric as well — the maker says *how big* the loop is, not where
 * every point of it lies — so a change of the shape keeps them.
 */

import type { Path3D, Vec3 } from './path3d';
import { add3, cross3, line, makePath, normalize3, pathSample, scale3, sub3 } from './path3d';

export interface StrandMoveEdit {
  kind: 'moveStrand';
  /** Stable key of the strand: `base:2`, `weft:3` or `add:<id>`. */
  strandKey: string;
  dxMm: number;
  dyMm: number;
  dzMm: number;
}

export interface StrandPullEdit {
  kind: 'pullStrand';
  /** Stable key of the strand: `base:2`, `weft:3` or `add:<id>`. */
  strandKey: string;
  /** Where along the strand the grab happened, 0 at the start, 1 at the end. */
  t: number;
  dxMm: number;
  dyMm: number;
  dzMm: number;
  /** How far the pull reaches along the wire, in mm. */
  falloffMm: number;
}

export type WeaveStrandEdit = StrandMoveEdit | StrandPullEdit;

/** A loop put into a wire: the wire crosses itself and comes back. */
export interface StrandLoopShape {
  kind: 'loop';
  /** Where along the wire the loop sits, 0 at the start, 1 at the end. */
  t: number;
  /** The radius of the loop, mm. */
  radiusMm: number;
  /** Which way the loop bulges: +1 to the left of the way the wire runs, -1 to the right. */
  side?: 1 | -1;
  /** The plane the loop bulges in: in the shape's plane, or out of it. */
  axis?: 'plane' | 'height';
}

/** A ripple in a wire: a stretch of it undulates. */
export interface StrandWaveShape {
  kind: 'wave';
  /** The middle of the ripple along the wire, 0 at the start, 1 at the end. */
  t: number;
  /** How far the wire moves at the crest, mm. */
  amplitudeMm: number;
  /** How long the ripple is, mm. */
  spanMm: number;
  /** How many waves it makes. */
  cycles?: number;
  /** Which way the wave bulges: +1 to the left of the way the wire runs, -1 to the right. */
  side?: 1 | -1;
  /** The plane the wave bulges in: in the shape's plane, or out of it. */
  axis?: 'plane' | 'height';
}

/** A hand-made shape given to one wire. */
export type WeaveWireShape = StrandLoopShape | StrandWaveShape;

/** The smallest reach of a pull, so a pull always touches the wire. */
const MIN_FALLOFF_MM = 0.25;

/** The distance between two samples of a hand-shaped wire, mm. */
const SHAPE_SAMPLE_MM = 0.25;

/** Slides a whole strand sideways. */
export function movePath(path: Path3D, delta: Vec3): Path3D {
  const elements = path.elements.map((element) => {
    if (element.kind === 'line') {
      return { ...element, from: add3(element.from, delta), to: add3(element.to, delta) };
    }
    return { ...element, center: add3(element.center, delta) };
  });
  return { elements, lengthMm: path.lengthMm };
}

/**
 * Pulls one spot of a strand and lets the neighbourhood follow.
 *
 * The strand is sampled, the points around the grab are moved with a smooth
 * (raised cosine) falloff and the strand is rebuilt from the moved points.
 */
export function pullPath(path: Path3D, edit: StrandPullEdit): Path3D {
  const length = path.lengthMm;
  if (length <= 0) return path;
  const falloff = Math.max(MIN_FALLOFF_MM, edit.falloffMm);
  const t = Math.max(0, Math.min(1, edit.t));
  const delta: Vec3 = { x: edit.dxMm, y: edit.dyMm, z: edit.dzMm };
  const count = Math.max(16, Math.min(400, Math.ceil(length / 1)));
  const samples = pathSample(path, count);
  const moved = samples.map((point, index) => {
    const s = index / (samples.length - 1);
    const distanceMm = Math.abs(s - t) * length;
    const weight = distanceMm >= falloff ? 0 : 0.5 * (1 + Math.cos((Math.PI * distanceMm) / falloff));
    if (weight === 0) return { ...point };
    return add3(point, { x: delta.x * weight, y: delta.y * weight, z: delta.z * weight });
  });
  const elements = [];
  for (let i = 1; i < moved.length; i++) elements.push(line(moved[i - 1], moved[i]));
  return makePath(elements);
}

/**
 * Puts a loop into a wire.
 *
 * The wire runs on, turns aside and makes one full turn of a circle before it
 * comes back to the line and runs on again — the loop every jeweller makes
 * when the wire crosses itself.
 */
export function loopPath(path: Path3D, shape: StrandLoopShape): Path3D {
  const length = path.lengthMm;
  if (length <= 0) return path;
  const radius = Math.max(0.2, shape.radiusMm);
  const t = Math.max(0, Math.min(1, shape.t));
  const samples = pathSample(path, sampleCount(length));
  const step = length / (samples.length - 1);
  const centreIndex = Math.round(t * (samples.length - 1));
  // The window has to hold the whole circle of the loop.
  const half = Math.max(2, Math.round((Math.PI * radius) / step));
  const from = Math.max(0, centreIndex - half);
  const to = Math.min(samples.length - 1, centreIndex + half);
  if (to - from < 3) return path;

  const centre = samples[centreIndex];
  const tangent = tangentAt(samples, centreIndex);
  const direction = bulgeDirection(tangent, shape);
  const moved = samples.map((point) => ({ ...point }));
  const count = to - from;
  for (let i = 0; i <= count; i++) {
    const phi = (2 * Math.PI * i) / count;
    const across = radius * (1 - Math.cos(phi));
    const along = radius * Math.sin(phi);
    moved[from + i] = {
      x: centre.x + direction.x * across + tangent.x * along,
      y: centre.y + direction.y * across + tangent.y * along,
      z: centre.z + direction.z * across + tangent.z * along
    };
  }
  return makePath(polyline(moved));
}

/** Ripples a stretch of a wire. */
export function wavePath(path: Path3D, shape: StrandWaveShape): Path3D {
  const length = path.lengthMm;
  if (length <= 0) return path;
  const span = Math.max(0.5, Math.min(shape.spanMm, length));
  const amplitude = shape.amplitudeMm;
  const cycles = Math.max(1, shape.cycles ?? 2);
  const centre = Math.max(0, Math.min(1, shape.t)) * length;
  const from = Math.max(0, centre - span / 2);
  const to = Math.min(length, centre + span / 2);
  if (to - from < 1e-6) return path;

  const samples = pathSample(path, sampleCount(length));
  const moved = samples.map((point, index) => {
    const s = (index / (samples.length - 1)) * length;
    if (s <= from || s >= to) return { ...point };
    const u = (s - from) / (to - from);
    const envelope = Math.sin(Math.PI * u);
    const offset = amplitude * envelope * Math.sin(2 * Math.PI * cycles * u);
    const direction = bulgeDirection(tangentAt(samples, index), shape);
    return {
      x: point.x + direction.x * offset,
      y: point.y + direction.y * offset,
      z: point.z + direction.z * offset
    };
  });
  return makePath(polyline(moved));
}

/** Applies one edit to a strand path. */
export function applyStrandEdit(path: Path3D, edit: WeaveStrandEdit): Path3D {
  if (edit.kind === 'moveStrand') {
    return movePath(path, { x: edit.dxMm, y: edit.dyMm, z: edit.dzMm });
  }
  return pullPath(path, edit);
}

/** Applies one hand-made shape to a strand path. */
export function applyWireShape(path: Path3D, shape: WeaveWireShape): Path3D {
  if (shape.kind === 'loop') return loopPath(path, shape);
  return wavePath(path, shape);
}

/** The identity of an edit: two edits with the same identity replace each other. */
export function strandEditIdentity(edit: WeaveStrandEdit): string {
  if (edit.kind === 'moveStrand') return `move:${edit.strandKey}`;
  return `pull:${edit.strandKey}:${edit.t.toFixed(4)}`;
}

/** How many samples a hand-shaped wire is cut into. */
function sampleCount(lengthMm: number): number {
  return Math.max(24, Math.min(1200, Math.ceil(lengthMm / SHAPE_SAMPLE_MM) + 1));
}

/** The direction the wire runs at a sample. */
function tangentAt(samples: Vec3[], index: number): Vec3 {
  const before = samples[Math.max(0, index - 1)];
  const after = samples[Math.min(samples.length - 1, index + 1)];
  const tangent = normalize3(sub3(after, before));
  return tangent.x === 0 && tangent.y === 0 && tangent.z === 0 ? { x: 1, y: 0, z: 0 } : tangent;
}

/**
 * The direction a loop or a wave bulges in.
 *
 * In the shape's plane the bulge goes sideways, to the left or to the right
 * of the way the wire runs; out of the plane it goes up or down.
 */
function bulgeDirection(tangent: Vec3, shape: { side?: 1 | -1; axis?: 'plane' | 'height' }): Vec3 {
  const side = shape.side ?? 1;
  if (shape.axis === 'height') return { x: 0, y: 0, z: side };
  const sideways = normalize3(cross3(tangent, { x: 0, y: 0, z: 1 }));
  if (sideways.x === 0 && sideways.y === 0 && sideways.z === 0) return { x: 0, y: 0, z: side };
  return scale3(sideways, side);
}

/** The line elements of a polyline. */
function polyline(points: Vec3[]) {
  const elements = [];
  for (let i = 1; i < points.length; i++) elements.push(line(points[i - 1], points[i]));
  return elements;
}

