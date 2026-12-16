import type { Project } from '../domain/project';
import type { ObjectId } from '../domain/ids';
import type { CurveSegment } from '../geometry/curves';
import type { ImportedCurve } from './svgImport';
import { componentSpecFrom, isComponentObject } from '../domain/components';
import { groupMemberRefs, isGroupObject, type GroupPasteMember } from '../domain/groups';

export type ClipboardCurve = ImportedCurve;

/**
 * E24 — a copied group travels as one piece: its name, its wire paths and the
 * parts it uses.
 */
export interface ClipboardGroup {
  name: string;
  visible?: boolean;
  locked?: boolean;
  members: GroupPasteMember[];
  /** The sketch the wire paths of the group live in. */
  sketchId?: ObjectId;
}

/** Strip the document envelope of the selected curves, keeping everything a paste needs. */
export function collectClipboardCurves(project: Project, ids: ObjectId[]): ClipboardCurve[] {
  const out: ClipboardCurve[] = [];
  for (const object of Object.values(project.objects)) {
    if (object.type !== 'sketch' || object.weaveOwner) continue;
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
    if (object.type !== 'sketch' || object.weaveOwner) continue;
    const record = object.curves[curveId];
    if (record) return { sketchId: object.id, visible: record.visible !== false };
  }
  return null;
}

/**
 * E24 — collect a whole group for the clipboard.
 *
 * The wire paths keep their segments, the parts keep their dimensions, and the
 * order of the members is preserved, so a paste rebuilds the same section.
 */
export function collectClipboardGroup(project: Project, groupId: ObjectId): ClipboardGroup | null {
  const group = project.objects[groupId];
  if (!group || !isGroupObject(group)) return null;
  const members: GroupPasteMember[] = [];
  let sketchId: ObjectId | undefined;
  for (const member of groupMemberRefs(project, group)) {
    if (member.kind === 'curve') {
      const sketch = project.objects[member.sketchId];
      if (!sketch || sketch.type !== 'sketch') continue;
      const record = sketch.curves[member.curveId];
      if (!record) continue;
      sketchId = sketchId ?? sketch.id;
      members.push({
        kind: 'curve',
        curve: {
          kind: record.kind,
          closed: record.closed,
          segment: structuredClone(record.segment),
          wireDiameterMm: record.wireDiameterMm
        }
      });
      continue;
    }
    if (member.kind === 'object' && isComponentObject(member.object)) {
      members.push({ kind: 'component', component: componentSpecFrom(member.object) });
    }
  }
  return {
    name: group.name,
    visible: group.visible,
    locked: group.locked,
    members,
    sketchId
  };
}
