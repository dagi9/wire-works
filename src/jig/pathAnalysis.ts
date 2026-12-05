import type { ObjectId } from '../domain/ids';
import type { SketchObject } from '../domain/objects';
import { arcLengthMm, curvatureAt, pointAt, tangentAt, type Curve, type CurveSegment } from '../geometry/curves';
import { segmentEndpoints } from '../geometry/curveEdit';
import type { Vec2 } from '../math/vector';

/**
 * E25 — path analysis.
 *
 * The v1 jig generator samples a curve at a fixed spacing and puts a peg on
 * every sample. That is not what a maker needs: the peg board has to answer
 * *where the wire bends*, *where it wraps*, *where it ends* and *how tight
 * every bend is*. This module reads the drawn geometry and classifies it.
 *
 * The classification is geometric, not sampled: an arc is a bend with its
 * radius and its sweep, a closed path is a wrap, a straight is a run and the
 * free ends of a path are terminals with their tail length.
 */

/** What a piece of a wire path is. */
export type PathFeatureKind = 'run' | 'bend' | 'wrap' | 'terminal';

/** One classified piece of a wire path. */
export interface PathFeature {
  kind: PathFeatureKind;
  /** The curve the feature belongs to. */
  curveId: ObjectId;
  /** The position along the curve (0…1). */
  t: number;
  /** Where the feature is in document space (mm). */
  position: Vec2;
  /** The length of the feature (mm). */
  lengthMm: number;
  /** A bend: the radius of the bend (mm). */
  radiusMm?: number;
  /** A bend: the angle the wire sweeps through (degrees). */
  sweepDeg?: number;
  /** A bend: the signed sweep of the arc (radians) — the direction of the turn. */
  sweepRad?: number;
  /** A bend: the centre of the bend (mm) — where the peg that forms it goes. */
  bendCentre?: Vec2;
  /** A bend: the angle between the two runs that meet (degrees). */
  cornerAngleDeg?: number;
  /** A terminal: the straight tail before the free end (mm). */
  tailLengthMm?: number;
  /** The wire diameter of the curve (mm), when it carries one. */
  wireDiameterMm?: number;
  /** The direction of the wire at the feature. */
  direction?: Vec2;
  /** A corner: the direction of the wire after the corner. */
  outgoingDirection?: Vec2;
}

export interface PathAnalysisOptions {
  /** A change of direction below this (degrees) is not a corner. */
  cornerToleranceDeg?: number;
  /** A cubic whose tightest radius is below this (mm) is read as a bend. */
  bendRadiusThresholdMm?: number;
  /** The number of samples used to read the curvature of a cubic. */
  curvatureSamples?: number;
}

export interface PathAnalysis {
  /** Every classified feature, in path order. */
  features: PathFeature[];
  bends: PathFeature[];
  runs: PathFeature[];
  wraps: PathFeature[];
  terminals: PathFeature[];
  /** The summed length of the analysed path (mm). */
  totalLengthMm: number;
  /** The tightest bend radius of the path (mm), when the path has a bend. */
  minBendRadiusMm?: number;
  /** The curve ids of the analysed path, in order. */
  curveIds: ObjectId[];
}

const DEG = 180 / Math.PI;

function angleBetweenDeg(a: Vec2, b: Vec2): number {
  const lenA = Math.hypot(a.x, a.y);
  const lenB = Math.hypot(b.x, b.y);
  if (lenA === 0 || lenB === 0) return 0;
  const cos = Math.min(1, Math.max(-1, (a.x * b.x + a.y * b.y) / (lenA * lenB)));
  return Math.acos(cos) * DEG;
}

function curveOf(sketch: SketchObject, curveId: ObjectId): Curve | undefined {
  const record = sketch.curves[curveId];
  if (!record) return undefined;
  return { id: record.id, kind: record.kind, closed: record.closed, segment: record.segment };
}

