import type { CellState, InterlaceMatrix } from '../matrix/types';
import { cellAt } from '../matrix/types';
import { checkMatrix, type WeaveDiagnostic, type WeaveRuleOptions } from '../matrix/rules';
import type { WeaveTechnique } from '../techniques';
import type { ShapeWeaveMode } from '../techniques';
import {
  bendFactorOf,
  BEND_ERROR_FACTOR,
  BEND_WARN_FACTOR,
  clearanceReport,
  contactOffset,
  DEFAULT_CLEARANCE_OPTIONS,
  minimumClearGap,
  requiredClearGap,
  transitionRadius,
  transitionSweepAngle,
  type ClearanceReport,
  type WireClearanceOptions
} from './clearance';
import {
  arc,
  arcEnd,
  line,
  makePath,
  type Path3D,
  type PathElement3D,
  type Vec3
} from './path3d';

export interface WeaveGeometryParams {
  /** Length of the panel along X — the direction the picks advance. */
  widthMm: number;
  /** Target band width along Y — the base wires are stacked across it. */
  heightMm: number;
  /** Number of base wires (warp ends). Optional — the matrix is authoritative. */
  endCount?: number;
  /** Number of picks (weaving wires). Optional — the matrix is authoritative. */
  pickCount?: number;
  /** Diameter of the base (foundation) wire, mm. */
  baseWireMm: number;
  /** Diameter of the weaving wire, mm. */
  weaveWireMm: number;
  /** Target minimum bend radius as a multiple of the weaving wire diameter. */
  bendFactor: number;
  /** Extra clearance between touching wires, mm. */
  clearanceMm: number;
  /** Length of the free tail left at each end of the weaving wire, mm. */
  tailMm: number;
  /**
   * Allow the base wires to bow apart where the weaving wire dives between
   * them. When false the band keeps its exact height and the dive has to fit
   * the gap as it is.
   */
  allowBow?: boolean;
}

export interface SolvedStrand {
  id: string;
  role: 'base' | 'weft';
  /** Index within its role (base wire number / pick number). */
  index: number;
  wireDiameterMm: number;
  lengthMm: number;
  path: Path3D;
  /** True when the maker shaped this wire by hand in 3D. */
  handShaped?: boolean;
}

export interface SolvedCrossing {
  id: string;
  pickIndex: number;
  endIndex: number;
  xMm: number;
  yMm: number;
  /** Height of the weaving wire centre at the crossing. */
  zMm: number;
  /** True when the base wire passes above the weaving wire. */
  warpOver: boolean;
}

export interface SolvedWeave {
  /** Which technique was solved; a woven panel when it is not set. */
  technique?: WeaveTechnique;
  strands: SolvedStrand[];
  crossings: SolvedCrossing[];
  diagnostics: WeaveDiagnostic[];
  /** Clear gap between base wires away from the transitions. */
  baseGapMm: number;
  /** Clear gap reached where the weaving wire dives between base wires. */
  transitionGapMm: number;
  /** Widest the band gets, including the openings at the transitions. */
  actualHeightMm: number;
  /** Distance between two neighbouring picks. */
  pickSpacingMm: number;
  /** Bend radius the weaving wire achieves in the transition gap. */
  transitionRadiusMm: number;
  /** Bend radius as a multiple of the weaving wire diameter. */
  transitionBendFactor: number;
  clearance: ClearanceReport;
  /** Twisted cord: radius of the helix the strands follow. */
  helixRadiusMm?: number;
  /** Twisted cord: diameter of the finished cord. */
  cordDiameterMm?: number;
  /** Twisted cord: axial length of one full turn of the lay. */
  layLengthMm?: number;
  /** Twisted cord: the lay angle against the axis, in degrees. */
  layAngleDeg?: number;
  /** Twisted cord: length of one strand, tails included. */
  strandLengthMm?: number;
  /** Whip-stitch: radius of the coil. */
  coilRadiusMm?: number;
  /** Whip-stitch: diameter of the coil over the wire. */
  coilDiameterMm?: number;
  /** Whip-stitch: axial distance between two coils. */
  coilPitchMm?: number;
  /** Whip-stitch: number of coils. */
  turns?: number;
  /** Whip-stitch: length of the whipped section. */
  whippedLengthMm?: number;
  /** Shape weave: the length of the outline the base wires are bent into. */
  outlineLengthMm?: number;
  /** Shape weave: distance between two neighbouring weaving wires along the outline. */
  stationPitchMm?: number;
  /** Shape weave: height of the stack of base wires. */
  stackHeightMm?: number;
  /** Shape weave: width of the bundle across the nested rings. */
  bundleWidthMm?: number;
  /** Shape weave: how the weaving wire crosses the base wires. */
  shapeMode?: ShapeWeaveMode;
  /** Shape weave: the stations along the outline, for the markers on the canvas. */
  stations?: ShapeStation[];
  fillLongExtentMm?: number;
  fillShortExtentMm?: number;
}

