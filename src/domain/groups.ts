import type { ObjectId } from './ids';
import type { DomainObject, GroupObject, SketchObject } from './objects';
import type { Project } from './project';
import { isComponentObject, type ComponentSpec } from './components';
import type { CurveSegment } from '../geometry/curves';

/**
 * E24 — groups and named wire sections.
 *
 * A group is organisational: it names a set of objects (or of wire paths) so
 * the maker can select, move and cut them as one unit. The helpers here are
 * pure and work on the project, so the canvas, the store, the command layer
 * and the cut list all read the same membership.
 */

/** A wire path that is pasted into a group. */
export interface GroupPasteCurve {
  kind: 'line' | 'arc' | 'cubic';
  closed: boolean;
  segment: CurveSegment;
  wireDiameterMm?: number;
}

/**
 * One member of a pasted group: either a wire path or a component. The order
 * of the members is kept, so a round trip preserves the group exactly.
 */
export interface GroupPasteMember {
  kind: 'curve' | 'component';
  curve?: GroupPasteCurve;
  component?: ComponentSpec;
}

/** Is this document object a group? */
export function isGroupObject(value: unknown): value is GroupObject {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as { type?: unknown }).type === 'group' &&
    Array.isArray((value as { memberIds?: unknown }).memberIds)
  );
}

/** Every group of the project, in document order. */
export function groupObjects(project: Project): GroupObject[] {
  return project.objectIds
    .map((id) => project.objects[id])
    .filter((object): object is GroupObject => isGroupObject(object));
}

/** A resolved member of a group. */
export type GroupMemberRef =
  | { kind: 'curve'; id: ObjectId; sketchId: ObjectId; curveId: ObjectId }
  | { kind: 'object'; id: ObjectId; object: DomainObject }
  | { kind: 'group'; id: ObjectId; group: GroupObject };

/** Find the sketch that owns a curve. */
export function sketchOfCurve(project: Project, curveId: ObjectId): SketchObject | undefined {
  for (const objectId of project.objectIds) {
    const object = project.objects[objectId];
    if (!object || object.type !== 'sketch') continue;
    if (object.curves[curveId]) return object;
  }
  return undefined;
}

/**
 * Resolve the members of a group. Unknown ids are skipped — a member that was
 * deleted simply leaves the group.
 */
export function groupMemberRefs(project: Project, group: GroupObject): GroupMemberRef[] {
  const refs: GroupMemberRef[] = [];
  for (const memberId of group.memberIds) {
    const object = project.objects[memberId];
    if (object) {
      if (isGroupObject(object)) refs.push({ kind: 'group', id: memberId, group: object });
      else refs.push({ kind: 'object', id: memberId, object });
      continue;
    }
    const sketch = sketchOfCurve(project, memberId);
    if (sketch) refs.push({ kind: 'curve', id: memberId, sketchId: sketch.id, curveId: memberId });
  }
  return refs;
}

/** The ids of the curves in a group (the wire paths of a named section). */
export function groupCurveIds(project: Project, group: GroupObject): ObjectId[] {
  return groupMemberRefs(project, group)
    .filter((ref): ref is Extract<GroupMemberRef, { kind: 'curve' }> => ref.kind === 'curve')
    .map((ref) => ref.id);
}

/** The components in a group. */
export function groupComponentIds(project: Project, group: GroupObject): ObjectId[] {
  return groupMemberRefs(project, group)
    .filter(
      (ref): ref is Extract<GroupMemberRef, { kind: 'object' }> =>
        ref.kind === 'object' && isComponentObject(ref.object)
    )
    .map((ref) => ref.id);
}

/** The groups that hold an id — as a member or as a child group. */
function parentGroupsOf(project: Project, id: ObjectId, exclude: Set<ObjectId>): GroupObject[] {
  return groupObjects(project).filter(
    (group) => !exclude.has(group.id) && (group.memberIds.includes(id) || group.childGroupIds.includes(id))
  );
}

/**
 * The outermost group an entity belongs to.
 *
 * Clicking a curve inside "earring hook / stone frame" selects the top-level
 * group, the way a layered editor behaves.
 */
export function topLevelGroupOf(project: Project, entityId: ObjectId): GroupObject | undefined {
  const visited = new Set<ObjectId>([entityId]);
  let currentId: ObjectId | undefined = entityId;
  let top: GroupObject | undefined;
  while (currentId) {
    const parents = parentGroupsOf(project, currentId, visited);
    if (parents.length === 0) break;
    const parent = parents[0];
    visited.add(parent.id);
    top = parent;
    currentId = parent.id;
  }
  return top;
}

