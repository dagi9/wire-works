import { offsetPolygonSegments, offsetSegment } from '../geometry/offsets';
import { arcLengthMm, type Curve, type CurveSegment } from '../geometry/curves';
import { segmentEndpoints } from '../geometry/curveEdit';
import { closestPointOnPolygonMm, pointInPolygon } from '../geometry/polygon';
import { mirrorHorizontal, mirrorVertical, transformSegment, translateSegment } from '../geometry/affine';
import { evaluateParameters } from '../math/expressions';
import { componentCentreMm, componentShapePoints, isComponentObject, validateComponent } from './components';
import type { ObjectId } from './ids';
import type { Project } from './project';
import type { SketchCurveRecord, SketchObject } from './objects';
import type { Vec2 } from '../math/vector';

/**
 * E23 — design intent: relations and live parameters.
 *
 * A *relation* says that one entity is derived from another one:
 *
 *   - `wrapAround`     a wire path follows a stone, bead, resin or finding;
 *   - `tangentTo`      a wire path touches a component without crossing it;
 *   - `concentricWith` two parts share one centre;
 *   - `symmetricTo`    a part is the mirror image of another one;
 *   - `offsetFrom`     a wire path keeps a fixed distance from another path;
 *   - `lengthEquals`   two wire paths have the same cut length.
 *
 * The maker never edits derived geometry by hand: the *driver* holds the truth
 * (D1 — relations, not a constraint solver) and the recompute pass derives the
 * dependents. Every relation is serialisable, every recompute is pure and
 * deterministic, and a cyclic set of relations is rejected with a clear error.
 *
 * Parameters can be bound to a field of a component or of a relation
 * (`parameterRefs`), so changing one parameter moves the whole family.
 */

/** The relation types of the E23 phase. */
export type RelationType = 'wrapAround' | 'tangentTo' | 'concentricWith' | 'symmetricTo' | 'offsetFrom' | 'lengthEquals';

export const RELATION_TYPES: readonly RelationType[] = [
  'wrapAround',
  'tangentTo',
  'concentricWith',
  'symmetricTo',
  'offsetFrom',
  'lengthEquals'
];

/** What a relation can point at. */
export type RelationEntityKind = 'component' | 'curve';

export interface RelationEntityRef {
  kind: RelationEntityKind;
  id: ObjectId;
  /** The sketch that owns the curve (curve references only). */
  sketchId?: ObjectId;
}

interface RelationCommon {
  /** The entity that holds the truth. */
  driver: RelationEntityRef;
  /** The entity that is derived. */
  target: RelationEntityRef;
  /** Field bindings: field name -> project parameter name. */
  parameterRefs?: Record<string, string>;
  /** A disabled relation stays in the document but is not recomputed. */
  enabled?: boolean;
}

export interface WrapAroundRelation extends RelationCommon {
  id: ObjectId;
  type: 'wrapAround';
  /** Gap between the part and the wire centreline (mm). */
  clearanceMm: number;
  /** Wire diameter of the wrap (mm). */
  wireDiameterMm: number;
  /** Bend radius of the corners; defaults to the offset distance. */
  cornerRadiusMm?: number;
  /** The curves this relation owns; the first one is the target curve. */
  generatedCurveIds?: ObjectId[];
}

export interface TangentToRelation extends RelationCommon {
  id: ObjectId;
  type: 'tangentTo';
  /** Gap kept between the wire and the part (mm). */
  clearanceMm: number;
}

export interface ConcentricWithRelation extends RelationCommon {
  id: ObjectId;
  type: 'concentricWith';
}

export interface SymmetricToRelation extends RelationCommon {
  id: ObjectId;
  type: 'symmetricTo';
  /** `x` mirrors across the vertical line `origin.x`, `y` across `origin.y`. */
  axis: 'x' | 'y';
  /** Mirror origin (mm); defaults to the document origin. */
  origin?: Vec2;
}

export interface OffsetFromRelation extends RelationCommon {
  id: ObjectId;
  type: 'offsetFrom';
  /** Distance kept between the two paths (mm). */
  distanceMm: number;
}