/**
 * A station of a shape weave: a place along the outline where a weaving wire
 * may cross the stack of base wires.
 */
export interface ShapeStation {
  /** The station number in the recipe. */
  index: number;
  /** True when a weaving wire is woven at this station. */
  enabled: boolean;
  /** The place along the outline, in millimetres from its start. */
  arcLengthMm: number;
  /** The point on the outline, in the outline's plane. */
  point: { x: number; y: number };
  /** The outward normal of the outline there. */
  normal: { x: number; y: number };
}

export interface WeaveDisplacement {
  /** Constant sideways offset of a base wire, mm (dragging a whole base wire). */
  offsets?: Record<number, number>;
  /** Local bumps that pull a base wire sideways (dragging a crossing). */
  bumps?: { end: number; xMm: number; dyMm: number; halfWidthMm: number }[];
}

export interface SolveOptions {
  rules?: WeaveRuleOptions;
  /** Prefix for generated strand and crossing ids. */
  idPrefix?: string;
  /** Hand-made displacements of the base wires. */
  displacement?: WeaveDisplacement;
}

const EPS = 1e-9;

function clearanceOptionsFrom(params: WeaveGeometryParams): WireClearanceOptions {
  return {
    baseWireMm: params.baseWireMm,
    weaveWireMm: params.weaveWireMm,
    bendFactor: params.bendFactor,
    clearanceMm: params.clearanceMm
  };
}