/**
 * All groups an entity belongs to, from the innermost to the outermost.
 * A cyclic membership cannot make this loop forever — every group is visited
 * once.
 */
export function groupsOfEntity(project: Project, entityId: ObjectId): GroupObject[] {
  const chain: GroupObject[] = [];
  const visited = new Set<ObjectId>([entityId]);
  let currentId: ObjectId | undefined = entityId;
  while (currentId) {
    const parents = parentGroupsOf(project, currentId, visited);
    if (parents.length === 0) break;
    const parent = parents[0];
    visited.add(parent.id);
    chain.push(parent);
    currentId = parent.id;
  }
  return chain.reverse();
}

/** Is the entity locked — directly, or through one of its groups? */
export function isEntityLocked(project: Project, entityId: ObjectId): boolean {
  const object = project.objects[entityId];
  if (object && isGroupObject(object) && object.locked) return true;
  return groupsOfEntity(project, entityId).some((group) => group.locked === true);
}

/** Is the entity hidden — directly, or through one of its groups? */
export function isEntityHidden(project: Project, entityId: ObjectId): boolean {
  const object = project.objects[entityId];
  if (object && isGroupObject(object) && object.visible === false) return true;
  return groupsOfEntity(project, entityId).some((group) => group.visible === false);
}

/**
 * The groups of the project without the ones that reference an entity.
 * A member that is deleted leaves its group.
 */
export function groupsWithoutMember(
  project: Project,
  entityId: ObjectId
): Record<ObjectId, GroupObject> {
  const groups: Record<ObjectId, GroupObject> = {};
  for (const group of groupObjects(project)) {
    groups[group.id] = {
      ...group,
      memberIds: group.memberIds.filter((id) => id !== entityId),
      childGroupIds: group.childGroupIds.filter((id) => id !== entityId)
    };
  }
  return groups;
}

/** The groups of the project as a record, ready to be stored. */
export function groupStore(project: Project): Record<ObjectId, GroupObject> {
  const groups: Record<ObjectId, GroupObject> = {};
  for (const group of groupObjects(project)) groups[group.id] = group;
  return groups;
}

/**
 * E24 — what has to leave the document when a whole section is removed.
 *
 * `group.delete` only removes the grouping (the members stay), so a gesture
 * that removes the *section* — cut, delete — asks for this list first.
 */
export function groupMemberRemovals(
  project: Project,
  group: GroupObject
): { curveRemovals: { sketchId: ObjectId; curveId: ObjectId }[]; componentIds: ObjectId[] } {
  const curveRemovals: { sketchId: ObjectId; curveId: ObjectId }[] = [];
  const componentIds: ObjectId[] = [];
  for (const member of groupMemberRefs(project, group)) {
    if (member.kind === 'curve') curveRemovals.push({ sketchId: member.sketchId, curveId: member.id });
    else if (member.kind === 'object' && isComponentObject(member.object)) componentIds.push(member.id);
  }
  return { curveRemovals, componentIds };
}

/**
 * The groups that hold wire paths — the named wire sections of the piece.
 * A section without a curve is not a section yet.
 */
export function namedWireSections(project: Project): GroupObject[] {
  return groupObjects(project).filter((group) => groupCurveIds(project, group).length > 0);
}

/** Validate a group before it enters the document. */
export function validateGroup(group: GroupObject, project: Project): void {
  if (!group.name.trim()) throw new Error('A group needs a name');
  if (!Array.isArray(group.memberIds) || !Array.isArray(group.childGroupIds)) {
    throw new Error('A group needs a member list and a child-group list');
  }
  const seen = new Set<ObjectId>();
  for (const memberId of group.memberIds) {
    if (seen.has(memberId)) throw new Error(`A group cannot hold the same member twice: ${memberId}`);
    seen.add(memberId);
    if (group.id === memberId) throw new Error('A group cannot contain itself');
  }
  for (const childId of group.childGroupIds) {
    const child = project.objects[childId];
    if (!child || !isGroupObject(child)) throw new Error(`Unknown child group: ${childId}`);
    if (childId === group.id) throw new Error('A group cannot contain itself');
  }
}
