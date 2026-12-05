/**
 * The placement of a woven panel in the parent scene — its "smart object"
 * transform.
 *
 * A weave is solved in its own space: the panel lives in the XY plane around
 * its own origin. The placement says where that space sits in the project and
 * how it is turned:
 *
 *     world = R · (local − pivot) + position
 *
 * The pivot is the centre of the panel, so the panel turns around its middle
 * and the gizmo sits where the maker expects it.
 *
 * The transform is rigid on purpose. Scaling a woven panel would change the
 * length of every wire in it — a manufacturing fact, not a layout fact — so a
 * scale has to go through the recipe (`widthMm`, `heightMm`, …) where the cut
 * list follows.
 */

import type { Path3D, Vec3 } from './path3d';
import { add3, sub3 } from './path3d';

export interface WeavePlacement {
  /** Where the centre of the weave sits in the parent scene, in mm. */
  positionMm: Vec3;
  /** Rotation of the weave around its own centre, in degrees (X, Y, Z). */
  rotationDeg: Vec3;
}

export const IDENTITY_PLACEMENT: WeavePlacement = {
  positionMm: { x: 0, y: 0, z: 0 },
  rotationDeg: { x: 0, y: 0, z: 0 }
};

/** True when the placement does not move or turn the weave at all. */
export function isIdentityPlacement(placement: WeavePlacement | undefined): boolean {
  if (!placement) return true;
  return (
    near(placement.positionMm.x, 0) &&
    near(placement.positionMm.y, 0) &&
    near(placement.positionMm.z, 0) &&
    near(placement.rotationDeg.x, 0) &&
    near(placement.rotationDeg.y, 0) &&
    near(placement.rotationDeg.z, 0)
  );
}

/**
 * The placement that keeps the panel where it was solved.
 *
 * The panel is solved in its own space; its centre is the pivot. A placement
 * without a field means "leave it alone"; a placement with a field says where
 * the centre of the panel stands in the parent scene.
 */
export function placementAtPivot(pivot: Vec3): WeavePlacement {
  return { positionMm: { ...pivot }, rotationDeg: { x: 0, y: 0, z: 0 } };
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

/** A 3×3 rotation matrix, row major. */
export type Mat3 = [
  [number, number, number],
  [number, number, number],
  [number, number, number]
];

/**
 * The rotation matrix of an Euler triple, in the same order three.js uses for
 * `Euler(x, y, z, 'XYZ')`: R = Rx · Ry · Rz. Keeping the two identical means
 * the gizmo in the viewport and the numbers in the inspector agree.
 */
export function rotationMatrix(rotationDeg: Vec3): Mat3 {
  const rx = (rotationDeg.x * Math.PI) / 180;
  const ry = (rotationDeg.y * Math.PI) / 180;
  const rz = (rotationDeg.z * Math.PI) / 180;
  const a = Math.cos(rx);
  const b = Math.sin(rx);
  const c = Math.cos(ry);
  const d = Math.sin(ry);
  const e = Math.cos(rz);
  const f = Math.sin(rz);
  return [
    [c * e, -c * f, d],
    [a * f + b * d * e, a * e - b * d * f, -b * c],
    [b * f - a * d * e, b * e + a * d * f, a * c]
  ];
}

/** Turns a vector with a rotation matrix. */
export function rotateVector(matrix: Mat3, vector: Vec3): Vec3 {
  return {
    x: matrix[0][0] * vector.x + matrix[0][1] * vector.y + matrix[0][2] * vector.z,
    y: matrix[1][0] * vector.x + matrix[1][1] * vector.y + matrix[1][2] * vector.z,
    z: matrix[2][0] * vector.x + matrix[2][1] * vector.y + matrix[2][2] * vector.z
  };
}

/** The centre of the bounding box of a set of points — the pivot of the weave. */
export function placementPivot(points: Vec3[]): Vec3 {
  if (points.length === 0) return { x: 0, y: 0, z: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    minZ = Math.min(minZ, point.z);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
    maxZ = Math.max(maxZ, point.z);
  }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 };
}

/** Moves a local point into the parent scene. */
export function applyPlacementToPoint(point: Vec3, placement: WeavePlacement, pivot: Vec3): Vec3 {
  const matrix = rotationMatrix(placement.rotationDeg);
  const turned = rotateVector(matrix, sub3(point, pivot));
  return add3(turned, placement.positionMm);
}

/** Moves a set of local points into the parent scene. */
export function applyPlacementToPoints(points: Vec3[], placement: WeavePlacement | undefined, pivot: Vec3): Vec3[] {
  if (!placement) return points.map((point) => ({ ...point }));
  return points.map((point) => applyPlacementToPoint(point, placement, pivot));
}

/**
 * Moves a whole path into the parent scene.
 *
 * A rigid turn keeps an arc an arc: its centre moves, its plane turns with it
 * and its radius stays the same.
 */
export function applyPlacementToPath(path: Path3D, placement: WeavePlacement | undefined, pivot: Vec3): Path3D {
  if (!placement) return path;
  const matrix = rotationMatrix(placement.rotationDeg);
  const elements = path.elements.map((element) => {
    if (element.kind === 'line') {
      return {
        ...element,
        from: applyPlacementToPoint(element.from, placement, pivot),
        to: applyPlacementToPoint(element.to, placement, pivot)
      };
    }
    return {
      ...element,
      center: applyPlacementToPoint(element.center, placement, pivot),
      normal: rotateVector(matrix, element.normal),
      basisU: rotateVector(matrix, element.basisU)
    };
  });
  return { elements, lengthMm: path.lengthMm };
}

/** Moves a world point back into the local space of the weave. */
export function invertPlacementToPoint(point: Vec3, placement: WeavePlacement, pivot: Vec3): Vec3 {
  const matrix = rotationMatrix(placement.rotationDeg);
  // The inverse of a rotation is its transpose.
  const inverse: Mat3 = [
    [matrix[0][0], matrix[1][0], matrix[2][0]],
    [matrix[0][1], matrix[1][1], matrix[2][1]],
    [matrix[0][2], matrix[1][2], matrix[2][2]]
  ];
  const relative = sub3(point, placement.positionMm);
  const local = rotateVector(inverse, relative);
  return add3(local, pivot);
}