/** Smooth 0→1 ramp used for the opening of a base wire pair. */
function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export function solveWeave(
  matrix: InterlaceMatrix,
  params: WeaveGeometryParams,
  options: SolveOptions = {}
): SolvedWeave {
  const diagnostics: WeaveDiagnostic[] = [];
  const clearance = clearanceReport(clearanceOptionsFrom(params));
  const h = contactOffset(clearanceOptionsFrom(params));
  const minGap = minimumClearGap(clearanceOptionsFrom(params));
  const bendGap = requiredClearGap(clearanceOptionsFrom(params));
  const allowBow = params.allowBow !== false;

  const endCount = matrix.endCount;
  const pickCount = matrix.pickCount;

  if (endCount < 1) throw new Error('A weave needs at least one base wire');
  if (pickCount < 1) throw new Error('A weave needs at least one pick');
  if (!(params.widthMm > 0)) throw new Error('Weave width must be positive');
  if (!(params.baseWireMm > 0) || !(params.weaveWireMm > 0)) throw new Error('Wire diameters must be positive');

  // ---- picks ------------------------------------------------------------
  const pickSpacing = params.widthMm / pickCount;
  if (pickSpacing < minGap - EPS) {
    diagnostics.push({
      severity: 'error',
      code: 'picks-too-close',
      message: `The picks are ${pickSpacing.toFixed(3)} mm apart but the weaving wire is ${params.weaveWireMm.toFixed(3)} mm thick. They would touch.`,
      fix: `Use at most ${Math.floor(params.widthMm / minGap)} picks over ${params.widthMm.toFixed(1)} mm.`
    });
  } else if (pickSpacing > minGap + params.weaveWireMm) {
    diagnostics.push({
      severity: 'info',
      code: 'picks-loose',
      message: `The picks are ${pickSpacing.toFixed(3)} mm apart — the weaving wire only needs ${minGap.toFixed(3)} mm, so the panel is loose rather than beaten up.`,
      fix: `Use a panel width of ${(pickCount * minGap).toFixed(2)} mm for a tight weave.`
    });
  }

  // ---- base wires -------------------------------------------------------
  // The base wires themselves must fit into the requested band.
  const wireStack = (endCount - 1) * params.baseWireMm;
  let baseGap = minGap;
  if (params.heightMm > 0 && endCount > 1) {
    baseGap = (params.heightMm - wireStack) / (endCount - 1);
  }
  if (params.heightMm > 0 && baseGap < -EPS) {
    diagnostics.push({
      severity: 'error',
      code: 'band-too-narrow',
      message: `The band is ${params.heightMm.toFixed(2)} mm tall but ${endCount} base wires of ${params.baseWireMm.toFixed(2)} mm already need ${(wireStack + params.baseWireMm).toFixed(2)} mm.`,
      fix: `Make the band at least ${(wireStack + params.baseWireMm).toFixed(2)} mm tall, or use fewer base wires.`
    });
    baseGap = 0;
  }
  if (baseGap < minGap - EPS) {
    if (allowBow) {
      diagnostics.push({
        severity: 'info',
        code: 'base-wires-touch',
        message: `The base wires rest against each other and open up to ${bendGap.toFixed(3)} mm where the weaving wire dives between them.`,
        fix: `Ask for a band of at least ${((endCount - 1) * (params.baseWireMm + bendGap)).toFixed(2)} mm to keep a gap between the base wires.`
      });
    } else {
      diagnostics.push({
        severity: 'error',
        code: 'weft-cannot-pass',
        message: `Only ${baseGap.toFixed(3)} mm is left between the base wires, but the ${params.weaveWireMm.toFixed(3)} mm weaving wire needs ${minGap.toFixed(3)} mm to pass.`,
        fix: `The band must be at least ${((endCount - 1) * (params.baseWireMm + minGap)).toFixed(2)} mm tall, or let the base wires bow apart.`
      });
    }
    baseGap = Math.max(0, baseGap);
  }

  // ---- transitions ------------------------------------------------------
  let transitionGap: number;
  if (allowBow) {
    transitionGap = Math.max(baseGap, bendGap);
    if (transitionGap > baseGap + EPS) {
      const bowedHeight = (endCount - 1) * (params.baseWireMm + transitionGap) + params.baseWireMm;
      const requested = params.heightMm;
      const severity = requested > 0 && bowedHeight > requested * 1.25 ? 'warning' : 'info';
      diagnostics.push({
        severity,
        code: 'base-wires-open',
        message: `The base wires open to ${transitionGap.toFixed(3)} mm where the weaving wire dives between them, so the finished band is ${bowedHeight.toFixed(2)} mm tall.`,
        fix: `Ask for a band of ${bowedHeight.toFixed(2)} mm to keep the base wires straight.`
      });
    }
  } else {
    transitionGap = baseGap;
  }

  const centreDistance = params.baseWireMm + transitionGap;
  const radius = transitionRadius(centreDistance, clearanceOptionsFrom(params));
  const bendFactor = bendFactorOf(radius, params.weaveWireMm);
  if (!allowBow) {
    if (bendFactor < BEND_ERROR_FACTOR - EPS) {
      diagnostics.push({
        severity: 'error',
        code: 'bend-impossible',
        message: `With only ${transitionGap.toFixed(3)} mm between the base wires the weaving wire would have to bend to a ${bendFactor.toFixed(2)}× radius — tighter than the wire is thick, so it would kink.`,
        fix: `Open the gap to at least ${bendGap.toFixed(3)} mm, use a thinner weaving wire, or let the base wires bow apart.`
      });
    } else if (bendFactor < BEND_WARN_FACTOR - EPS) {
      diagnostics.push({
        severity: 'warning',
        code: 'bend-tight',
        message: `The weaving wire bends to a ${bendFactor.toFixed(2)}× radius between the base wires. Below about ${BEND_WARN_FACTOR.toFixed(1)}× its diameter the bend is tight and may kink.`,
        fix: `Open the gap to at least ${bendGap.toFixed(3)} mm for a comfortable ${params.bendFactor.toFixed(1)}× bend.`
      });
    } else if (bendFactor < params.bendFactor - EPS) {
      diagnostics.push({
        severity: 'info',
        code: 'bend-below-target',
        message: `The weaving wire bends to a ${bendFactor.toFixed(2)}× radius here — enough for soft copper, but below the ${params.bendFactor.toFixed(1)}× target.`,
        fix: `Open the gap to at least ${bendGap.toFixed(3)} mm for the full ${params.bendFactor.toFixed(1)}× bend.`
      });
    }
  }
  if (clearance.kinkRisk) {
    const severity = clearance.edgeWrapFactor < BEND_ERROR_FACTOR ? 'error' : 'warning';
    diagnostics.push({
      severity,
      code: severity === 'error' ? 'edge-wrap-impossible' : 'edge-wrap-tight',
      message: `The tie-off turn around the edge base wire bends the weaving wire to a ${clearance.edgeWrapFactor.toFixed(2)}× radius. Copper kinks below about ${BEND_WARN_FACTOR.toFixed(1)}× its diameter.`,
      fix: `Use a base wire of at least ${((2 * BEND_WARN_FACTOR - 1) * params.weaveWireMm).toFixed(2)} mm, or a thinner weaving wire.`
    });
  }
  if (options.rules) diagnostics.push(...checkMatrix(matrix, options.rules));

  const pickX = (pick: number) => (pick + 0.5) * pickSpacing;

  // Which gaps need to open for the weaving wire to dive through them.
  const transitionPicks: number[][] = [];
  for (let gap = 0; gap < Math.max(0, endCount - 1); gap++) {
    const picks: number[] = [];
    for (let pick = 0; pick < pickCount; pick++) {
      if (cellAt(matrix, pick, gap) !== cellAt(matrix, pick, gap + 1)) picks.push(pick);
    }
    transitionPicks.push(picks);
  }

  // Each pick owns a lane across the panel. A base wire pair has to be open
  // for the whole lane of a pick where the weaving wire dives between them,
  // and the opening blends out over a margin. When every pick dives in a gap
  // (plain weave) the opening covers the whole panel and the base wires stay
  // parallel — only further apart. When only some picks dive (twill) the
  // base wires ripple.
  const laneHalf = pickSpacing / 2;
  const margin = Math.max(laneHalf, transitionRadius(centreDistance, clearanceOptionsFrom(params)));

  const coverageAt = (picks: number[], x: number): number => {
    let best = 0;
    for (const pick of picks) {
      const d = Math.abs(x - pickX(pick));
      if (d <= laneHalf) return 1;
      const t = Math.max(0, Math.min(1, (laneHalf + margin - d) / margin));
      const value = smoothstep(t);
      if (value > best) best = value;
    }
    return best;
  };

  const gapAt = (gap: number, x: number): number => {
    const coverage = coverageAt(transitionPicks[gap] ?? [], x);
    return baseGap + (transitionGap - baseGap) * coverage;
  };

  /** Y of the base wire axis. */
  const baseY = (end: number, x: number): number => {
    let y = 0;
    for (let gap = 0; gap < end; gap++) y += params.baseWireMm + gapAt(gap, x);
    y += options.displacement?.offsets?.[end] ?? 0;
    for (const bump of options.displacement?.bumps ?? []) {
      if (bump.end !== end) continue;
      const d = Math.abs(x - bump.xMm);
      if (d >= bump.halfWidthMm) continue;
      const t = 1 - d / bump.halfWidthMm;
      y += bump.dyMm * t * t * (3 - 2 * t);
    }
    return y;
  };

  function sampleXs(): number[] {
    const set = new Set<number>();
    set.add(0);
    set.add(params.widthMm);
    for (let pick = 0; pick < pickCount; pick++) {
      set.add(pickX(pick));
      set.add(pickX(pick) - laneHalf);
      set.add(pickX(pick) + laneHalf);
    }
    for (const picks of transitionPicks) {
      for (const pick of picks) {
        const centre = pickX(pick);
        for (const factor of [0.25, 0.5, 0.75, 1]) {
          for (const sign of [-1, 1]) {
            const x = centre + sign * (laneHalf + margin * factor);
            if (x >= 0 && x <= params.widthMm) set.add(x);
          }
        }
      }
    }
    return [...set].sort((a, b) => a - b);
  }

  const actualHeight = (): number => {
    let max = 0;
    for (const x of sampleXs()) {
      const y = baseY(endCount - 1, x) + params.baseWireMm;
      if (y > max) max = y;
    }
    return max;
  };

  const idPrefix = options.idPrefix ?? 'wv';
  const strands: SolvedStrand[] = [];
  const crossings: SolvedCrossing[] = [];

  // ---- base wires -------------------------------------------------------
  const xs = sampleXs();
  for (let end = 0; end < endCount; end++) {
    const points: Vec3[] = xs.map((x) => ({ x, y: baseY(end, x), z: 0 }));
    const simplified = simplifyPolyline(points);
    const elements: PathElement3D[] = [];
    for (let i = 1; i < simplified.length; i++) elements.push(line(simplified[i - 1], simplified[i]));
    const path = makePath(elements);
    strands.push({
      id: `${idPrefix}_base_${end}`,
      role: 'base',
      index: end,
      wireDiameterMm: params.baseWireMm,
      lengthMm: path.lengthMm,
      path
    });
  }

  // ---- weaving wires ----------------------------------------------------
  for (let pick = 0; pick < pickCount; pick++) {
    const x = pickX(pick);
    const states: CellState[] = [];
    for (let end = 0; end < endCount; end++) states.push(cellAt(matrix, pick, end));
    const heights = states.map((state) => (state === 'U' ? -h : h));
    const ys = states.map((_, end) => baseY(end, x));

    const elements: PathElement3D[] = [];

    // leading tie-off around the first base wire
    const lead = edgeWrap(x, ys[0], heights[0], h, -1, params.tailMm, pickSpacing, params.weaveWireMm);
    elements.push(...lead);

    let cursor: Vec3 = { x, y: ys[0], z: heights[0] };
    for (let end = 0; end + 1 < endCount; end++) {
      const from: Vec3 = { x, y: ys[end], z: heights[end] };
      const to: Vec3 = { x, y: ys[end + 1], z: heights[end + 1] };
      if (Math.abs(to.z - from.z) < EPS) {
        elements.push(line(cursor, to));
      } else {
        const centreDistance = ys[end + 1] - ys[end];
        elements.push(...diveTransition(x, from, to, centreDistance, h));
      }
      cursor = to;
    }

    // trailing tie-off around the last base wire
    const last = endCount - 1;
    const tailWrap = edgeWrap(x, ys[last], heights[last], h, 1, params.tailMm, pickSpacing, params.weaveWireMm);
    elements.push(...tailWrap);

    const path = makePath(elements);
    strands.push({
      id: `${idPrefix}_weft_${pick}`,
      role: 'weft',
      index: pick,
      wireDiameterMm: params.weaveWireMm,
      lengthMm: path.lengthMm,
      path
    });

    for (let end = 0; end < endCount; end++) {
      crossings.push({
        id: `${idPrefix}_x_${pick}_${end}`,
        pickIndex: pick,
        endIndex: end,
        xMm: x,
        yMm: ys[end],
        zMm: heights[end],
        warpOver: states[end] === 'U'
      });
    }
  }

  return {
    strands,
    crossings,
    diagnostics,
    baseGapMm: baseGap,
    transitionGapMm: transitionGap,
    actualHeightMm: actualHeight(),
    pickSpacingMm: pickSpacing,
    transitionRadiusMm: radius,
    transitionBendFactor: bendFactor,
    clearance
  };
}

