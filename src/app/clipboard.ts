import type { Project } from '../domain/project';
import type { ObjectId } from '../domain/ids';
import type { CurveSegment } from '../geometry/curves';
import type { ImportedCurve } from './svgImport';

export type ClipboardCurve = ImportedCurve;

/** Strip the document envelope of the selected curves, keeping everything a paste needs. */
export function collectClipboardCurves(project: Project, ids: ObjectId[]): ClipboardCurve[] {
  const out: ClipboardCurve[] = [];
  for (const object of Object.values(project.objects)) {
    if (object.type !== 'sketch') continue;
    for (const id of ids) {
      const record = object.curves[id];
      if (!record) continue;
      out.push({
        kind: record.kind,
        closed: record.closed,
        segment: structuredClone(record.segment),
        wireDiameterMm: record.wireDiameterMm
      });
    }
  }
  return out;
}

/** Find which sketch owns a curve. */
export function findCurveOwner(project: Project, curveId: ObjectId): { sketchId: ObjectId; visible: boolean } | null {
  for (const object of Object.values(project.objects)) {
    if (object.type !== 'sketch') continue;
    const record = object.curves[curveId];
    if (record) return { sketchId: object.id, visible: record.visible !== false };
  }
  return null;
}
