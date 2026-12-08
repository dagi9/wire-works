/**
 * The shape weave: base wires bent into a shape, bound by a weaving wire.
 *
 * A shape weave is the panel weave with the rectangle taken away. The panel
 * has its base wires spread along Y and its weaving wire crossing them; the
 * shape weave stacks its base wires into a bundle that follows an arbitrary
 * closed outline, and a weaving wire crosses that bundle at every station.
 *
 * Two modes, one switch:
 *
 *   • **threading** — the base wires are copies of the outline stacked on top
 *     of each other, a bundle of hoops. The weaving wire climbs through the
 *     bundle and passes *inside* or *outside* each hoop in turn. It has to
 *     slip over the rim of a hoop to change sides, so the stack has to be
 *     open enough for the wire to turn.
 *
 *   • **crossing** — the base wires are copies of the outline stepped
 *     outwards and upwards, a stack of nested rings. The weaving wire spirals
 *     outwards across them and passes *under* or *over* each ring, exactly
 *     as a pick crosses the ends of a panel.
 *
 * Both modes keep the panel's vocabulary: the same interlacement matrix
 * (rows are stations, columns are base wires), the same contact offset, the
 * same bend rules and the same diagnostics.
 */

import type { InterlaceMatrix } from '../matrix/types';
import { cellAt } from '../matrix/types';
import { checkMatrix, type WeaveDiagnostic, type WeaveRuleOptions } from '../matrix/rules';
import type { ShapeWeaveMode } from '../techniques';
import {
  bendFactorOf,
  BEND_ERROR_FACTOR,
  BEND_WARN_FACTOR,
  clearanceReport,
  contactOffset,
  minimumClearGap,
  requiredCentreDistance,
  type ClearanceReport,
  type WireClearanceOptions
} from './clearance';
import {
  add3,
  arc,
  cross3,
  dot3,
  line,
  makePath,
  normalize3,
  scale3,
  sub3,
  type Path3D,
  type PathElement3D,
  type Vec3
} from './path3d';
import type { ShapeStation, SolvedCrossing, SolvedStrand, SolvedWeave } from './solve';
import {
  offsetOutlinePoints,
  outlinePathElements,
  pointAtArcLength,
  polylineSelfIntersects,
  rayPolylineHit,
  sampleOutline,
  type OutlinePoint,
  type ShapeOutline
} from './outline';

const EPS = 1e-9;

/** How the weaving wire crosses the base wires. */
export type { ShapeWeaveMode };

export interface ShapeWeaveParams {
  /** The shape the base wires are bent into. */
  outline: ShapeOutline;
  /** How the weaving wire crosses the base wires. */
  mode?: ShapeWeaveMode;
  /** Diameter of the base (foundation) wire. */
  baseWireMm: number;
  /** Diameter of the weaving wire. */
  weaveWireMm: number;
  /** Target minimum bend radius as a multiple of the weaving wire diameter. */
  bendFactor: number;
  /** Extra clearance between touching wires. */
  clearanceMm: number;
  /** Free tail left at each end of a weaving wire. */
  tailMm?: number;
  /** Distance between two neighbouring base wires, across the stack. */
  stackPitchMm?: number;
  /** Distance between two neighbouring base wires, outwards from the outline. */
  nestStepMm?: number;
}

export interface ShapeWeaveOptions {
  /** The stations with no weaving wire. */
  offStations?: number[];
  /** Prefix for generated strand and crossing ids. */
  idPrefix?: string;
  /** The interlacement rules to check. */
  rules?: WeaveRuleOptions;
}

/**
 * The reverse curve a weaving wire follows when it crosses from one base wire
 * to the next.
 *
 * It is the same curve the panel uses — two equal circular arcs that meet
 * tangentially — but written for any lane: the wire travels along `u` and
 * steps sideways along `v`. The panel's version is fixed to the (y, z) plane;
 * this one is used where the lane turns with the outline.
 *
 * With a distance `d` along the lane and a step `Δ` across it, the radius of
 * the two arcs is
 *
 *   R = (d² + Δ²) / (4·|Δ|)
 *
 * and the curve leaves and arrives along the lane, so the wire touches each
 * base wire squarely.
 */
