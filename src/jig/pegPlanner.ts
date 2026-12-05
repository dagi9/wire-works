import type { ObjectId } from '../domain/ids';
import type { PlannedPegRole } from '../domain/objects';
import type { ComponentObject } from '../domain/components';
import type { PathAnalysis, PathFeature } from './pathAnalysis';
import type { Vec2 } from '../math/vector';

/**
 * E25 — the peg planner.
 *
 * The v1 generator put a 6 mm nail on every sample of every curve. The v2
 * planner asks the *path* what the board needs: a peg for every bend, a post
 * for every wrap, a seat for every stone, an anchor for every free end and a
 * depth gauge next to every wrap post.
 *
 * The sizes are derived, not sampled:
 *
 * - a bend of radius R is formed around a peg of Ø ≈ 2 × (R − wire Ø / 2),
 *   because the wire bends *around* the peg (R ≈ peg Ø / 2 + wire Ø / 2);
 * - a wrap post is at least 6 × the wire diameter, so the wire has something
 *   to grip;
 * - a mandrel is the size of the part it holds.
 */

/** The role priority: when two pegs land on the same spot, the stronger role wins. */
export const PEG_ROLE_PRIORITY: Record<PlannedPegRole, number> = {
  mandrel: 70,
  wrapPost: 60,
  corner: 50,
  form: 40,
  depth: 30,
  stop: 20,
  anchor: 10
};

export interface PegPlanOptions {
  /** The wire diameter of the section (mm). */
  wireDiameterMm: number;
  /** The minimum bend radius of the wire in its temper (mm). */
  minBendRadiusMm: number;
  /** The exposed length of a peg above the board (mm). */
  exposedLengthMm: number;
  /** The board thickness (mm). */
  boardThicknessMm: number;
  /** The length of the nail above the board (mm). */
  allowanceMm: number;
  /** The diameter of the plain nails (mm). */
  defaultPegDiameterMm?: number;
  /** The smallest peg that can be driven into the board material (mm). */
  minPegDiameterMm?: number;
}

export interface PlannedPeg {
  id: ObjectId;
  role: PlannedPegRole;
  xMm: number;
  yMm: number;
  diameterMm: number;
  exposedLengthMm: number;
  cutLengthMm: number;
  sourceCurveId?: ObjectId;
  curveT?: number;
  bendRadiusMm?: number;
  angleDeg?: number;
  purposeNote?: string;
  requiresBenchWork?: boolean;
}

export interface PegPlan {
  pegs: PlannedPeg[];
  /** The number of pegs before the duplicates were merged. */
  rawPegCount: number;
  /** The pegs that were merged into another peg. */
  mergedPegCount: number;
  /** The tightest bend the plan can form (mm). */
  tightestBendRadiusMm?: number;
}

const DEG = 180 / Math.PI;

/** The peg diameter that forms a bend of the given radius. */
export function pegDiameterForBendRadius(radiusMm: number, wireDiameterMm: number, minPegDiameterMm = 1): number {
  const radius = Math.max(minPegDiameterMm / 2, radiusMm - wireDiameterMm / 2);
  return round2(radius * 2);
}

/** The wrap post diameter: at least six wire diameters, so the wire can grip it. */
export function wrapPostDiameterMm(wireDiameterMm: number, minPegDiameterMm = 1): number {
  return round2(Math.max(minPegDiameterMm, wireDiameterMm * 6));
}

