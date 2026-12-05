/**
 * A whip-stitch: a wire coiled around a core.
 *
 * The whipping wire is wound around the core (or around a bundle of wires) in
 * close coils. The coil hugs the core, so the radius of the helix follows
 * from the two diameters:
 *
 *   R = r_core + r_whip + clearance
 *
 * The coils sit next to each other, so the pitch — the distance between two
 * coils along the core — cannot be smaller than the whipping wire itself.
 * The bend the wire sees in the coil is the radius of curvature of the helix,
 *
 *   R_bend = R + 1 / (R·rate²)      with rate = 2π / pitch
 *
 * A thin core with a thick whipping wire is therefore impossible: the wire
 * would have to bend tighter than it is thick.
 */
import type { WeaveDiagnostic } from '../matrix/rules';
import {
  bendFactorOf,
  BEND_ERROR_FACTOR,
  BEND_WARN_FACTOR,
  clearanceReport
} from './clearance';
import { helixBendRadius, helixPoint } from './cord';
import { line, makePath, type Path3D, type Vec3 } from './path3d';
import type { SolvedCrossing, SolvedStrand, SolvedWeave } from './solve';

export interface WhipParams {
  /** Diameter of the core (or bundle) that is whipped. */
  coreWireMm: number;
  /** Diameter of the whipping wire. */
  whipWireMm: number;
  /** Axial distance between two coils. */
  pitchMm: number;
  /** Number of coils. */
  turns: number;
  /** Length of the core beyond the whipped section. */
  coreTailMm: number;
  /** Free wire at the start and the end of the whipping wire. */
  tailMm: number;
  /** Extra clearance between touching wires. */
  clearanceMm: number;
  /** Target minimum bend radius as a multiple of the whipping wire diameter. */
  bendFactor: number;
}

export interface SolvedWhip extends SolvedWeave {
  technique: 'whip';
  /** Radius of the coil the whipping wire follows. */
  coilRadiusMm: number;
  /** Diameter of the coil over the wire. */
  coilDiameterMm: number;
  /** Axial distance between two coils. */
  pitchMm: number;
  /** Number of coils. */
  turns: number;
  /** Length of the whipped section. */
  whippedLengthMm: number;
  /** Length of the whipping wire, tails included. */
  whipLengthMm: number;
}

/**
 * Solve a whip-stitch.
 *
 * The result has the same shape as a solved weave, so the renderer, the cut
 * list, the exports and the physical test work on it without knowing what it
 * is.
 */