export interface LengthEqualsRelation extends RelationCommon {
  id: ObjectId;
  type: 'lengthEquals';
}

export type Relation =
  | WrapAroundRelation
  | TangentToRelation
  | ConcentricWithRelation
  | SymmetricToRelation
  | OffsetFromRelation
  | LengthEqualsRelation;

/** The relations of a project, keyed by relation id. */
export type RelationStore = Record<ObjectId, Relation>;

/** A relation without its id — the payload of the `relation.add` command. */
export type RelationSpec =
  | Omit<WrapAroundRelation, 'id' | 'generatedCurveIds'>
  | Omit<TangentToRelation, 'id'>
  | Omit<ConcentricWithRelation, 'id'>
  | Omit<SymmetricToRelation, 'id'>
  | Omit<OffsetFromRelation, 'id'>
  | Omit<LengthEqualsRelation, 'id'>;

/** Default gap between a part and the wire that wraps it (mm). */
export const DEFAULT_WRAP_CLEARANCE_MM = 0.2;

/** Default gap between a wire and the part it touches (mm). */
export const DEFAULT_TANGENT_CLEARANCE_MM = 0;

/** Numeric fields of a relation that a project parameter can drive. */
export function relationNumericFields(relation: Relation): string[] {
  switch (relation.type) {
    case 'wrapAround':
      return ['clearanceMm', 'wireDiameterMm', 'cornerRadiusMm'];
    case 'tangentTo':
      return ['clearanceMm'];
    case 'offsetFrom':
      return ['distanceMm'];
    default:
      return [];
  }
}

/** Human-readable name of a relation type. */
export function relationTypeLabel(type: RelationType): string {
  switch (type) {
    case 'wrapAround':
      return 'Wrapped around';
    case 'tangentTo':
      return 'Tangent to';
    case 'concentricWith':
      return 'Concentric with';
    case 'symmetricTo':
      return 'Symmetric to';
    case 'offsetFrom':
      return 'Offset from';
    case 'lengthEquals':
      return 'Same length as';
  }
}

/** Stable key of an entity inside the relation graph. */
export function relationEntityKey(ref: RelationEntityRef): string {
  return ref.kind === 'component' ? `component:${ref.id}` : `curve:${ref.sketchId ?? '?'}:${ref.id}`;
}

/** Build a relation record from its spec. */
export function relationFromSpec(id: ObjectId, spec: RelationSpec): Relation {
  return { ...spec, id } as Relation;
}

/**
 * Fill in the missing parts of the driver and target references (the sketch of
 * a curve, the real kind of an object) from the project. The command line only
 * carries ids; the document always carries complete references.
 */
export function normalizeRelation(project: Project, relation: Relation): Relation {
  const driver = resolveEntityRef(project, relation.driver.id);
  const target = resolveEntityRef(project, relation.target.id);
  return {
    ...relation,
    driver: driver ?? relation.driver,
    target: target ?? relation.target
  } as Relation;
}

/** Validate a relation and its references; throws with an explicit message. */
export function validateRelation(relation: Relation, project: Project): void {
  if (!RELATION_TYPES.includes(relation.type)) {
    throw new Error(`Unsupported relation type: ${String(relation.type)}`);
  }
  if (!relation.driver || !relation.target) throw new Error('A relation needs a driver and a target');
  const driverKind = relation.driver.kind;
  const targetKind = relation.target.kind;
  switch (relation.type) {
    case 'wrapAround':
    case 'tangentTo':
      if (driverKind !== 'component') throw new Error(`${relation.type} needs a component as its driver`);
      if (targetKind !== 'curve') throw new Error(`${relation.type} needs a curve as its target`);
      break;
    case 'offsetFrom':
    case 'lengthEquals':
      if (driverKind !== 'curve' || targetKind !== 'curve') {
        throw new Error(`${relation.type} needs a curve as its driver and a curve as its target`);
      }
      break;
    default:
      break;
  }
  if (relationEntityKey(relation.driver) === relationEntityKey(relation.target)) {
    throw new Error('A relation cannot drive itself');
  }
  switch (relation.type) {
    case 'wrapAround':
      requirePositive(relation.clearanceMm, 'Wrap clearance');
      requirePositive(relation.wireDiameterMm, 'Wrap wire diameter');
      if (relation.cornerRadiusMm !== undefined) requirePositive(relation.cornerRadiusMm, 'Wrap corner radius');
      break;
    case 'tangentTo':
      requireNonNegative(relation.clearanceMm, 'Tangent clearance');
      break;
    case 'offsetFrom':
      if (!Number.isFinite(relation.distanceMm) || relation.distanceMm === 0) {
        throw new Error('Offset distance must be a non-zero finite number');
      }
      break;
    default:
      break;
  }
  for (const field of Object.keys(relation.parameterRefs ?? {})) {
    if (!relationNumericFields(relation).includes(field)) {
      throw new Error(`Unknown bindable field on a ${relation.type} relation: ${field}`);
    }
  }
  if (!resolveEntity(project, relation.driver)) {
    throw new Error(`Unknown relation driver: ${relation.driver.id}`);
  }
  if (!resolveEntity(project, relation.target)) {
    throw new Error(`Unknown relation target: ${relation.target.id}`);
  }
}

function requirePositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} must be a positive finite number`);
}

function requireNonNegative(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} must be a finite non-negative number`);
}

/** A resolved entity of the project. */
export type ResolvedEntity =
  | { kind: 'component'; component: import('./components').ComponentObject }
  | { kind: 'curve'; sketch: SketchObject; curve: SketchCurveRecord };

/** Resolve a relation reference to the object it points at. */
export function resolveEntity(project: Project, ref: RelationEntityRef): ResolvedEntity | undefined {
  if (ref.kind === 'component') {
    const object = project.objects[ref.id];
    if (!object || !isComponentObject(object)) return undefined;
    return { kind: 'component', component: object };
  }
  const found = findCurve(project, ref);
  if (!found) return undefined;
  return { kind: 'curve', sketch: found.sketch, curve: found.curve };
}

/** Find the curve a reference points at. */
export function findCurve(
  project: Project,
  ref: RelationEntityRef
): { sketch: SketchObject; curve: SketchCurveRecord } | undefined {
  const sketches = project.objectIds
    .map((id) => project.objects[id])
    .filter((object): object is SketchObject => !!object && object.type === 'sketch');
  for (const sketch of sketches) {
    if (ref.sketchId && sketch.id !== ref.sketchId) continue;
    const curve = sketch.curves[ref.id];
    if (curve) return { sketch, curve };
  }
  return undefined;
}

/**
 * Resolve a bare object id to a relation reference: a component id, or the id
 * of a curve (the owning sketch is found automatically).
 */
export function resolveEntityRef(project: Project, id: ObjectId): RelationEntityRef | undefined {
  const object = project.objects[id];
  if (object && isComponentObject(object)) return { kind: 'component', id };
  for (const sketchId of project.objectIds) {
    const sketch = project.objects[sketchId];
    if (!sketch || sketch.type !== 'sketch') continue;
    if (sketch.curves[id]) return { kind: 'curve', id, sketchId: sketch.id };
  }
  return undefined;
}

/**
 * Find a cycle in the relation graph (driver -> target).
 * Returns the keys of the cycle, or null when the graph is acyclic.
 */
export function relationCycle(relations: Relation[]): string[] | null {
  const edges = new Map<string, string[]>();
  for (const relation of relations) {
    const from = relationEntityKey(relation.driver);
    const to = relationEntityKey(relation.target);
    edges.set(from, [...(edges.get(from) ?? []), to]);
  }
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];
  let cycle: string[] | null = null;
  const visit = (node: string): boolean => {
    const current = state.get(node);
    if (current === 'done') return false;
    if (current === 'visiting') {
      const index = stack.indexOf(node);
      cycle = [...stack.slice(index), node];
      return true;
    }
    state.set(node, 'visiting');
    stack.push(node);
    for (const next of edges.get(node) ?? []) {
      if (visit(next)) return true;
    }
    stack.pop();
    state.set(node, 'done');
    return false;
  };
  for (const node of edges.keys()) {
    if (visit(node)) return cycle;
  }
  return cycle;
}

