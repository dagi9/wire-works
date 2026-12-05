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
 */

import type { Path3D, Vec3 } from './path3d';
import { add3, line, makePath, pathSample } from './path3d';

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

/** The smallest reach of a pull, so a pull always touches the wire. */
const MIN_FALLOFF_MM = 0.25;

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

/** Applies one edit to a strand path. */
export function applyStrandEdit(path: Path3D, edit: WeaveStrandEdit): Path3D {
  if (edit.kind === 'moveStrand') {
    return movePath(path, { x: edit.dxMm, y: edit.dyMm, z: edit.dzMm });
  }
  return pullPath(path, edit);
}

/** The identity of an edit: two edits with the same identity replace each other. */
export function strandEditIdentity(edit: WeaveStrandEdit): string {
  if (edit.kind === 'moveStrand') return `move:${edit.strandKey}`;
  return `pull:${edit.strandKey}:${edit.t.toFixed(4)}`;
}