function segmentLength(segment: CurveSegment): number {
  return arcLengthMm({ id: 'x', kind: segment.type === 'line' ? 'line' : segment.type === 'arc' ? 'arc' : 'cubic', closed: false, segment });
}

/**
 * Read one curve into its features.
 *
 * An arc is a bend with a known radius. A line is a run. A cubic is sampled
 * for its curvature: a tight cubic is a bend, a lazy one is a run. A closed
 * curve is a wrap — the wire returns to its start.
 */
function featuresOfCurve(
  sketch: SketchObject,
  curveId: ObjectId,
  options: Required<PathAnalysisOptions>
): PathFeature[] {
  const record = sketch.curves[curveId];
  if (!record) return [];
  const curve = curveOf(sketch, curveId)!;
  const lengthMm = arcLengthMm(curve);
  const wireDiameterMm = record.wireDiameterMm;

  if (record.closed) {
    const segment = record.segment;
    const radiusMm = segment.type === 'arc' ? segment.radiusMm : undefined;
    const sweepDeg = segment.type === 'arc' ? Math.abs(segment.sweepAngleRad) * DEG : undefined;
    const centre =
      segment.type === 'arc'
        ? segment.center
        : segment.type === 'line'
          ? { x: (segment.start.x + segment.end.x) / 2, y: (segment.start.y + segment.end.y) / 2 }
          : { x: (segment.p0.x + segment.p3.x) / 2, y: (segment.p0.y + segment.p3.y) / 2 };
    return [
      {
        kind: 'wrap',
        curveId,
        t: 0,
        position: centre,
        lengthMm,
        radiusMm,
        sweepDeg,
        wireDiameterMm
      }
    ];
  }

  const segment = record.segment;
  if (segment.type === 'arc') {
    const start = pointAt(curve, 0);
    return [
      {
        kind: 'bend',
        curveId,
        t: 0,
        position: start,
        lengthMm,
        radiusMm: segment.radiusMm,
        sweepDeg: Math.abs(segment.sweepAngleRad) * DEG,
        sweepRad: segment.sweepAngleRad,
        bendCentre: segment.center,
        wireDiameterMm,
        direction: tangentAt(curve, 0)
      }
    ];
  }

  if (segment.type === 'line') {
    const [start] = segmentEndpoints(segment);
    return [
      {
        kind: 'run',
        curveId,
        t: 0,
        position: start,
        lengthMm,
        wireDiameterMm,
        direction: tangentAt(curve, 0)
      }
    ];
  }

  // Cubic: read the curvature.
  let tightestRadius = Infinity;
  let tightestT = 0;
  let tightestSign = 1;
  let totalSweep = 0;
  let previousDirection: Vec2 | undefined;
  for (let i = 0; i <= options.curvatureSamples; i += 1) {
    const t = i / options.curvatureSamples;
    const signedCurvature = curvatureAt(curve, t);
    const curvature = Math.abs(signedCurvature);
    if (curvature > 1e-9) {
      const radius = 1 / curvature;
      if (radius < tightestRadius) {
        tightestRadius = radius;
        tightestT = t;
        tightestSign = signedCurvature < 0 ? -1 : 1;
      }
    }
    const direction = tangentAt(curve, t);
    if (previousDirection) totalSweep += angleBetweenDeg(previousDirection, direction);
    previousDirection = direction;
  }

  if (tightestRadius < options.bendRadiusThresholdMm) {
    const position = pointAt(curve, tightestT);
    const direction = tangentAt(curve, tightestT);
    return [
      {
        kind: 'bend',
        curveId,
        t: tightestT,
        position,
        lengthMm,
        radiusMm: tightestRadius,
        sweepDeg: totalSweep,
        // The centre of the curvature: the normal to the tangent, towards the
        // inside of the turn.
        bendCentre: {
          x: position.x - direction.y * tightestRadius * tightestSign,
          y: position.y + direction.x * tightestRadius * tightestSign
        },
        wireDiameterMm,
        direction
      }
    ];
  }
  const [start] = segmentEndpoints(segment);
  return [
    {
      kind: 'run',
      curveId,
      t: 0,
      position: start,
      lengthMm,
      wireDiameterMm,
      direction: tangentAt(curve, 0)
    }
  ];
}

