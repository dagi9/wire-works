/**
 * A twisted cord: strands laid around a common axis.
 *
 * The cord is a bundle of strands that are twisted around each other. Every
 * strand follows a helix; the strands touch each other (and the core, when
 * there is one), so the radius of the helix follows from the wire diameters
 * alone:
 *
 *   without a core   2R·sin(π/N) = d + clearance   (the strands touch)
 *   with a core      R = r_core + d/2 + clearance    (the strand touches the core)
 *
 * The bend the wire sees in the helix is not the helix radius but the radius
 * of curvature of the helix, which is
 *
 *   R_bend = R + 1 / (R·rate²)      with rate = 2π / layLength
 *
 * A shallow lay (a long lay length) bends the wire gently; a steep lay wraps
 * it hard around the bundle. The lay angle tells the maker how steep it is:
 *
 *   tan(α) = R·rate
 */
import type { WeaveDiagnostic } from '../matrix/rules';
import {
  bendFactorOf,
  BEND_ERROR_FACTOR,
  BEND_WARN_FACTOR,
  clearanceReport,
  type ClearanceReport
} from './clearance';
import { line, makePath, type Path3D, type Vec3 } from './path3d';
import type { SolvedCrossing, SolvedStrand, SolvedWeave } from './solve';

export interface CordParams {
  /** Number of strands in the lay. */
  strandCount: number;
  /** Diameter of one strand. */
  strandWireMm: number;
  /** Diameter of the core the strands are laid around; 0 for no core. */
  coreWireMm: number;
  /** Axial length of one full turn of the lay. */
  layLengthMm: number;
  /** Length of the cord along its axis. */
  lengthMm: number;
  /** +1 for a right-hand lay, -1 for a left-hand lay. */
  direction: 1 | -1;
  /** Extra clearance between touching wires. */
  clearanceMm: number;
  /** Target minimum bend radius as a multiple of the strand diameter. */
  bendFactor: number;
  /** Free tail at each end of every strand. */
  tailMm: number;
}

export interface SolvedCord extends SolvedWeave {
  technique: 'cord';
  /** Radius of the helix the strands follow. */
  helixRadiusMm: number;
  /** Diameter of the finished cord. */
  cordDiameterMm: number;
  /** Axial length of one full turn. */
  layLengthMm: number;
  /** The lay angle against the axis, in degrees. */
  layAngleDeg: number;
  /** Length of one strand, tails included. */
  strandLengthMm: number;
  /** True when the strands touch each other. */
  strandsTouch: boolean;
}

/** The point of the helix at an axial position. */
export function helixPoint(x: number, radiusMm: number, phaseRad: number, rate: number): Vec3 {
  const theta = phaseRad + rate * x;
  return { x, y: radiusMm * Math.cos(theta), z: radiusMm * Math.sin(theta) };
}

/**
 * The radius of curvature of a helix.
 *
 * A helix bends the wire twice: once around the axis and once along it. The
 * curvature of the curve is R·rate²/(1 + R²·rate²), so the radius the wire
 * actually sees is R + 1/(R·rate²) — always more than the helix radius.
 */
export function helixBendRadius(radiusMm: number, rate: number): number {
  if (radiusMm <= 0 || rate === 0) return Number.POSITIVE_INFINITY;
  return radiusMm + 1 / (radiusMm * rate * rate);
}

/** The angle of the lay against the axis, in degrees. */
export function layAngleDeg(radiusMm: number, rate: number): number {
  return (Math.atan(Math.abs(radiusMm * rate)) * 180) / Math.PI;
}

/**
 * Solve a twisted cord.
 *
 * The result has the same shape as a solved weave, so the renderer, the cut
 * list, the exports and the physical test work on it without knowing what it
 * is.
 */
