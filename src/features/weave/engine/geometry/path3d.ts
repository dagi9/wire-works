/**
 * Minimal 3D path model used by the weave solver.
 *
 * A strand is a chain of straight lines and circular arcs. Weave geometry
 * needs exactly these two primitives: the weaving wire runs straight between
 * base wires and dives around them on circular arcs, while the base wires
 * undulate on arcs in the panel plane.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LineElement3D {
  kind: 'line';
  from: Vec3;
  to: Vec3;
}

export interface ArcElement3D {
  kind: 'arc';
  center: Vec3;
  /** Unit normal of the arc plane. */
  normal: Vec3;
  /** Unit vector inside the arc plane that points at the start angle. */
  basisU: Vec3;
  radiusMm: number;
  startAngleRad: number;
  /** Signed sweep; positive turns from basisU toward normal × basisU. */
  sweepAngleRad: number;
}

export type PathElement3D = LineElement3D | ArcElement3D;

export interface Path3D {
  elements: PathElement3D[];
  lengthMm: number;
}

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale3(a: Vec3, factor: number): Vec3 {
  return { x: a.x * factor, y: a.y * factor, z: a.z * factor };
}

export function length3(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x
  };
}

export function normalize3(a: Vec3): Vec3 {
  const len = length3(a);
  if (len === 0) return { x: 0, y: 0, z: 0 };
  return scale3(a, 1 / len);
}

export function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function distance3(a: Vec3, b: Vec3): number {
  return length3(sub3(a, b));
}

/** Point on an arc at an absolute angle. */
export function arcPoint(element: ArcElement3D, angleRad: number): Vec3 {
  const v = cross3(element.normal, element.basisU);
  return {
    x: element.center.x + element.radiusMm * (Math.cos(angleRad) * element.basisU.x + Math.sin(angleRad) * v.x),
    y: element.center.y + element.radiusMm * (Math.cos(angleRad) * element.basisU.y + Math.sin(angleRad) * v.y),
    z: element.center.z + element.radiusMm * (Math.cos(angleRad) * element.basisU.z + Math.sin(angleRad) * v.z)
  };
}

export function arcStart(element: ArcElement3D): Vec3 {
  return arcPoint(element, element.startAngleRad);
}

export function arcEnd(element: ArcElement3D): Vec3 {
  return arcPoint(element, element.startAngleRad + element.sweepAngleRad);
}

export function arcTangent(element: ArcElement3D): Vec3 {
  return arcTangentAt(element, element.startAngleRad + element.sweepAngleRad);
}

/** Tangent of an arc at an absolute angle, following the direction of travel. */
export function arcTangentAt(element: ArcElement3D, angleRad: number): Vec3 {
  const v = cross3(element.normal, element.basisU);
  const sign = Math.sign(element.sweepAngleRad) || 1;
  return normalize3(
    scale3(
      {
        x: -Math.sin(angleRad) * element.basisU.x + Math.cos(angleRad) * v.x,
        y: -Math.sin(angleRad) * element.basisU.y + Math.cos(angleRad) * v.y,
        z: -Math.sin(angleRad) * element.basisU.z + Math.cos(angleRad) * v.z
      },
      sign
    )
  );
}

export function elementLength(element: PathElement3D): number {
  if (element.kind === 'line') return distance3(element.from, element.to);
  return element.radiusMm * Math.abs(element.sweepAngleRad);
}

/** Total length of a path. */
export function pathLength(path: Path3D): number {
  return path.elements.reduce((sum, element) => sum + elementLength(element), 0);
}