export function solveWhip(params: WhipParams, idPrefix = 'whip'): SolvedWhip {
  const diagnostics: WeaveDiagnostic[] = [];
  const whip = params.whipWireMm;

  if (!(params.coreWireMm > 0)) throw new Error('The core diameter must be positive');
  if (!(whip > 0)) throw new Error('The whipping wire diameter must be positive');
  if (!(params.pitchMm > 0)) throw new Error('The coil pitch must be positive');
  if (!Number.isFinite(params.turns) || params.turns < 0) throw new Error('The number of coils cannot be negative');

  const clearance = Math.max(0, params.clearanceMm);
  const radius = params.coreWireMm / 2 + whip / 2 + clearance;
  const rate = (2 * Math.PI) / params.pitchMm;
  const bendRadius = helixBendRadius(radius, rate);
  const bendFactor = bendFactorOf(bendRadius, whip);
  const coilDiameter = 2 * radius + whip;
  const whippedLength = params.turns * params.pitchMm;
  const coreFrom = -params.coreTailMm;
  const coreTo = whippedLength + params.coreTailMm;

  // ---- rules -------------------------------------------------------------
  if (params.pitchMm < whip - 1e-9) {
    diagnostics.push({
      severity: 'error',
      code: 'whip-pitch-impossible',
      message: `The coils would be ${params.pitchMm.toFixed(2)} mm apart, but the whipping wire is ${whip.toFixed(2)} mm thick — the coils would have to run into each other.`,
      fix: `Use a pitch of at least ${whip.toFixed(2)} mm.`
    });
  } else if (params.pitchMm < 1.05 * whip) {
    diagnostics.push({
      severity: 'warning',
      code: 'whip-pitch-tight',
      message: `The coils are ${params.pitchMm.toFixed(2)} mm apart on a ${whip.toFixed(2)} mm wire, so they are pressed hard against each other.`,
      fix: `Use a pitch of about ${(1.2 * whip).toFixed(2)} mm to let the coils lie side by side.`
    });
  }

  if (bendFactor < BEND_ERROR_FACTOR - 1e-9) {
    diagnostics.push({
      severity: 'error',
      code: 'whip-bend-impossible',
      message: `The whipping wire bends to ${bendRadius.toFixed(2)} mm (${bendFactor.toFixed(2)}× its diameter) around the Ø${params.coreWireMm.toFixed(2)} mm core — tighter than the wire is thick, so it would kink.`,
      fix: `Use a thicker core, a thinner whipping wire or a larger pitch.`
    });
  } else if (bendFactor < BEND_WARN_FACTOR - 1e-9) {
    diagnostics.push({
      severity: 'warning',
      code: 'whip-bend-tight',
      message: `The whipping wire bends to ${bendRadius.toFixed(2)} mm (${bendFactor.toFixed(2)}× its diameter) around the core. Below about ${BEND_WARN_FACTOR.toFixed(1)}× its diameter the bend is tight and may kink.`,
      fix: `Use a thicker core or a thinner whipping wire.`
    });
  } else if (bendFactor < params.bendFactor - 1e-9) {
    diagnostics.push({
      severity: 'info',
      code: 'whip-bend-below-target',
      message: `The whipping wire bends to ${bendRadius.toFixed(2)} mm (${bendFactor.toFixed(2)}× its diameter) around the core — enough for soft copper, but below the ${params.bendFactor.toFixed(1)}× target.`,
      fix: `Use a thicker core or a thinner whipping wire for the full ${params.bendFactor.toFixed(1)}× bend.`
    });
  }

  if (params.turns > 0 && params.turns < 3) {
    diagnostics.push({
      severity: 'warning',
      code: 'whip-too-few-turns',
      message: `${params.turns} coil${params.turns === 1 ? '' : 's'} will not hold a bundle together.`,
      fix: 'Use at least three coils.'
    });
  }

  // ---- geometry ----------------------------------------------------------
  const strands: SolvedStrand[] = [];
  const crossings: SolvedCrossing[] = [];

  const corePath = makePath([
    line({ x: coreFrom, y: 0, z: 0 }, { x: coreTo, y: 0, z: 0 })
  ]);
  strands.push({
    id: `${idPrefix}_core_0`,
    role: 'base',
    index: 0,
    wireDiameterMm: params.coreWireMm,
    lengthMm: corePath.lengthMm,
    path: corePath
  });

  const elements = [];
  const steps = Math.max(8, Math.min(4000, Math.ceil(params.turns * 32)));
  const points: Vec3[] = [];
  for (let step = 0; step <= steps; step++) {
    const x = (whippedLength * step) / steps;
    points.push(helixPoint(x, radius, 0, rate));
  }
  // The tails leave the coil along its tangent, so the wire does not kink.
  const tangentAt = (index: number): Vec3 => {
    const a = points[Math.max(0, Math.min(points.length - 2, index))];
    const b = points[Math.max(1, Math.min(points.length - 1, index + 1))];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    return { x: dx / len, y: dy / len, z: dz / len };
  };
  const start = points[0];
  const end = points[points.length - 1];
  const startTangent = tangentAt(0);
  const endTangent = tangentAt(points.length - 2);
  const leadIn: Vec3 = {
    x: start.x - startTangent.x * params.tailMm,
    y: start.y - startTangent.y * params.tailMm,
    z: start.z - startTangent.z * params.tailMm
  };
  const leadOut: Vec3 = {
    x: end.x + endTangent.x * params.tailMm,
    y: end.y + endTangent.y * params.tailMm,
    z: end.z + endTangent.z * params.tailMm
  };
  if (params.tailMm > 0) elements.push(line(leadIn, start));
  for (let i = 1; i < points.length; i++) elements.push(line(points[i - 1], points[i]));
  if (params.tailMm > 0) elements.push(line(end, leadOut));

  const whipPath: Path3D = makePath(elements);
  strands.push({
    id: `${idPrefix}_whip_0`,
    role: 'weft',
    index: 0,
    wireDiameterMm: whip,
    lengthMm: whipPath.lengthMm,
    path: whipPath
  });

  return {
    technique: 'whip',
    strands,
    crossings,
    diagnostics,
    baseGapMm: 0,
    transitionGapMm: 0,
    actualHeightMm: coilDiameter,
    pickSpacingMm: params.pitchMm,
    transitionRadiusMm: bendRadius,
    transitionBendFactor: bendFactor,
    clearance: clearanceReport({
      baseWireMm: params.coreWireMm,
      weaveWireMm: whip,
      bendFactor: params.bendFactor,
      clearanceMm: clearance
    }),
    coilRadiusMm: radius,
    coilDiameterMm: coilDiameter,
    pitchMm: params.pitchMm,
    turns: params.turns,
    whippedLengthMm: whippedLength,
    whipLengthMm: whipPath.lengthMm
  };
}