export function laneTransition(from: Vec3, to: Vec3, u: Vec3, v: Vec3): PathElement3D[] {
  const delta = sub3(to, from);
  const along = dot3(delta, u);
  const across = dot3(delta, v);
  if (Math.abs(across) < EPS) return [line(from, to)];

  const radius = (along * along + across * across) / (4 * Math.abs(across));
  const step = Math.sign(across);
  const firstCentre = add3(from, scale3(v, step * radius));
  const secondCentre = add3(to, scale3(v, -step * radius));
  const middle = scale3(add3(from, to), 0.5);
  const normal = normalize3(cross3(u, v));

  return [
    arcBetween(from, middle, firstCentre, radius, normal),
    arcBetween(middle, to, secondCentre, radius, normal)
  ];
}

/** The arc from one point to another around a centre. */
function arcBetween(start: Vec3, end: Vec3, centre: Vec3, radiusMm: number, normal: Vec3): PathElement3D {
  const from = normalize3(sub3(start, centre));
  const to = normalize3(sub3(end, centre));
  const sweep = Math.atan2(dot3(cross3(from, to), normal), dot3(from, to));
  return arc(centre, normal, from, radiusMm, 0, sweep);
}

/** The radius of the two arcs of a transition. */
export function transitionBendRadius(distanceMm: number, stepMm: number): number {
  if (Math.abs(stepMm) < EPS) return Number.POSITIVE_INFINITY;
  return (distanceMm * distanceMm + stepMm * stepMm) / (4 * Math.abs(stepMm));
}

/** The closed outline as a path, lifted to a height and moved outwards. */
function outlinePath(outline: ShapeOutline, zMm: number, offsetMm = 0): Path3D {
  return makePath(outlinePathElements(outline, { zMm, offsetMm }));
}

/**
 * Solve the geometry of a shape weave.
 *
 * The matrix is the interlacement: its rows are the stations along the
 * outline and its columns are the base wires. A station that is switched off
 * leaves the outline bare and the remaining weaving wires close up and divide
 * it evenly again, the way the panel re-spaces its picks.
 */