function elementEnd(element: PathElement3D): Vec3 {
  return element.kind === 'line' ? element.to : arcEnd(element);
}

/**
 * The reverse curve the weaving wire follows when it dives between two base
 * wires: two tangent arcs of equal radius. The radius follows from the
 * centre-to-centre distance of the two base wires, so the curve leaves the
 * first wire tangentially and arrives on the second one tangentially.
 *
 * The arcs live in the plane of the pick (constant X), which is how a
 * weaving wire actually travels between two neighbouring base wires.
 */
export function diveTransition(x: number, from: Vec3, to: Vec3, centreDistance: number, h: number): PathElement3D[] {
  const dz = to.z - from.z;
  if (Math.abs(dz) < EPS) return [line(from, to)];
  const distance = Math.max(centreDistance, EPS);
  const radius = (distance * distance + 4 * h * h) / (8 * h);
  const phi = Math.atan2(radius - h, distance / 2);
  const sweep = Math.PI / 2 - phi;
  const normal: Vec3 = { x: 1, y: 0, z: 0 };
  const basisU: Vec3 = { x: 0, y: 1, z: 0 };
  if (dz < 0) {
    // diving down: the first arc curves down, the second curves back up
    const first = arc({ x, y: from.y, z: from.z - radius }, normal, basisU, radius, Math.PI / 2, -sweep);
    const second = arc({ x, y: to.y, z: to.z + radius }, normal, basisU, radius, phi - Math.PI, sweep);
    return [first, second];
  }
  // rising: mirrored the other way round
  const first = arc({ x, y: from.y, z: from.z + radius }, normal, basisU, radius, -Math.PI / 2, sweep);
  const second = arc({ x, y: to.y, z: to.z - radius }, normal, basisU, radius, Math.PI - phi, -sweep);
  return [first, second];
}

