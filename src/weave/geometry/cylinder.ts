import type { Path3D, PathElement3D, Vec3 } from './path3d';
import { arcPoint, line, makePath } from './path3d';
import type { SolvedStrand, SolvedWeave } from './solve';

/**
 * Wrap a flat weave panel around a cylinder.
 *
 * The panel is developed in the XY plane: X runs along the length of the
 * panel, Y across the band and Z is the thickness of the weave. Wrapping it
 * around a cylinder of radius R turns X into the circumference and keeps Y as
 * the cylinder axis, so the base wires become true circular arcs and the
 * weaving wires become straight lines along the axis with a radial offset.
 *
 * The mapping is exact for the developed coordinates: a point at developed
 * distance X sits at angle X / R on the cylinder.
 */
export interface CylinderMapping {
  radiusMm: number;
}

export function mapPointToCylinder(point: Vec3, mapping: CylinderMapping): Vec3 {
  const angle = point.x / mapping.radiusMm;
  const radius = mapping.radiusMm + point.z;
  return {
    x: radius * Math.cos(angle),
    y: radius * Math.sin(angle),
    z: point.y
  };
}

/** Points of a path element, sampled along its length. */
function elementPoints(element: PathElement3D, radiusMm: number): Vec3[] {
  if (element.kind === 'line') {
    const length = Math.hypot(element.to.x - element.from.x, element.to.y - element.from.y, element.to.z - element.from.z);
    const steps = Math.max(1, Math.ceil(length / Math.max(0.25, radiusMm / 8)));
    const points: Vec3[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      points.push({
        x: element.from.x + (element.to.x - element.from.x) * t,
        y: element.from.y + (element.to.y - element.from.y) * t,
        z: element.from.z + (element.to.z - element.from.z) * t
      });
    }
    return points;
  }
  const steps = Math.max(4, Math.ceil((Math.abs(element.sweepAngleRad) * element.radiusMm) / Math.max(0.25, radiusMm / 8)));
  const points: Vec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    points.push(arcPoint(element, element.startAngleRad + element.sweepAngleRad * t));
  }
  return points;
}

/** Wrap a solved weave around a cylinder. */
export function mapWeaveToCylinder(weave: SolvedWeave, radiusMm: number): SolvedWeave {
  const mapping = { radiusMm };
  const strands: SolvedStrand[] = weave.strands.map((strand) => {
    const elements: PathElement3D[] = [];
    let previous: Vec3 | null = null;
    for (const element of strand.path.elements) {
      for (const point of elementPoints(element, radiusMm)) {
        const mapped = mapPointToCylinder(point, mapping);
        if (previous) elements.push(line(previous, mapped));
        previous = mapped;
      }
    }
    const path: Path3D = makePath(elements);
    return { ...strand, path, lengthMm: path.lengthMm };
  });
  const crossings = weave.crossings.map((crossing) => {
    const mapped = mapPointToCylinder({ x: crossing.xMm, y: crossing.yMm, z: crossing.zMm }, mapping);
    return {
      ...crossing,
      xMm: mapped.x,
      yMm: mapped.y,
      zMm: mapped.z
    };
  });
  return { ...weave, strands, crossings };
}