/** The cycle that adding (or replacing) a relation would create, if any. */
export function wouldCreateCycle(relations: Relation[], candidate: Relation): string[] | null {
  return relationCycle([...relations.filter((relation) => relation.id !== candidate.id), candidate]);
}

/**
 * Order the relations so that a relation whose driver is derived by another
 * relation runs *after* it. Ties are broken by relation id, so the order is
 * deterministic.
 */
export function orderRelations(relations: Relation[]): Relation[] {
  const byId = new Map(relations.map((relation) => [relation.id, relation]));
  const dependencies = new Map<ObjectId, Set<ObjectId>>();
  for (const relation of relations) dependencies.set(relation.id, new Set());
  for (const relation of relations) {
    for (const other of relations) {
      if (other.id === relation.id) continue;
      if (relationEntityKey(other.target) === relationEntityKey(relation.driver)) {
        dependencies.get(relation.id)!.add(other.id);
      }
    }
  }
  const ordered: Relation[] = [];
  const done = new Set<ObjectId>();
  const remaining = [...relations].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let progressed = true;
  while (remaining.length > 0 && progressed) {
    progressed = false;
    for (let i = 0; i < remaining.length; i++) {
      const relation = remaining[i];
      const pending = [...dependencies.get(relation.id)!].filter((id) => !done.has(id));
      if (pending.length > 0) continue;
      ordered.push(relation);
      done.add(relation.id);
      remaining.splice(i, 1);
      i--;
      progressed = true;
    }
  }
  // A cycle (which the command layer rejects) would leave relations behind;
  // append them in id order so the recompute stays deterministic.
  for (const relation of remaining) ordered.push(byId.get(relation.id)!);
  return ordered;
}

/** The outcome of applying one relation. */
export interface RelationOutcome {
  /** Segments for a curve target: the first replaces the target curve, the rest become siblings. */
  segments?: CurveSegment[];
  /** New centre position for a component target. */
  position?: Vec2;
  /** Why the relation could not be applied (the project is left untouched). */
  error?: string;
}

function curveLengthMm(segment: CurveSegment): number {
  return arcLengthMm({ id: 'rel', kind: segment.type, closed: false, segment });
}

function segmentCentre(segment: CurveSegment): Vec2 {
  const [start, end] = segmentEndpoints(segment);
  return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
}

function scaleSegmentAboutCentre(segment: CurveSegment, factor: number): CurveSegment {
  if (!Number.isFinite(factor) || factor <= 0) throw new Error('Length scale factor must be positive');
  if (segment.type === 'line') {
    const centre = segmentCentre(segment);
    return {
      type: 'line',
      start: { x: centre.x + (segment.start.x - centre.x) * factor, y: centre.y + (segment.start.y - centre.y) * factor },
      end: { x: centre.x + (segment.end.x - centre.x) * factor, y: centre.y + (segment.end.y - centre.y) * factor }
    };
  }
  if (segment.type === 'arc') {
    return { ...segment, radiusMm: segment.radiusMm * factor };
  }
  const centre = segmentCentre(segment);
  const scale = (p: Vec2): Vec2 => ({
    x: centre.x + (p.x - centre.x) * factor,
    y: centre.y + (p.y - centre.y) * factor
  });
  return { type: 'cubic', p0: scale(segment.p0), p1: scale(segment.p1), p2: scale(segment.p2), p3: scale(segment.p3) };
}

function entityCentre(project: Project, ref: RelationEntityRef): Vec2 | undefined {
  const resolved = resolveEntity(project, ref);
  if (!resolved) return undefined;
  if (resolved.kind === 'component') return componentCentreMm(resolved.component);
  return segmentCentre(resolved.curve.segment);
}

/**
 * Derive the new state of the target of one relation.
 * Pure: it never touches the project.
 */