/**
 * Analyse the wire paths of a sketch.
 *
 * The result is deterministic: the same sketch always gives the same
 * features in the same order.
 */
export function analysePath(sketch: SketchObject, options: PathAnalysisOptions = {}): PathAnalysis {
  const resolved: Required<PathAnalysisOptions> = {
    cornerToleranceDeg: options.cornerToleranceDeg ?? 5,
    bendRadiusThresholdMm: options.bendRadiusThresholdMm ?? 20,
    curvatureSamples: options.curvatureSamples ?? 24
  };

  const features: PathFeature[] = [];
  let totalLengthMm = 0;
  for (const curveId of sketch.curveIds) {
    const curve = curveOf(sketch, curveId);
    if (!curve) continue;
    totalLengthMm += arcLengthMm(curve);
    features.push(...featuresOfCurve(sketch, curveId, resolved));
  }

  // Corners: where the direction changes between two curves of the path.
  const corners: PathFeature[] = [];
  for (let i = 0; i < sketch.curveIds.length - 1; i += 1) {
    const current = curveOf(sketch, sketch.curveIds[i]);
    const next = curveOf(sketch, sketch.curveIds[i + 1]);
    if (!current || !next) continue;
    if (current.closed || next.closed) continue;
    const currentEnd = tangentAt(current, 1);
    const nextStart = tangentAt(next, 0);
    const cornerAngleDeg = angleBetweenDeg(currentEnd, nextStart);
    if (cornerAngleDeg <= resolved.cornerToleranceDeg) continue;
    const position = pointAt(current, 1);
    corners.push({
      kind: 'bend',
      curveId: current.id,
      t: 1,
      position,
      lengthMm: 0,
      cornerAngleDeg,
      wireDiameterMm: current ? sketch.curves[current.id]?.wireDiameterMm : undefined,
      direction: currentEnd,
      outgoingDirection: nextStart
    });
  }
  features.push(...corners);

  // Terminals: the free ends of the path, with the straight tail before them.
  const terminals: PathFeature[] = [];
  const first = sketch.curveIds[0];
  const last = sketch.curveIds[sketch.curveIds.length - 1];
  if (first) {
    const curve = curveOf(sketch, first);
    if (curve && !curve.closed) {
      terminals.push({
        kind: 'terminal',
        curveId: first,
        t: 0,
        position: pointAt(curve, 0),
        lengthMm: 0,
        tailLengthMm: segmentLength(curve.segment),
        wireDiameterMm: sketch.curves[first]?.wireDiameterMm,
        direction: tangentAt(curve, 0)
      });
    }
  }
  if (last && last !== first) {
    const curve = curveOf(sketch, last);
    if (curve && !curve.closed) {
      terminals.push({
        kind: 'terminal',
        curveId: last,
        t: 1,
        position: pointAt(curve, 1),
        lengthMm: 0,
        tailLengthMm: segmentLength(curve.segment),
        wireDiameterMm: sketch.curves[last]?.wireDiameterMm,
        direction: tangentAt(curve, 1)
      });
    }
  }
  features.push(...terminals);

  const bends = features.filter((feature) => feature.kind === 'bend');
  const radii = bends.map((feature) => feature.radiusMm).filter((radius): radius is number => radius !== undefined && radius > 0);

  return {
    features,
    bends,
    runs: features.filter((feature) => feature.kind === 'run'),
    wraps: features.filter((feature) => feature.kind === 'wrap'),
    terminals,
    totalLengthMm,
    minBendRadiusMm: radii.length > 0 ? Math.min(...radii) : undefined,
    curveIds: [...sketch.curveIds]
  };
}