/**
 * The tie-off at the edge of the panel: the weaving wire curls around the
 * edge base wire and leaves a free tail. It hugs the base wire, so the turn
 * radius is fixed by the two wire diameters.
 */
function edgeWrap(
  x: number,
  axisY: number,
  z: number,
  h: number,
  side: -1 | 1,
  tailMm: number,
  pickSpacing: number,
  weaveWireMm: number
): PathElement3D[] {
  const turns = 1.5;
  const steps = Math.max(12, Math.round(turns * 24));
  const advance = Math.min(1.5 * weaveWireMm, 0.75 * pickSpacing);
  const theta0 = z > 0 ? Math.PI / 2 : -Math.PI / 2;
  // The helix is walked backwards from the crossing so that the path arrives
  // at the crossing travelling in +Y, into the panel.
  const direction = (z > 0 ? 1 : -1) * -side;

  const points: Vec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const theta = theta0 + direction * 2 * Math.PI * turns * t;
    points.push({ x: x + side * advance * t, y: axisY + h * Math.cos(theta), z: h * Math.sin(theta) });
  }
  const end = points[points.length - 1];
  const tail: Vec3 = { x: end.x + side * tailMm, y: end.y, z: end.z };

  const elements: PathElement3D[] = [];
  const ordered = side === -1 ? [...points].reverse() : points;
  if (side === -1) elements.push(line(tail, ordered[0]));
  for (let i = 1; i < ordered.length; i++) elements.push(line(ordered[i - 1], ordered[i]));
  if (side === 1) elements.push(line(ordered[ordered.length - 1], tail));
  return elements;
}

/** Drop points that continue in a straight line. */
export function simplifyPolyline(points: Vec3[], tolerance = 1e-4): Vec3[] {
  if (points.length <= 2) return points.slice();
  const out: Vec3[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = out[out.length - 1];
    const b = points[i];
    const c = points[i + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abz = b.z - a.z;
    const acx = c.x - a.x;
    const acy = c.y - a.y;
    const acz = c.z - a.z;
    const abLen = Math.hypot(abx, aby, abz);
    const crossX = aby * acz - abz * acy;
    const crossY = abz * acx - abx * acz;
    const crossZ = abx * acy - aby * acx;
    const crossLen = Math.hypot(crossX, crossY, crossZ);
    if (abLen < EPS || crossLen / abLen > tolerance) out.push(b);
  }
  out.push(points[points.length - 1]);
  return out;
}

export { DEFAULT_CLEARANCE_OPTIONS };