export function solveShapeWeave(
  matrix: InterlaceMatrix,
  params: ShapeWeaveParams,
  options: ShapeWeaveOptions = {}
): SolvedWeave {
  const diagnostics: WeaveDiagnostic[] = [];
  const mode = params.mode ?? 'threading';
  const clearanceOptions: WireClearanceOptions = {
    baseWireMm: params.baseWireMm,
    weaveWireMm: params.weaveWireMm,
    bendFactor: params.bendFactor,
    clearanceMm: params.clearanceMm
  };
  const clearance = clearanceReport(clearanceOptions);
  const h = contactOffset(clearanceOptions);
  const minGap = minimumClearGap(clearanceOptions);

  if (!(params.baseWireMm > 0) || !(params.weaveWireMm > 0)) throw new Error('Wire diameters must be positive');
  if (matrix.endCount < 1) throw new Error('A shape weave needs at least one base wire');

  const outline = sampleOutline(params.outline);
  const endCount = matrix.endCount;

  const off = new Set(options.offStations ?? []);
  const stations: number[] = [];
  for (let station = 0; station < matrix.pickCount; station++) if (!off.has(station)) stations.push(station);
  if (stations.length === 0) throw new Error('A shape weave needs at least one weaving wire');

  const stationPitch = outline.lengthMm / stations.length;
  const stackPitch = params.stackPitchMm ?? requiredCentreDistance(clearanceOptions);
  const nestStep = params.nestStepMm ?? requiredCentreDistance(clearanceOptions);
  const tail = params.tailMm ?? 5;
  const idPrefix = options.idPrefix ?? 'ws';

  // ---- the checks the maker needs ---------------------------------------
  if (stationPitch < minGap - EPS) {
    diagnostics.push({
      severity: 'error',
      code: 'picks-too-close',
      message: `The weaving wires are ${stationPitch.toFixed(3)} mm apart but the weaving wire is ${params.weaveWireMm.toFixed(3)} mm thick. They would touch.`,
      fix: `Use at most ${Math.floor(outline.lengthMm / minGap)} weaving wires around this outline.`
    });
  }

  // The bend of the dive. In the threading mode every dive is the same; in
  // the crossing mode the step across the lane changes with the interlacement.
  const stepAcross = mode === 'threading' ? 2 * h : Math.max(EPS, Math.abs(stackPitch - 2 * h));
  const bendRadius =
    mode === 'threading'
      ? transitionBendRadius(stackPitch, 2 * h)
      : Math.min(
          transitionBendRadius(nestStep, stackPitch + 2 * h),
          transitionBendRadius(nestStep, stackPitch - 2 * h)
        );
  const bend = bendFactorOf(bendRadius, params.weaveWireMm);
  if (bend < BEND_ERROR_FACTOR - EPS) {
    diagnostics.push({
      severity: 'error',
      code: 'bend-impossible',
      message: `The weaving wire would have to bend to a ${bend.toFixed(2)}× radius — tighter than the wire is thick, so it would kink.`,
      fix:
        mode === 'threading'
          ? `Open the stack to at least ${stackPitchForBend(stackPitch, clearanceOptions).toFixed(2)} mm.`
          : `Open the rings to at least ${nestStepForBend(nestStep, stackPitch, clearanceOptions).toFixed(2)} mm.`
    });
  } else if (bend < BEND_WARN_FACTOR - EPS) {
    diagnostics.push({
      severity: 'warning',
      code: 'bend-tight',
      message: `The weaving wire bends to a ${bend.toFixed(2)}× radius where it crosses the base wires. Below about ${BEND_WARN_FACTOR.toFixed(1)}× its diameter the bend is tight and may kink.`,
      fix:
        mode === 'threading'
          ? `Open the stack to at least ${stackPitchForBend(stackPitch, clearanceOptions).toFixed(2)} mm for a comfortable ${params.bendFactor.toFixed(1)}× bend.`
          : `Open the rings to at least ${nestStepForBend(nestStep, stackPitch, clearanceOptions).toFixed(2)} mm for a comfortable ${params.bendFactor.toFixed(1)}× bend.`
    });
  } else if (bend < params.bendFactor - EPS) {
    diagnostics.push({
      severity: 'info',
      code: 'bend-below-target',
      message: `The weaving wire bends to a ${bend.toFixed(2)}× radius where it crosses the base wires — enough for soft copper, but below the ${params.bendFactor.toFixed(1)}× target.`,
      fix:
        mode === 'threading'
          ? `Open the stack to at least ${stackPitchForBend(stackPitch, clearanceOptions).toFixed(2)} mm for the full ${params.bendFactor.toFixed(1)}× bend.`
          : `Open the rings to at least ${nestStepForBend(nestStep, stackPitch, clearanceOptions).toFixed(2)} mm for the full ${params.bendFactor.toFixed(1)}× bend.`
    });
  }

  if (mode === 'threading' && stackPitch < 2 * h - EPS) {
    diagnostics.push({
      severity: 'error',
      code: 'rim-clearance',
      message: `The hoops are ${stackPitch.toFixed(2)} mm apart, so the weaving wire cannot slip over the rim of a hoop to reach the other side.`,
      fix: `Open the stack to at least ${(2 * h).toFixed(2)} mm.`
    });
  }

  const stackGap = stackPitch - params.baseWireMm;
  if (stackGap < params.clearanceMm - EPS) {
    diagnostics.push({
      severity: 'info',
      code: 'base-wires-touch',
      message: `The base wires rest against each other — the stack is ${stackPitch.toFixed(2)} mm apart and the wire is ${params.baseWireMm.toFixed(2)} mm thick.`,
      fix: `Ask for a stack of at least ${(params.baseWireMm + params.clearanceMm).toFixed(2)} mm to keep a gap between the base wires.`
    });
  }

  if (options.rules) diagnostics.push(...checkMatrix(matrix, options.rules));

  // ---- the base wires ---------------------------------------------------
  const baseStrands: SolvedStrand[] = [];
  const rings: OutlinePoint[][] = [];
  for (let end = 0; end < endCount; end++) {
    const z = end * stackPitch;
    let path: Path3D;
    if (mode === 'crossing') {
      const ring = offsetOutlinePoints(outline, end * nestStep);
      if (end > 0 && polylineSelfIntersects(ring)) {
        diagnostics.push({
          severity: 'warning',
          code: 'outline-offset-crosses',
          message: `The base wire ${end + 1} is ${(end * nestStep).toFixed(2)} mm outside the outline, and at that distance the shape folds over itself.`,
          fix: `Bring the rings closer together, or use a shape that does not fold at ${(end * nestStep).toFixed(2)} mm.`
        });
      }
      rings.push(ring);
      path = outlinePath(params.outline, z, end * nestStep);
    } else {
      path = outlinePath(params.outline, z);
    }
    baseStrands.push({
      id: `${idPrefix}_base_${end}`,
      role: 'base',
      index: end,
      wireDiameterMm: params.baseWireMm,
      lengthMm: path.lengthMm,
      path
    });
  }

  // ---- the weaving wires ------------------------------------------------
  const up: Vec3 = { x: 0, y: 0, z: 1 };
  const weftStrands: SolvedStrand[] = [];
  const crossingList: SolvedCrossing[] = [];
  // The lead-in needs room for the wire to turn before it reaches the first
  // base wire, so it gets the same distance the bend rules ask for.
  const lead = Math.max(2 * h, requiredCentreDistance(clearanceOptions));

  for (let ordinal = 0; ordinal < stations.length; ordinal++) {
    const station = stations[ordinal];
    const at = pointAtArcLength(outline, (ordinal + 0.5) * stationPitch);
    const normal: Vec3 = { x: at.normal.x, y: at.normal.y, z: 0 };
    const elements: PathElement3D[] = [];
    const crosses: { xMm: number; yMm: number; zMm: number }[] = [];

    if (mode === 'threading') {
      // The weaving wire climbs through the stack. At every hoop it sits on
      // one side of the outline: inside for U, outside for D.
      const levels: { z: number; offset: number }[] = [];
      for (let end = 0; end < endCount; end++) {
        const state = cellAt(matrix, station, end);
        levels.push({ z: end * stackPitch, offset: state === 'U' ? -h : h });
      }
      const point = (z: number, offset: number): Vec3 => ({
        x: at.point.x + offset * normal.x,
        y: at.point.y + offset * normal.y,
        z
      });

      const first = point(levels[0].z, levels[0].offset);
      const leadStart = point(levels[0].z - lead, h);
      elements.push(line(point(levels[0].z - lead - tail, h), leadStart));
      elements.push(...laneTransition(leadStart, first, up, normal));
      for (let end = 0; end + 1 < endCount; end++) {
        elements.push(
          ...laneTransition(point(levels[end].z, levels[end].offset), point(levels[end + 1].z, levels[end + 1].offset), up, normal)
        );
      }
      const last = point(levels[endCount - 1].z, levels[endCount - 1].offset);
      const leadEnd = point(levels[endCount - 1].z + lead, h);
      elements.push(...laneTransition(last, leadEnd, up, normal));
      elements.push(line(leadEnd, point(levels[endCount - 1].z + lead + tail, h)));

      for (let end = 0; end < endCount; end++) {
        crosses.push({
          xMm: at.point.x + levels[end].offset * normal.x,
          yMm: at.point.y + levels[end].offset * normal.y,
          zMm: levels[end].z
        });
      }
    } else {
      // The weaving wire spirals outwards across the nested rings. At every
      // ring it sits below it for U and above it for D, as in the panel.
      const ringCrosses: Vec3[] = [];
      for (let end = 0; end < endCount; end++) {
        const state = cellAt(matrix, station, end);
        const hit = rayPolylineHit(at.point, normal, rings[end], end * nestStep);
        const radial = hit ?? end * nestStep;
        ringCrosses.push({
          x: at.point.x + radial * normal.x,
          y: at.point.y + radial * normal.y,
          z: end * stackPitch + (state === 'U' ? -h : h)
        });
      }

      const first = ringCrosses[0];
      const leadStart: Vec3 = {
        x: first.x - lead * normal.x,
        y: first.y - lead * normal.y,
        z: first.z
      };
      elements.push(
        line(
          { x: leadStart.x - tail * normal.x, y: leadStart.y - tail * normal.y, z: leadStart.z },
          leadStart
        )
      );
      elements.push(line(leadStart, first));
      for (let end = 0; end + 1 < endCount; end++) {
        elements.push(...laneTransition(ringCrosses[end], ringCrosses[end + 1], normal, up));
      }
      const last = ringCrosses[endCount - 1];
      const leadEnd: Vec3 = { x: last.x + lead * normal.x, y: last.y + lead * normal.y, z: last.z };
      elements.push(line(last, leadEnd));
      elements.push(line(leadEnd, { x: leadEnd.x + tail * normal.x, y: leadEnd.y + tail * normal.y, z: leadEnd.z }));

      for (const cross of ringCrosses) crosses.push({ xMm: cross.x, yMm: cross.y, zMm: cross.z });
    }

    const path = makePath(elements);
    weftStrands.push({
      id: `${idPrefix}_weft_${station}`,
      role: 'weft',
      index: ordinal,
      wireDiameterMm: params.weaveWireMm,
      lengthMm: path.lengthMm,
      path
    });

    for (let end = 0; end < endCount; end++) {
      crossingList.push({
        id: `${idPrefix}_x_${station}_${end}`,
        pickIndex: ordinal,
        endIndex: end,
        xMm: crosses[end].xMm,
        yMm: crosses[end].yMm,
        zMm: crosses[end].zMm,
        warpOver: cellAt(matrix, station, end) === 'U'
      });
    }
  }

  // ---- the stations on the outline --------------------------------------
  const stationList = shapeStations(params.outline, matrix.pickCount, options.offStations ?? []);

  const stackHeightMm = (endCount - 1) * stackPitch + params.baseWireMm;
  return {
    technique: 'shape',
    strands: [...baseStrands, ...weftStrands],
    crossings: crossingList,
    diagnostics,
    baseGapMm: stackGap,
    transitionGapMm: stackGap,
    actualHeightMm: stackHeightMm,
    pickSpacingMm: stationPitch,
    transitionRadiusMm: bendRadius,
    transitionBendFactor: bend,
    clearance,
    outlineLengthMm: outline.lengthMm,
    stationPitchMm: stationPitch,
    stackHeightMm,
    bundleWidthMm: mode === 'crossing' ? (endCount - 1) * nestStep + params.baseWireMm : undefined,
    shapeMode: mode,
    stations: stationList
  };
}

