import type { CurveSegment } from '../geometry/curves';
import type { ObjectId } from './ids';
import type { Project } from './project';

/**
 * The curves of a project with the wire diameter that actually applies to them.
 * Shared by the makeability engine and its rule implementations.
 */

export interface ProjectCurve {
  sketchId: ObjectId;
  sketchName: string;
  curveId: ObjectId;
  segment: CurveSegment;
  closed: boolean;
  wireDiameterMm: number;
}

/** Every curve of every sketch, with its effective wire diameter. */
export function projectCurvesOf(project: Project, defaultWireDiameterMm: number): ProjectCurve[] {
  const curves: ProjectCurve[] = [];
  for (const objectId of project.objectIds) {
    const object = project.objects[objectId];
    if (!object || object.type !== 'sketch') continue;
    for (const curveId of object.curveIds) {
      const curve = object.curves[curveId];
      if (!curve) continue;
      curves.push({
        sketchId: object.id,
        sketchName: object.name,
        curveId: curve.id,
        segment: curve.segment,
        closed: curve.closed,
        wireDiameterMm: curve.wireDiameterMm ?? defaultWireDiameterMm
      });
    }
  }
  return curves;
}