/** Point at normalised parameter t along the whole path. */
export function pathPointAt(path: Path3D, t: number): Vec3 {
  const total = path.lengthMm;
  if (path.elements.length === 0) return { x: 0, y: 0, z: 0 };
  if (total <= 0) return arcOrLineStart(path.elements[0]);
  let target = Math.max(0, Math.min(1, t)) * total;
  for (const element of path.elements) {
    const len = elementLength(element);
    if (target <= len || element === path.elements[path.elements.length - 1]) {
      const local = len === 0 ? 0 : Math.max(0, Math.min(1, target / len));
      if (element.kind === 'line') {
        return {
          x: element.from.x + (element.to.x - element.from.x) * local,
          y: element.from.y + (element.to.y - element.from.y) * local,
          z: element.from.z + (element.to.z - element.from.z) * local
        };
      }
      return arcPoint(element, element.startAngleRad + element.sweepAngleRad * local);
    }
    target -= len;
  }
  return arcOrLineStart(path.elements[0]);
}

function arcOrLineStart(element: PathElement3D): Vec3 {
  return element.kind === 'line' ? element.from : arcStart(element);
}

export interface PathFrame {
  point: Vec3;
  tangent: Vec3;
  /** Unit contact normal, seeded by the master outline and transported at the station. */
  normal: Vec3;
}

/** Evaluate a deterministic station frame on an open or closed path. */
export function pathFrameAt(path: Path3D, t: number, normalHint: Vec3 = { x: 1, y: 0, z: 0 }): PathFrame {
  if (!(path.lengthMm > 0) || path.elements.length === 0) throw new Error('A path frame needs a non-empty path');
  const u = Math.max(0, Math.min(1, t));
  const ends = pathEndpoints(path);
  const closed = distance3(ends.start, ends.end) < 1e-6;
  const epsilon = 1e-5;
  const beforeT = closed ? (u - epsilon + 1) % 1 : Math.max(0, u - epsilon);
  const afterT = closed ? (u + epsilon) % 1 : Math.min(1, u + epsilon);
  const point = pathPointAt(path, u);
  let tangent = normalize3(sub3(pathPointAt(path, afterT), pathPointAt(path, beforeT)));
  if (length3(tangent) < 1e-9) {
    const element = path.elements[0];
    tangent = element.kind === 'line'
      ? normalize3(sub3(element.to, element.from))
      : arcTangentAt(element, element.startAngleRad);
  }
  let normal = normalize3(sub3(normalHint, scale3(tangent, dot3(normalHint, tangent))));
  if (length3(normal) < 1e-9) {
    normal = normalize3(cross3(tangent, { x: 0, y: 0, z: 1 }));
  }
  if (length3(normal) < 1e-9) normal = normalize3(cross3(tangent, { x: 0, y: 1, z: 0 }));
  if (length3(normal) < 1e-9) throw new Error('A path frame is degenerate');
  return { point, tangent, normal };
}

function pathEndpoints(path: Path3D): { start: Vec3; end: Vec3 } {
  const first = path.elements[0];
  const last = path.elements[path.elements.length - 1];
  return {
    start: first.kind === 'line' ? first.from : arcStart(first),
    end: last.kind === 'line' ? last.to : arcEnd(last)
  };
}

/** Sample a path into a polyline (used for rendering and collision checks). */
export function pathSample(path: Path3D, count: number): Vec3[] {
  const samples: Vec3[] = [];
  const n = Math.max(2, count);
  for (let i = 0; i <= n; i++) samples.push(pathPointAt(path, i / n));
  return samples;
}

/** Build a path from elements, computing its length. */
export function makePath(elements: PathElement3D[]): Path3D {
  return { elements, lengthMm: pathLength({ elements, lengthMm: 0 }) };
}

export function line(from: Vec3, to: Vec3): LineElement3D {
  return { kind: 'line', from, to };
}

/**
 * Circular arc in the plane spanned by `basisU` and `normal × basisU`.
 * The arc starts at `startAngleRad` and sweeps by `sweepAngleRad`.
 */
export function arc(
  center: Vec3,
  normal: Vec3,
  basisU: Vec3,
  radiusMm: number,
  startAngleRad: number,
  sweepAngleRad: number
): ArcElement3D {
  return { kind: 'arc', center, normal: normalize3(normal), basisU: normalize3(basisU), radiusMm, startAngleRad, sweepAngleRad };
}