/**
 * The stations of a shape weave: the places along the outline where a
 * weaving wire may cross the stack.
 *
 * A station that is switched off leaves a bare stretch of outline; the
 * remaining weaving wires close up and divide the outline evenly again, the
 * way the panel re-spaces its picks.
 */
export function shapeStations(
  outline: ShapeOutline,
  pickCount: number,
  offStations: number[] = []
): ShapeStation[] {
  const polyline = sampleOutline(outline);
  const off = new Set(offStations);
  const enabled: number[] = [];
  for (let station = 0; station < pickCount; station++) if (!off.has(station)) enabled.push(station);
  const count = Math.max(1, pickCount);
  const pitch = enabled.length > 0 ? polyline.lengthMm / enabled.length : polyline.lengthMm / count;
  const list: ShapeStation[] = [];
  for (let station = 0; station < pickCount; station++) {
    const ordinal = enabled.indexOf(station);
    const isOn = ordinal >= 0;
    const arcLengthMm = isOn ? (ordinal + 0.5) * pitch : (station + 0.5) * (polyline.lengthMm / count);
    const at = pointAtArcLength(polyline, arcLengthMm);
    list.push({
      index: station,
      enabled: isOn,
      arcLengthMm,
      point: at.point,
      normal: at.normal
    });
  }
  return list;
}

/** The stack distance that reaches the target bend radius. */
function stackPitchForBend(current: number, options: WireClearanceOptions): number {
  return Math.max(current, requiredCentreDistance(options));
}

/**
 * The ring distance that reaches the target bend radius.
 *
 * In the crossing mode the lane is radial and the step across it is the
 * height difference of two rings, so the bend depends on the stack pitch as
 * well: the step up and the step down both have to fit, and the ring
 * distance has to answer the tighter of the two.
 */
function nestStepForBend(current: number, stackPitch: number, options: WireClearanceOptions): number {
  const h = contactOffset(options);
  const limit = options.bendFactor * options.weaveWireMm;
  const steps = [Math.abs(stackPitch - 2 * h), stackPitch + 2 * h];
  let required = 0;
  for (const step of steps) {
    if (step <= EPS) continue;
    // R = (d² + Δ²) / (4·Δ) reaches the limit when d² = 4·Δ·limit − Δ².
    required = Math.max(required, Math.sqrt(Math.max(0, 4 * step * limit - step * step)));
  }
  return Math.max(current, required);
}
