/**
 * Clearance and bend-radius rules for woven wire.
 *
 * The weaving wire has to dive from the top of one base wire to the bottom of
 * the next. It touches each base wire directly above or below the base wire's
 * axis, so the dive is a reverse curve made of two equal circular arcs that
 * run inside the gap between the two base wires.
 *
 * Let
 *   h = (baseDia + weaveDia) / 2   — contact offset (centre to centre)
 *   S = baseDia + clearGap         — centre-to-centre distance of the pair
 *
 * The two arcs of radius R have to meet tangentially, which gives
 *
 *   R = (S² + 4h²) / (8h)
 *
 * and each arc sweeps
 *
 *   θ = 2·atan(2h / S)
 *
 * A soft-annealed copper wire should not be bent tighter than about twice its
 * own diameter or it kinks. Solving the radius equation for the gap gives the
 * distance the base wires must open up to so that the dive stays smooth.
 */

/** Below this multiple of the wire diameter the bend is impossible. */
export const BEND_ERROR_FACTOR = 1.0;
/** Below this multiple of the wire diameter the bend is tight and warned about. */
export const BEND_WARN_FACTOR = 1.5;
/** Default target multiple of the wire diameter for a comfortable bend. */
export const BEND_TARGET_FACTOR = 2.0;

export interface WireClearanceOptions {
  /** Diameter of the base (foundation) wire, mm. */
  baseWireMm: number;
  /** Diameter of the weaving wire, mm. */
  weaveWireMm: number;
  /** Target bend radius as a multiple of the weaving wire diameter. */
  bendFactor: number;
  /** Extra clearance between touching wires, mm. */
  clearanceMm: number;
}

export const DEFAULT_CLEARANCE_OPTIONS: WireClearanceOptions = {
  baseWireMm: 1,
  weaveWireMm: 0.8,
  bendFactor: BEND_TARGET_FACTOR,
  clearanceMm: 0.05
};

/** Vertical offset of the weaving wire from the base wire axis at a crossing. */
export function contactOffset(options: WireClearanceOptions): number {
  return (options.baseWireMm + options.weaveWireMm) / 2;
}

/** The smallest clear gap that lets the weaving wire body pass between two base wires. */
export function minimumClearGap(options: WireClearanceOptions): number {
  return options.weaveWireMm + options.clearanceMm;
}

/** Centre-to-centre distance of two base wires with the smallest usable gap. */
export function minimumCentreDistance(options: WireClearanceOptions): number {
  return options.baseWireMm + minimumClearGap(options);
}

/**
 * Centre-to-centre distance the pair of base wires needs so that the dive
 * reaches the target bend radius.
 */
export function requiredCentreDistance(options: WireClearanceOptions): number {
  const h = contactOffset(options);
  const bendLimit = options.bendFactor * options.weaveWireMm;
  const bendDistance = Math.sqrt(Math.max(0, 8 * h * bendLimit - 4 * h * h));
  return Math.max(minimumCentreDistance(options), bendDistance);
}

/**
 * The clear gap the base wires must reach at a transition so that the dive
 * has the target bend radius.
 */
export function requiredClearGap(options: WireClearanceOptions): number {
  return requiredCentreDistance(options) - options.baseWireMm;
}

/** Bend radius of the diving weaving wire between two base wires. */
export function transitionRadius(centreDistanceMm: number, options: WireClearanceOptions): number {
  const h = contactOffset(options);
  if (centreDistanceMm <= 0) return h;
  return (centreDistanceMm * centreDistanceMm + 4 * h * h) / (8 * h);
}

/** Half-angle of the reverse curve used for a transition, radians. */
export function transitionSweepAngle(centreDistanceMm: number, options: WireClearanceOptions): number {
  const h = contactOffset(options);
  if (centreDistanceMm <= 0) return Math.PI;
  return 2 * Math.atan2(2 * h, centreDistanceMm);
}

/** Bend radius expressed as a multiple of a wire diameter. */
export function bendFactorOf(radiusMm: number, wireDiameterMm: number): number {
  if (wireDiameterMm <= 0) return Number.POSITIVE_INFINITY;
  return radiusMm / wireDiameterMm;
}

/**
 * Radius of the turn the weaving wire makes when it is tied around an edge
 * base wire. The wire hugs the base wire, so the radius is fixed by the two
 * diameters.
 */
export function edgeWrapRadius(options: WireClearanceOptions): number {
  return contactOffset(options);
}

/** Diagnostics for a proposed wire combination. */
export interface ClearanceReport {
  /** Distance from a base wire axis to the weaving wire axis at a crossing. */
  contactOffsetMm: number;
  /** Smallest clear gap the weaving wire body needs. */
  minimumClearGapMm: number;
  /** Clear gap the base wires must reach at a transition. */
  requiredClearGapMm: number;
  /** Smallest usable centre-to-centre distance of two base wires. */
  minimumCentreDistanceMm: number;
  /** Centre-to-centre distance needed for the target bend radius. */
  requiredCentreDistanceMm: number;
  /** Target bend radius of the weaving wire. */
  targetRadiusMm: number;
  /** Bend radius below which the wire would kink. */
  errorRadiusMm: number;
  /** Bend radius below which the bend is considered tight. */
  warnRadiusMm: number;
  /** Radius of the tie-off turn around an edge base wire. */
  edgeWrapRadiusMm: number;
  /** Edge tie-off radius as a multiple of the weaving wire diameter. */
  edgeWrapFactor: number;
  /** True when the edge tie-off bends the weaving wire tighter than the warning limit. */
  kinkRisk: boolean;
}

export function clearanceReport(options: WireClearanceOptions): ClearanceReport {
  const wrapRadius = edgeWrapRadius(options);
  const wrapFactor = bendFactorOf(wrapRadius, options.weaveWireMm);
  return {
    contactOffsetMm: contactOffset(options),
    minimumClearGapMm: minimumClearGap(options),
    requiredClearGapMm: requiredClearGap(options),
    minimumCentreDistanceMm: minimumCentreDistance(options),
    requiredCentreDistanceMm: requiredCentreDistance(options),
    targetRadiusMm: options.bendFactor * options.weaveWireMm,
    errorRadiusMm: BEND_ERROR_FACTOR * options.weaveWireMm,
    warnRadiusMm: BEND_WARN_FACTOR * options.weaveWireMm,
    edgeWrapRadiusMm: wrapRadius,
    edgeWrapFactor: wrapFactor,
    kinkRisk: wrapFactor < BEND_WARN_FACTOR
  };
}