export function deriveRelation(project: Project, relation: Relation): RelationOutcome {
  const driver = resolveEntity(project, relation.driver);
  const target = resolveEntity(project, relation.target);
  if (!driver) return { error: `Unknown relation driver: ${relation.driver.id}` };
  if (!target) return { error: `Unknown relation target: ${relation.target.id}` };

  switch (relation.type) {
    case 'wrapAround': {
      if (driver.kind !== 'component') return { error: 'wrapAround needs a component as its driver' };
      if (target.kind !== 'curve') return { error: 'wrapAround needs a curve as its target' };
      const distanceMm = relation.wireDiameterMm / 2 + relation.clearanceMm;
      try {
        if (driver.component.type === 'bead' && !driver.component.outline) {
          const radiusMm = driver.component.outerDiameterMm / 2 + distanceMm;
          return {
            segments: [
              {
                type: 'arc',
                center: { ...driver.component.position },
                radiusMm,
                startAngleRad: 0,
                sweepAngleRad: 2 * Math.PI
              }
            ]
          };
        }
        const outline = componentShapePoints(driver.component).points;
        return { segments: offsetPolygonSegments(outline, distanceMm, relation.cornerRadiusMm) };
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
      }
    }
    case 'tangentTo': {
      if (driver.kind !== 'component') return { error: 'tangentTo needs a component as its driver' };
      if (target.kind !== 'curve') return { error: 'tangentTo needs a curve as its target' };
      const outline = componentShapePoints(driver.component).points;
      const centre = componentCentreMm(driver.component);
      const segment = target.curve.segment;
      const curve: Curve = { id: 'rel', kind: segment.type, closed: false, segment };
      const points = samplePointsOf(curve, 25);

      // The wire is translated (its shape and direction are kept) until it
      // rests on the supporting line of the part.
      const crosses = points.some((point) => pointInPolygon(outline, point));
      let normal: Vec2;
      if (crosses) {
        // The wire goes through the part: it has to move out of the way.
        if (segment.type === 'line') {
          const dx = segment.end.x - segment.start.x;
          const dy = segment.end.y - segment.start.y;
          const length = Math.hypot(dx, dy);
          if (length < 1e-9) return { error: 'Cannot make a zero-length line tangent' };
          const perpendicular = { x: -dy / length, y: dx / length };
          const middle = segmentCentre(segment);
          const sign = (middle.x - centre.x) * perpendicular.x + (middle.y - centre.y) * perpendicular.y >= 0 ? 1 : -1;
          normal = { x: perpendicular.x * sign, y: perpendicular.y * sign };
        } else {
          const dx = segmentCentre(segment).x - centre.x;
          const dy = segmentCentre(segment).y - centre.y;
          const length = Math.hypot(dx, dy);
          if (length < 1e-9) return { error: 'The wire has no direction away from the part' };
          normal = { x: dx / length, y: dy / length };
        }
      } else {
        // The wire is outside: move it in until it touches the part.
        let bestDistance = Infinity;
        let bestPoint: Vec2 | undefined;
        let bestClosest: Vec2 | undefined;
        for (const point of points) {
          const closest = closestPointOnPolygonMm(outline, point);
          if (closest.distanceMm < bestDistance) {
            bestDistance = closest.distanceMm;
            bestPoint = point;
            bestClosest = closest.point;
          }
        }
        if (!bestPoint || !bestClosest) return { error: 'The wire has no point to measure' };
        const dx = bestPoint.x - bestClosest.x;
        const dy = bestPoint.y - bestClosest.y;
        const length = Math.hypot(dx, dy);
        if (length < 1e-9) return { error: 'The wire already lies on the part' };
        normal = { x: dx / length, y: dy / length };
      }

      // Support line of the part in the direction of the normal.
      let support = -Infinity;
      for (const point of outline) {
        support = Math.max(support, (point.x - centre.x) * normal.x + (point.y - centre.y) * normal.y);
      }
      let lowest = Infinity;
      for (const point of points) {
        lowest = Math.min(lowest, (point.x - centre.x) * normal.x + (point.y - centre.y) * normal.y);
      }
      const shift = support + relation.clearanceMm - lowest;
      return { segments: [translateSegment(segment, normal.x * shift, normal.y * shift)] };
    }
    case 'concentricWith': {
      const centre = entityCentre(project, relation.driver);
      if (!centre) return { error: 'The driver has no centre' };
      if (target.kind === 'component') return { position: centre };
      const current = segmentCentre(target.curve.segment);
      return { segments: [translateSegment(target.curve.segment, centre.x - current.x, centre.y - current.y)] };
    }
    case 'symmetricTo': {
      const origin = relation.origin ?? { x: 0, y: 0 };
      const mirror = relation.axis === 'x' ? mirrorVertical(origin.x) : mirrorHorizontal(origin.y);
      if (target.kind === 'curve' && driver.kind === 'curve') {
        return { segments: [transformSegment(driver.curve.segment, mirror)] };
      }
      const centre = entityCentre(project, relation.driver);
      if (!centre) return { error: 'The driver has no centre' };
      const mirrored = { x: 2 * origin.x - centre.x, y: 2 * origin.y - centre.y };
      if (relation.axis === 'x') mirrored.y = centre.y;
      else mirrored.x = centre.x;
      if (target.kind === 'component') return { position: mirrored };
      const current = segmentCentre(target.curve.segment);
      return { segments: [translateSegment(target.curve.segment, mirrored.x - current.x, mirrored.y - current.y)] };
    }
    case 'offsetFrom': {
      if (driver.kind !== 'curve' || target.kind !== 'curve') {
        return { error: 'offsetFrom needs a curve as its driver and a curve as its target' };
      }
      try {
        return { segments: [offsetSegment(driver.curve.segment, relation.distanceMm)] };
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
      }
    }
    case 'lengthEquals': {
      if (driver.kind !== 'curve' || target.kind !== 'curve') {
        return { error: 'lengthEquals needs a curve as its driver and a curve as its target' };
      }
      const driverLength = curveLengthMm(driver.curve.segment);
      const targetLength = curveLengthMm(target.curve.segment);
      if (targetLength < 1e-9) return { error: 'The target path has no length to scale' };
      return { segments: [scaleSegmentAboutCentre(target.curve.segment, driverLength / targetLength)] };
    }
  }
}