export function solveCord(params: CordParams, idPrefix = 'cord'): SolvedCord {
  const diagnostics: WeaveDiagnostic[] = [];
  const d = params.strandWireMm;

  if (!Number.isInteger(params.strandCount) || params.strandCount < 2) {
    throw new Error('A twisted cord needs at least two strands');
  }
  if (!(d > 0)) throw new Error('The strand diameter must be positive');
  if (!(params.layLengthMm > 0)) throw new Error('The lay length must be positive');
  if (!(params.lengthMm > 0)) throw new Error('The cord length must be positive');

  const n = params.strandCount;
  const clearance = Math.max(0, params.clearanceMm);

  // The radius of the ring the strands sit on.
  const ringRadius = (d + clearance) / (2 * Math.sin(Math.PI / n));
  const coreRadius = params.coreWireMm > 0 ? params.coreWireMm / 2 + d / 2 + clearance : 0;
  const radius = Math.max(ringRadius, coreRadius);
  const strandsTouch = coreRadius <= ringRadius + 1e-9;

  const rate = (params.direction >= 0 ? 1 : -1) * ((2 * Math.PI) / params.layLengthMm);
  const bendRadius = helixBendRadius(radius, rate);
  const bendFactor = bendFactorOf(bendRadius, d);
  const cordDiameter = 2 * radius + d;
  const angle = layAngleDeg(radius, rate);

  // ---- rules -------------------------------------------------------------
  if (bendFactor < BEND_ERROR_FACTOR - 1e-9) {
    diagnostics.push({
      severity: 'error',
      code: 'cord-bend-impossible',
      message: `The strand bends to ${bendRadius.toFixed(2)} mm (${bendFactor.toFixed(2)}× its diameter) around the bundle — tighter than the wire is thick, so it would kink.`,
      fix: `Use fewer strands, a thicker strand or a longer lay (${(2.5 * cordDiameter).toFixed(1)} mm or more).`
    });
  } else if (bendFactor < BEND_WARN_FACTOR - 1e-9) {
    diagnostics.push({
      severity: 'warning',
      code: 'cord-bend-tight',
      message: `The strand bends to ${bendRadius.toFixed(2)} mm (${bendFactor.toFixed(2)}× its diameter) around the bundle. Below about ${BEND_WARN_FACTOR.toFixed(1)}× its diameter the bend is tight and may kink.`,
      fix: `Use a longer lay (${(2.5 * cordDiameter).toFixed(1)} mm or more) or a thicker strand.`
    });
  } else if (bendFactor < params.bendFactor - 1e-9) {
    diagnostics.push({
      severity: 'info',
      code: 'cord-bend-below-target',
      message: `The strand bends to ${bendRadius.toFixed(2)} mm (${bendFactor.toFixed(2)}× its diameter) around the bundle — enough for soft copper, but below the ${params.bendFactor.toFixed(1)}× target.`,
      fix: `Use a lay of ${(3 * cordDiameter).toFixed(1)} mm for the full ${params.bendFactor.toFixed(1)}× bend.`
    });
  }

  if (params.layLengthMm < d + clearance - 1e-9) {
    diagnostics.push({
      severity: 'error',
      code: 'cord-lay-too-short',
      message: `A lay of ${params.layLengthMm.toFixed(2)} mm is shorter than the ${d.toFixed(2)} mm strand, so a turn of the lay would run into the next one.`,
      fix: `Use a lay of at least ${(d + clearance).toFixed(2)} mm.`
    });
  } else if (params.layLengthMm < 2.5 * cordDiameter) {
    diagnostics.push({
      severity: 'warning',
      code: 'cord-lay-steep',
      message: `The lay is steep: one turn in ${params.layLengthMm.toFixed(1)} mm on a ${cordDiameter.toFixed(1)} mm cord. The strands will cut into each other and the cord will be springy.`,
      fix: `Use a lay of about ${(3 * cordDiameter).toFixed(1)} mm for a soft cord that holds its shape.`
    });
  } else if (params.layLengthMm > 8 * cordDiameter) {
    diagnostics.push({
      severity: 'info',
      code: 'cord-lay-shallow',
      message: `The lay is shallow: one turn in ${params.layLengthMm.toFixed(1)} mm on a ${cordDiameter.toFixed(1)} mm cord. The strands will slip and the cord may unwind.`,
      fix: `Use a lay of about ${(3 * cordDiameter).toFixed(1)} mm.`
    });
  }

  if (params.coreWireMm > 0 && !strandsTouch) {
    const gap = 2 * radius * Math.sin(Math.PI / n) - d;
    diagnostics.push({
      severity: 'info',
      code: 'cord-strands-loose',
      message: `The core is thick enough that the strands cannot touch each other: they sit ${gap.toFixed(2)} mm apart around the Ø${params.coreWireMm.toFixed(2)} mm core.`,
      fix: `Use a core of about ${(2 * (ringRadius - d / 2 - clearance)).toFixed(2)} mm, or fewer strands, so the strands close on each other.`
    });
  }

  // ---- geometry ----------------------------------------------------------
  const strands: SolvedStrand[] = [];
  const crossings: SolvedCrossing[] = [];
  const from = -params.tailMm;
  const to = params.lengthMm + params.tailMm;
  const turns = (to - from) / params.layLengthMm;
  const steps = Math.max(8, Math.min(4000, Math.ceil(Math.abs(turns) * 32)));

  if (params.coreWireMm > 0) {
    const corePath = makePath([line({ x: from, y: 0, z: 0 }, { x: to, y: 0, z: 0 })]);
    strands.push({
      id: `${idPrefix}_core_0`,
      role: 'base',
      index: 0,
      wireDiameterMm: params.coreWireMm,
      lengthMm: corePath.lengthMm,
      path: corePath
    });
  }

  for (let index = 0; index < n; index++) {
    const phase = (2 * Math.PI * index) / n;
    const points: Vec3[] = [];
    for (let step = 0; step <= steps; step++) {
      const x = from + ((to - from) * step) / steps;
      points.push(helixPoint(x, radius, phase, rate));
    }
    const elements = [];
    for (let i = 1; i < points.length; i++) elements.push(line(points[i - 1], points[i]));
    const path: Path3D = makePath(elements);
    strands.push({
      id: `${idPrefix}_strand_${index}`,
      role: 'weft',
      index,
      wireDiameterMm: d,
      lengthMm: path.lengthMm,
      path
    });
  }

  const strandLength = strands
    .filter((strand) => strand.role === 'weft')
    .reduce((max, strand) => Math.max(max, strand.lengthMm), 0);

  return {
    technique: 'cord',
    strands,
    crossings,
    diagnostics,
    baseGapMm: 0,
    transitionGapMm: 0,
    actualHeightMm: cordDiameter,
    pickSpacingMm: params.layLengthMm,
    transitionRadiusMm: bendRadius,
    transitionBendFactor: bendFactor,
    clearance: clearanceReport({
      baseWireMm: d,
      weaveWireMm: d,
      bendFactor: params.bendFactor,
      clearanceMm: clearance
    }),
    helixRadiusMm: radius,
    cordDiameterMm: cordDiameter,
    layLengthMm: params.layLengthMm,
    layAngleDeg: angle,
    strandLengthMm: strandLength,
    strandsTouch
  };
}