/** The mandrel diameter for a stone or a bead (the size of the part). */
export function mandrelDiameterMm(component: ComponentObject, minPegDiameterMm = 1): number | undefined {
  if (component.type === 'stone') return round2(Math.max(minPegDiameterMm, component.widthMm));
  if (component.type === 'bead') return round2(Math.max(minPegDiameterMm, component.outerDiameterMm));
  return undefined;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function normaliseDirection(direction: Vec2 | undefined): Vec2 {
  if (!direction) return { x: 1, y: 0 };
  const len = Math.hypot(direction.x, direction.y);
  if (len === 0) return { x: 1, y: 0 };
  return { x: direction.x / len, y: direction.y / len };
}

/**
 * The bisector of a corner: the direction from the corner vertex into the
 * bend. The incoming direction is reversed, so the bisector points at the
 * centre of the bend.
 */
export function cornerBisector(incoming: Vec2, outgoing: Vec2): Vec2 {
  const back = { x: -incoming.x, y: -incoming.y };
  const sum = { x: back.x + outgoing.x, y: back.y + outgoing.y };
  const len = Math.hypot(sum.x, sum.y);
  if (len < 1e-9) return { x: -incoming.x, y: -incoming.y };
  return { x: sum.x / len, y: sum.y / len };
}

/** The peg that forms a corner: it sits on the bisector, one radius from the vertex. */
export function cornerPegPosition(vertex: Vec2, incoming: Vec2, outgoing: Vec2, radiusMm: number): Vec2 {
  const bisector = cornerBisector(incoming, outgoing);
  return { x: vertex.x + bisector.x * radiusMm, y: vertex.y + bisector.y * radiusMm };
}

/**
 * Plan the pegs of a section.
 *
 * `analysis` is the classified path, `components` the parts the section uses.
 * The result is deterministic and free of duplicates.
 */
export function planPegs(
  analysis: PathAnalysis,
  components: ComponentObject[],
  idPrefix: string,
  options: PegPlanOptions
): PegPlan {
  const wireDiameterMm = options.wireDiameterMm;
  const minPegDiameterMm = options.minPegDiameterMm ?? 1;
  const defaultDiameter = options.defaultPegDiameterMm ?? 6;
  const cutLengthMm = round2(
    Math.min(80, Math.max(20, options.exposedLengthMm + options.boardThicknessMm + options.allowanceMm))
  );
  const candidates: PlannedPeg[] = [];
  let index = 0;
  const nextId = () => `peg_${idPrefix}_${(index += 1)}`;

  const addPeg = (peg: Omit<PlannedPeg, 'id' | 'exposedLengthMm' | 'cutLengthMm'>): void => {
    candidates.push({
      ...peg,
      id: nextId(),
      exposedLengthMm: options.exposedLengthMm,
      cutLengthMm
    });
  };

  // Bends and corners.
  for (const feature of analysis.bends) {
    if (feature.radiusMm !== undefined) {
      // A smooth bend: the peg sits at the centre of the arc and the wire
      // wraps around it.
      const centre = feature.kind === 'bend' ? arcCentre(feature) : feature.position;
      addPeg({
        role: 'form',
        xMm: round2(centre.x),
        yMm: round2(centre.y),
        diameterMm: pegDiameterForBendRadius(feature.radiusMm, wireDiameterMm, minPegDiameterMm),
        sourceCurveId: feature.curveId,
        curveT: feature.t,
        bendRadiusMm: round2(feature.radiusMm),
        angleDeg: feature.sweepDeg !== undefined ? round2(feature.sweepDeg) : undefined,
        purposeNote: `Form the ${(feature.sweepDeg ?? 0).toFixed(0)}° bend (R ${feature.radiusMm.toFixed(2)} mm)`
      });
      continue;
    }
    // A corner: the bend radius is the radius the wire can hold in its temper.
    const radiusMm = options.minBendRadiusMm;
    const incoming = feature.direction ?? { x: 1, y: 0 };
    const outgoing = feature.outgoingDirection ?? feature.direction ?? { x: 1, y: 0 };
    const position = cornerPegPosition(feature.position, incoming, outgoing, radiusMm);
    addPeg({
      role: 'corner',
      xMm: round2(position.x),
      yMm: round2(position.y),
      diameterMm: pegDiameterForBendRadius(radiusMm, wireDiameterMm, minPegDiameterMm),
      sourceCurveId: feature.curveId,
      curveT: feature.t,
      bendRadiusMm: round2(radiusMm),
      angleDeg: feature.cornerAngleDeg !== undefined ? round2(feature.cornerAngleDeg) : undefined,
      purposeNote: `Form the ${(feature.cornerAngleDeg ?? 0).toFixed(0)}° corner (R ${radiusMm.toFixed(2)} mm minimum for this temper)`
    });
  }

  // Wraps: a post to wrap around and a depth gauge next to it.
  for (const feature of analysis.wraps) {
    const postDiameter = wrapPostDiameterMm(wireDiameterMm, minPegDiameterMm);
    addPeg({
      role: 'wrapPost',
      xMm: round2(feature.position.x),
      yMm: round2(feature.position.y),
      diameterMm: postDiameter,
      sourceCurveId: feature.curveId,
      curveT: feature.t,
      bendRadiusMm: feature.radiusMm !== undefined ? round2(feature.radiusMm) : undefined,
      purposeNote: `Wrap the wire around the Ø${postDiameter.toFixed(2)} mm post (≥ 6 × wire Ø)`,
      requiresBenchWork: true
    });
    addPeg({
      role: 'depth',
      xMm: round2(feature.position.x + postDiameter / 2 + wireDiameterMm),
      yMm: round2(feature.position.y),
      diameterMm: postDiameter,
      sourceCurveId: feature.curveId,
      curveT: feature.t,
      purposeNote: 'Depth gauge: one layer of wire against the post',
      requiresBenchWork: true
    });
  }

  // Stones and beads: a seat that holds the part while the wire is wrapped.
  for (const component of components) {
    const diameter = mandrelDiameterMm(component, minPegDiameterMm);
    if (diameter === undefined) continue;
    addPeg({
      role: 'mandrel',
      xMm: round2(component.position.x),
      yMm: round2(component.position.y),
      diameterMm: diameter,
      purposeNote: `Hold the ${component.type} ${component.name} while the wire is wrapped`,
      requiresBenchWork: true
    });
  }

  // The free ends of the path: an anchor, and a stop when the tail is longer
  // than the peg can hold.
  for (const feature of analysis.terminals) {
    addPeg({
      role: 'anchor',
      xMm: round2(feature.position.x),
      yMm: round2(feature.position.y),
      diameterMm: round2(defaultDiameter),
      sourceCurveId: feature.curveId,
      curveT: feature.t,
      purposeNote: 'Hold the free end of the wire while it is formed'
    });
    const tail = feature.tailLengthMm ?? 0;
    if (tail > options.exposedLengthMm) {
      addPeg({
        role: 'stop',
        xMm: round2(feature.position.x),
        yMm: round2(feature.position.y),
        diameterMm: round2(defaultDiameter),
        sourceCurveId: feature.curveId,
        curveT: feature.t,
        purposeNote: `Stop the wire — the tail is ${tail.toFixed(1)} mm, longer than the ${options.exposedLengthMm.toFixed(0)} mm peg`
      });
    }
  }

  const merged = mergePegs(candidates);
  const radii = merged
    .map((peg) => peg.bendRadiusMm)
    .filter((radius): radius is number => radius !== undefined && radius > 0);

  return {
    pegs: merged,
    rawPegCount: candidates.length,
    mergedPegCount: candidates.length - merged.length,
    tightestBendRadiusMm: radii.length > 0 ? Math.min(...radii) : undefined
  };
}

/**
 * The centre of an arc feature.
 *
 * The path analysis reports the *start point* of an arc and — when it can
 * read it — the centre of the bend, which is where the peg goes. The centre
 * is only re-derived when the analysis did not carry it, and then from the
 * *signed* sweep: a clockwise arc turns the other way, so its centre is on
 * the other side of the wire.
 */
function arcCentre(feature: PathFeature): Vec2 {
  if (feature.bendCentre) return feature.bendCentre;
  const radius = feature.radiusMm ?? 0;
  const sign = feature.sweepRad !== undefined && feature.sweepRad < 0 ? -1 : 1;
  const direction = normaliseDirection(feature.direction);
  // The tangent of the arc at its start is perpendicular to the radius.
  const normal = { x: -direction.y * sign, y: direction.x * sign };
  return { x: feature.position.x + normal.x * radius, y: feature.position.y + normal.y * radius };
}

/**
 * The class of a peg: the nails that are driven into the board and the posts
 * that are seated in it. A nail and a post are never merged — they are
 * different objects, even when they stand close to each other.
 */
export function pegClass(role: PlannedPegRole): 'nail' | 'post' {
  return role === 'mandrel' || role === 'wrapPost' ? 'post' : 'nail';
}

/**
 * Merge the pegs that land on the same spot.
 *
 * Two pegs are the same peg when their centres are closer than the sum of
 * their radii — then they would not fit next to each other on the board. The
 * peg with the stronger role survives and keeps its position.
 */
export function mergePegs(pegs: PlannedPeg[]): PlannedPeg[] {
  const merged: PlannedPeg[] = [];
  for (const peg of pegs) {
    const clash = merged.find((other) => {
      if (pegClass(other.role) !== pegClass(peg.role)) return false;
      const distance = Math.hypot(other.xMm - peg.xMm, other.yMm - peg.yMm);
      const clearance = (other.diameterMm + peg.diameterMm) / 2;
      return distance < clearance;
    });
    if (!clash) {
      merged.push(peg);
      continue;
    }
    if (PEG_ROLE_PRIORITY[peg.role] > PEG_ROLE_PRIORITY[clash.role]) {
      const index = merged.indexOf(clash);
      merged[index] = { ...peg, id: clash.id };
    } else {
      const index = merged.indexOf(clash);
      merged[index] = {
        ...clash,
        purposeNote: clash.purposeNote ?? peg.purposeNote,
        requiresBenchWork: clash.requiresBenchWork || peg.requiresBenchWork
      };
    }
  }
  return merged;
}

/** The degree of a corner, for the notes. */
export function cornerAngleDeg(angleDeg: number): number {
  return Math.abs(angleDeg) % 360;
}

/** The degrees of an arc sweep, for the notes. */
export function sweepDegrees(sweepRad: number): number {
  return Math.abs(sweepRad) * DEG;
}