function samplePointsOf(curve: Curve, count: number): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const segment = curve.segment;
    if (segment.type === 'line') {
      points.push({
        x: segment.start.x + (segment.end.x - segment.start.x) * t,
        y: segment.start.y + (segment.end.y - segment.start.y) * t
      });
    } else if (segment.type === 'arc') {
      const angle = segment.startAngleRad + segment.sweepAngleRad * t;
      points.push({
        x: segment.center.x + Math.cos(angle) * segment.radiusMm,
        y: segment.center.y + Math.sin(angle) * segment.radiusMm
      });
    } else {
      const v = 1 - t;
      points.push({
        x:
          v * v * v * segment.p0.x +
          3 * v * v * t * segment.p1.x +
          3 * v * t * t * segment.p2.x +
          t * t * t * segment.p3.x,
        y:
          v * v * v * segment.p0.y +
          3 * v * v * t * segment.p1.y +
          3 * v * t * t * segment.p2.y +
          t * t * t * segment.p3.y
      });
    }
  }
  return points;
}

/**
 * Write the outcome of a relation back into the project.
 * Only the target entity (and the curves the relation owns) is touched.
 */
export function applyRelationOutcome(project: Project, relation: Relation, outcome: RelationOutcome): Project {
  if (outcome.error) return project;
  if (outcome.position) {
    if (relation.target.kind !== 'component') return project;
    const object = project.objects[relation.target.id];
    if (!object || !isComponentObject(object)) return project;
    return {
      ...project,
      objects: { ...project.objects, [object.id]: { ...object, position: outcome.position } }
    };
  }
  if (!outcome.segments || outcome.segments.length === 0) return project;
  if (relation.target.kind !== 'curve') return project;
  const found = findCurve(project, relation.target);
  if (!found) return project;
  const { sketch, curve } = found;

  const generated = relation.type === 'wrapAround' ? relation.generatedCurveIds ?? [] : [];
  const targetId = curve.id;
  const ids = [targetId, ...outcome.segments.slice(1).map((_, index) => `${targetId}_rel_${index + 1}`)];
  const curves: SketchObject['curves'] = { ...sketch.curves };
  const curveIds = [...sketch.curveIds];

  // Drop the curves the relation used to own but does not need any more.
  for (const stale of generated) {
    if (ids.includes(stale)) continue;
    delete curves[stale];
    const index = curveIds.indexOf(stale);
    if (index >= 0) curveIds.splice(index, 1);
  }

  outcome.segments.forEach((segment, index) => {
    const id = ids[index];
    const existing = curves[id];
    if (existing) {
      curves[id] = { ...existing, kind: segment.type, closed: false, segment };
    } else {
      curves[id] = { id, kind: segment.type, closed: false, segment };
      curveIds.push(id);
    }
  });

  const updatedSketch: SketchObject = { ...sketch, curves, curveIds };
  const updatedRelation: Relation =
    relation.type === 'wrapAround' ? { ...relation, generatedCurveIds: ids } : relation;

  return {
    ...project,
    objects: { ...project.objects, [sketch.id]: updatedSketch },
    relations: { ...project.relations, [relation.id]: updatedRelation }
  };
}

/**
 * Apply the parameter bindings of the project: a bound field follows the value
 * of its parameter. Components are validated afterwards, so a parameter that
 * would make a stone impossible is rejected with a clear message.
 */
export function applyParameterBindings(project: Project): Project {
  const evaluated = evaluateParameters(project.parameters);
  let next = project;

  for (const objectId of next.objectIds) {
    const object = next.objects[objectId];
    if (!object || !isComponentObject(object)) continue;
    const bindings = object.parameterRefs;
    if (!bindings || Object.keys(bindings).length === 0) continue;
    const changed: Record<string, unknown> = {};
    for (const [field, parameterName] of Object.entries(bindings)) {
      const value = evaluated[parameterName]?.value;
      if (value === undefined || !Number.isFinite(value)) continue;
      if ((object as unknown as Record<string, unknown>)[field] === value) continue;
      changed[field] = value;
    }
    if (Object.keys(changed).length === 0) continue;
    const updated = { ...object, ...changed } as typeof object;
    next = { ...next, objects: { ...next.objects, [object.id]: updated } };
  }

  const relations = next.relations ?? {};
  for (const relationId of Object.keys(relations)) {
    const relation = relations[relationId];
    const bindings = relation.parameterRefs;
    if (!bindings || Object.keys(bindings).length === 0) continue;
    const changed: Record<string, unknown> = {};
    for (const [field, parameterName] of Object.entries(bindings)) {
      const value = evaluated[parameterName]?.value;
      if (value === undefined || !Number.isFinite(value)) continue;
      if ((relation as unknown as Record<string, unknown>)[field] === value) continue;
      changed[field] = value;
    }
    if (Object.keys(changed).length === 0) continue;
    next = { ...next, relations: { ...next.relations, [relationId]: { ...relation, ...changed } as Relation } };
  }

  // A bound dimension must still describe a makeable part.
  for (const objectId of next.objectIds) {
    const object = next.objects[objectId];
    if (object && isComponentObject(object)) validateComponent(object);
  }
  return next;
}

/** The relations of the project without the ones that reference an entity. */
export function relationsWithoutEntity(project: Project, entityId: ObjectId): RelationStore {
  const relations = project.relations ?? {};
  const kept: RelationStore = {};
  for (const [id, relation] of Object.entries(relations)) {
    if (relation.driver.id === entityId || relation.target.id === entityId) continue;
    kept[id] = relation;
  }
  return kept;
}

/**
 * Recompute every relation of the project.
 *
 * The pass is pure and deterministic: it evaluates the parameters, applies the
 * bindings and then derives the relations in topological order, so a driver is
 * always final before its dependents are derived. Unrelated geometry is never
 * touched, and running the pass twice changes nothing.
 */
export function recomputeRelations(project: Project): Project {
  let next = applyParameterBindings(project);
  const relations = Object.values(next.relations ?? {}).filter((relation) => relation.enabled !== false);
  for (const relation of orderRelations(relations)) {
    const outcome = deriveRelation(next, relation);
    next = applyRelationOutcome(next, relation, outcome);
  }
  return next;
}
