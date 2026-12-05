import type { Curve, CurveSegment } from '../geometry/curves';
import { arcLengthMm, curvatureAt, sampleCurve } from '../geometry/curves';
import { segmentEndpoints } from '../geometry/curveEdit';
import { distanceToPolygonMm, pointInPolygon, polygonBounds } from '../geometry/polygon';
import type { Vec2 } from '../math/vector';
import {
  beadPassableWireMaxMm,
  componentBoundsMm,
  componentShapePoints,
  isComponentObject,
  stoneSeatClearanceMm,
  type ComponentObject
} from './components';
import { minimumBendRadiusPrediction, springbackFactorPrediction, wireCutLengthPrediction, wrapAllowanceMm } from './wireMechanics';
import { hasAcceptedResultForBatch } from './validation';
import type { Check, CheckContext, CheckFinding, ProjectCurve } from './makeability';
import { projectCurvesOf } from './projectCurves';

/**
 * E22 makeability rules (roadmap Appendix D).
 *
 * Every rule is a pure function over the project context and returns findings
 * only when the rule is violated. Geometry rules are exact; rules that depend
 * on workshop practice are marked `Heuristic`.
 */

const EPS = 1e-6;

/** A wrap post needs at least 6 × wire diameter to hold a wrap (roadmap Appendix F). */
export const WRAP_POST_DIAMETER_FACTOR = 6;

/** Pliers need roughly this much free radius around a cold joint. */
export const JOINT_ACCESS_RADIUS_FACTOR = 2.5;

/** Minimum practical peg diameter in MDF. */
export const MIN_PEG_DIAMETER_MM = 1.5;

/** Minimum practical distance between two pegs in MDF. */
export const MIN_PEG_SPACING_MM = 3;

/** Minimum practical board thickness for a peg jig. */
export const MIN_BOARD_THICKNESS_MM = 6;

function curveOf(curve: ProjectCurve): Curve {
  const kind = curve.segment.type === 'line' ? 'line' : curve.segment.type === 'arc' ? 'arc' : 'cubic';
  return { id: curve.curveId, kind, closed: curve.closed, segment: curve.segment };
}

function samplePoints(curve: ProjectCurve, count = 49): Vec2[] {
  return sampleCurve(curveOf(curve), count);
}

/** Smallest bend radius of a segment (Infinity for straight wire). */
export function minimumBendRadiusMm(segment: CurveSegment): number {
  if (segment.type === 'line') return Infinity;
  if (segment.type === 'arc') return segment.radiusMm;
  const curve: Curve = { id: 'bend', kind: 'cubic', closed: false, segment };
  let best = Infinity;
  for (let i = 0; i <= 32; i++) {
    const curvature = Math.abs(curvatureAt(curve, i / 32));
    if (curvature > 1e-9) best = Math.min(best, 1 / curvature);
  }
  return best;
}

/**
 * Springback context for a bend finding: the wire is formed tighter than the
 * drawn radius and relaxes onto it after release. The factor comes from the
 * shared mechanics layer, never from a second copy of the maths.
 */
function springbackNote(ctx: CheckContext, wireDiameterMm: number): string | null {
  try {
    const prediction = springbackFactorPrediction({
      batch: ctx.batch,
      calibration: ctx.calibration,
      measurements: ctx.measurements,
      diameterMm: wireDiameterMm
    });
    if (!Number.isFinite(prediction.value) || prediction.value <= 0) return null;
    return `Springback ×${prediction.value.toFixed(2)} (${prediction.confidence}): the wire springs back onto the drawn radius after release.`;
  } catch {
    return null;
  }
}

function componentsOf(project: CheckContext['project']): ComponentObject[] {
  return project.objectIds
    .map((id) => project.objects[id])
    .filter((object): object is ComponentObject => isComponentObject(object));
}

/** Wire diameters that are actually used in the project (default plus overrides). */
export function wireDiametersInUse(ctx: CheckContext): number[] {
  const diameters = new Set<number>();
  diameters.add(ctx.wireDiameterMm);
  for (const curve of projectCurvesOf(ctx.project, ctx.wireDiameterMm)) {
    diameters.add(curve.wireDiameterMm);
  }
  return [...diameters].sort((a, b) => b - a);
}

function boundsOfSketch(sketch: { curves: Record<string, { segment: CurveSegment }>; curveIds: string[] }) {
  const points: Vec2[] = [];
  for (const curveId of sketch.curveIds) {
    const curve = sketch.curves[curveId];
    if (!curve) continue;
    points.push(...sampleCurve({ id: curveId, kind: curve.segment.type === 'line' ? 'line' : curve.segment.type === 'arc' ? 'arc' : 'cubic', closed: false, segment: curve.segment }, 17));
  }
  return polygonBounds(points);
}

/**
 * `minBendRadius` — a bend tighter than the temper allows will kink the wire.
 * Required radius = temper factor × wire Ø (dead-soft 1.0, half-hard 2.0,
 * full-hard 4.0), taken from the shared mechanics layer.
 *
 * A **closed** path is a wrap, not a bend: the wire is coiled around a
 * mandrel, which is supported on every side of the bend. The temper rule is
 * about a free bend over a peg, so it does not apply to a wrap (the E25 path
 * analysis reads a closed path as a wrap and gives it a post, not a form peg).
 * What cannot be made at all is a loop that is smaller than the wire itself.
 */
export const minBendRadius: Check = {
  id: 'minBendRadius',
  title: 'Minimum bend radius',
  severity: 'block',
  scope: 'wire',
  run: (ctx) => {
    const findings: CheckFinding[] = [];
    for (const curve of projectCurvesOf(ctx.project, ctx.wireDiameterMm)) {
      const radius = minimumBendRadiusMm(curve.segment);
      if (!Number.isFinite(radius)) continue;
      if (curve.closed) {
        // The wire has to fit inside its own loop.
        if (radius >= curve.wireDiameterMm / 2) continue;
        findings.push({
          checkId: 'minBendRadius',
          severity: 'block',
          policySeverity: 'block',
          entityId: curve.curveId,
          entityKind: 'curve',
          title: 'The wire does not fit its own loop',
          message: `${curve.sketchName}: a Ø${curve.wireDiameterMm} mm wire cannot be coiled into a loop of ${radius.toFixed(2)} mm radius`,
          measure: radius,
          expected: curve.wireDiameterMm / 2,
          unit: 'mm',
          confidence: 'Exact',
          note: 'A wrap is coiled around a mandrel; the mandrel has to be at least as thick as the wire.'
        });
        continue;
      }
      let required;
      try {
        required = minimumBendRadiusPrediction({
          batch: ctx.batch,
          calibration: ctx.calibration,
          measurements: ctx.measurements,
          diameterMm: curve.wireDiameterMm
        });
      } catch {
        continue;
      }
      if (radius + EPS >= required.value) continue;
      const note = springbackNote(ctx, curve.wireDiameterMm);
      findings.push({
        checkId: 'minBendRadius',
        severity: 'block',
        policySeverity: 'block',
        entityId: curve.curveId,
        entityKind: 'curve',
        title: 'Bend radius too tight',
        message: `${curve.sketchName}: a Ø${curve.wireDiameterMm} mm bend needs at least ${required.value.toFixed(2)} mm radius, this bend is ${radius.toFixed(2)} mm`,
        measure: radius,
        expected: required.value,
        unit: 'mm',
        confidence: required.confidence,
        note: note ? `${required.note ?? ''} ${note}`.trim() : required.note
      });
    }
    return findings;
  }
};

/**
 * `wireLengthShortfall` — the design needs more wire than the purchased stock
 * carries. Only reported when the batch records a stock length.
 */
export const wireLengthShortfall: Check = {
  id: 'wireLengthShortfall',
  title: 'Wire length vs stock',
  severity: 'warn',
  scope: 'project',
  run: (ctx) => {
    const batch = ctx.batch;
    if (!batch?.stockLengthMm || batch.stockLengthMm <= 0) return [];
    const trimAllowanceMm = ctx.parameters.trimAllowanceMm?.value ?? 0;
    let required = 0;
    for (const object of Object.values(ctx.project.objects)) {
      if (object.type !== 'strand') continue;
      const sketch = ctx.project.objects[object.sketchId];
      if (!sketch || sketch.type !== 'sketch') continue;
      let length = 0;
      for (const curveId of sketch.curveIds) {
        const curve = sketch.curves[curveId];
        if (!curve) continue;
        length += arcLengthMm({ id: curve.id, kind: curve.kind, closed: curve.closed, segment: curve.segment });
      }
      required += wireCutLengthPrediction(length, trimAllowanceMm).value;
    }
    if (required <= batch.stockLengthMm + EPS) return [];
    return [
      {
        checkId: 'wireLengthShortfall',
        severity: 'warn',
        policySeverity: 'warn',
        entityId: batch.id,
        entityKind: 'project',
        title: 'Not enough wire in stock',
        message: `The design needs ${required.toFixed(0)} mm of wire, the batch has ${batch.stockLengthMm.toFixed(0)} mm`,
        measure: required,
        expected: batch.stockLengthMm,
        unit: 'mm',
        confidence: 'Exact',
        note: 'Cut length is the analytic centreline length of every strand plus the trim allowance.'
      }
    ];
  }
};

/**
 * `stoneClearance` — the wire centreline must stay outside the stone body.
 * A wire that runs through the stone cannot be made.
 */
export const stoneClearance: Check = {
  id: 'stoneClearance',
  title: 'Stone clearance',
  severity: 'block',
  scope: 'component',
  run: (ctx) => {
    const stones = componentsOf(ctx.project).filter((component): component is ComponentObject & { type: 'stone' } => component.type === 'stone');
    if (stones.length === 0) return [];
    const findings: CheckFinding[] = [];
    for (const curve of projectCurvesOf(ctx.project, ctx.wireDiameterMm)) {
      const radius = curve.wireDiameterMm / 2;
      const points = samplePoints(curve);
      for (const stone of stones) {
        const polygon = componentShapePoints(stone).points;
        const seatClearance = stoneSeatClearanceMm(stone, curve.wireDiameterMm);
        let overlap = 0;
        for (const point of points) {
          const distance = distanceToPolygonMm(polygon, point);
          // Inside the stone the wire body reaches `distance + radius` deep;
          // outside it reaches `radius - distance` into the stone.
          const penetration = pointInPolygon(polygon, point) ? distance + radius : radius - distance;
          if (penetration > overlap) overlap = penetration;
        }
        if (overlap <= EPS) continue;
        findings.push({
          checkId: 'stoneClearance',
          severity: 'block',
          policySeverity: 'block',
          entityId: curve.curveId,
          entityKind: 'curve',
          title: 'Wire runs through the stone',
          message: `${curve.sketchName} · ${curve.curveId.slice(-6)}: the wire overlaps ${stone.name} by ${overlap.toFixed(2)} mm`,
          measure: overlap,
          expected: 0,
          unit: 'mm',
          confidence: 'Exact',
          note: `The wire body (centreline plus wire radius) must stay outside the stone volume; a seat needs ${seatClearance.toFixed(2)} mm of clearance.`
        });
      }
    }
    return findings;
  }
};

/**
 * `beadHolePassability` — the wire has to pass through the bead bore.
 */
export const beadHolePassability: Check = {
  id: 'beadHolePassability',
  title: 'Bead bore passability',
  severity: 'block',
  scope: 'component',
  run: (ctx) => {
    const beads = componentsOf(ctx.project).filter((component): component is ComponentObject & { type: 'bead' } => component.type === 'bead');
    if (beads.length === 0) return [];
    const findings: CheckFinding[] = [];
    const diameters = wireDiametersInUse(ctx);
    for (const bead of beads) {
      const max = beadPassableWireMaxMm(bead.holeDiameterMm);
      for (const diameter of diameters) {
        if (diameter <= max + EPS) continue;
        findings.push({
          checkId: 'beadHolePassability',
          severity: 'block',
          policySeverity: 'block',
          entityId: bead.id,
          entityKind: 'component',
          title: 'Wire does not fit the bead bore',
          message: `${bead.name}: a Ø${diameter} mm wire does not pass the ${bead.holeDiameterMm} mm bore (largest that fits: ${max.toFixed(2)} mm)`,
          measure: diameter,
          expected: max,
          unit: 'mm',
          confidence: 'Exact',
          note: 'Bore clearance of 0.1 mm is reserved for the wire to move freely.'
        });
      }
    }
    return findings;
  }
};

/**
 * `resinCavityConfinement` — a wire that crosses the resin boundary would be
 * half buried in the pour.
 */
export const resinCavityConfinement: Check = {
  id: 'resinCavityConfinement',
  title: 'Resin cavity confinement',
  severity: 'warn',
  scope: 'component',
  run: (ctx) => {
    const resins = componentsOf(ctx.project).filter((component): component is ComponentObject & { type: 'resin' } => component.type === 'resin');
    if (resins.length === 0) return [];
    const findings: CheckFinding[] = [];
    for (const curve of projectCurvesOf(ctx.project, ctx.wireDiameterMm)) {
      const points = samplePoints(curve);
      for (const resin of resins) {
        const polygon = componentShapePoints(resin).points;
        let inside = 0;
        let outside = 0;
        for (const point of points) {
          if (pointInPolygon(polygon, point)) inside++;
          else outside++;
        }
        if (inside === 0 || outside === 0) continue;
        findings.push({
          checkId: 'resinCavityConfinement',
          severity: 'warn',
          policySeverity: 'warn',
          entityId: curve.curveId,
          entityKind: 'curve',
          title: 'Wire leaves the resin cavity',
          message: `${curve.sketchName}: the wire crosses the boundary of ${resin.name} (${resin.depthMm.toFixed(1)} mm pour)`,
          measure: resin.depthMm,
          expected: 0,
          unit: 'mm',
          confidence: 'Exact',
          note: 'A wire that crosses the cavity boundary is only half embedded in the pour.'
        });
      }
    }
    return findings;
  }
};

/**
 * `componentCollision` — two components overlap beyond the fabrication tolerance.
 * A resin cavity is a region, not a solid: it is *meant* to contain stones and
 * beads, so resin never collides with another component.
 */
export const componentCollision: Check = {
  id: 'componentCollision',
  title: 'Component collision',
  severity: 'block',
  scope: 'component',
  run: (ctx) => {
    const components = componentsOf(ctx.project).filter((component) => component.type !== 'resin');
    if (components.length < 2) return [];
    const tolerance = ctx.project.tolerances.fabricationMm;
    const findings: CheckFinding[] = [];
    for (let i = 0; i < components.length; i++) {
      for (let j = i + 1; j < components.length; j++) {
        const a = componentBoundsMm(components[i]);
        const b = componentBoundsMm(components[j]);
        const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
        const overlapY = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
        if (overlapX <= tolerance || overlapY <= tolerance) continue;
        const overlap = Math.min(overlapX, overlapY);
        findings.push({
          checkId: 'componentCollision',
          severity: 'block',
          policySeverity: 'block',
          entityId: components[i].id,
          entityKind: 'component',
          title: 'Components overlap',
          message: `${components[i].name} and ${components[j].name} overlap by ${overlap.toFixed(2)} mm`,
          measure: overlap,
          expected: tolerance,
          unit: 'mm',
          confidence: 'Exact',
          note: 'Overlap is measured on the component bounds.'
        });
      }
    }
    return findings;
  }
};

/**
 * `symmetryMismatch` — a mirrored sketch that no longer matches its source
 * beyond the fabrication tolerance.
 */
export const symmetryMismatch: Check = {
  id: 'symmetryMismatch',
  title: 'Mirrored pair symmetry',
  severity: 'warn',
  scope: 'project',
  run: (ctx) => {
    const tolerance = ctx.project.tolerances.fabricationMm;
    const findings: CheckFinding[] = [];
    for (const object of Object.values(ctx.project.objects)) {
      if (object.type !== 'sketch' || !object.mirroredFrom) continue;
      const source = ctx.project.objects[object.mirroredFrom];
      if (!source || source.type !== 'sketch') continue;
      const sourceBounds = boundsOfSketch(source);
      const targetBounds = boundsOfSketch(object);
      if (!sourceBounds || !targetBounds) continue;
      const expected = {
        minX: -sourceBounds.maxX,
        maxX: -sourceBounds.minX,
        minY: sourceBounds.minY,
        maxY: sourceBounds.maxY
      };
      const mismatch = Math.max(
        Math.abs(expected.minX - targetBounds.minX),
        Math.abs(expected.maxX - targetBounds.maxX),
        Math.abs(expected.minY - targetBounds.minY),
        Math.abs(expected.maxY - targetBounds.maxY)
      );
      if (mismatch <= tolerance) continue;
      findings.push({
        checkId: 'symmetryMismatch',
        severity: 'warn',
        policySeverity: 'warn',
        entityId: object.id,
        entityKind: 'sketch',
        title: 'Mirrored pair drifted apart',
        message: `${object.name} differs from ${source.name} by ${mismatch.toFixed(2)} mm`,
        measure: mismatch,
        expected: tolerance,
        unit: 'mm',
        confidence: 'Exact',
        note: 'Compared on the sketch bounds after mirroring about x = 0.'
      });
    }
    return findings;
  }
};

/** Two endpoints closer than this belong to the same piece of wire (mm). */
export const JOINT_ENDPOINT_TOLERANCE_MM = 0.05;

/** Two wire ends closer than this are treated as a candidate joint (mm). */
export const JOINT_GAP_TOLERANCE_MM = 1;

/**
 * True when another curve of the same sketch continues this wire at `point`.
 * A frame drawn as line–arc–line–arc is one wire, not a row of joints.
 */
function continuedByAnotherCurve(curves: ProjectCurve[], curve: ProjectCurve, point: Vec2): boolean {
  for (const other of curves) {
    if (other.curveId === curve.curveId) continue;
    if (other.sketchId !== curve.sketchId) continue;
    const [start, end] = segmentEndpoints(other.segment);
    const near = (p: Vec2) => Math.hypot(p.x - point.x, p.y - point.y) <= JOINT_ENDPOINT_TOLERANCE_MM;
    if (near(start) || near(end)) return true;
  }
  return false;
}

/**
 * `noSolderJointAccess` — two wire ends that meet need room for pliers.
 * Heuristic: the free radius around the joint must exceed 2.5 × wire Ø.
 */
export const noSolderJointAccess: Check = {
  id: 'noSolderJointAccess',
  title: 'No-solder joint access',
  severity: 'warn',
  scope: 'wire',
  run: (ctx) => {
    const curves = projectCurvesOf(ctx.project, ctx.wireDiameterMm);
    if (curves.length < 2) return [];
    // Only loose ends (wire ends nothing continues) can form a joint.
    const ends: { curve: ProjectCurve; point: Vec2 }[] = [];
    for (const curve of curves) {
      if (curve.closed) continue;
      const [start, end] = segmentEndpoints(curve.segment);
      for (const point of [start, end]) {
        if (continuedByAnotherCurve(curves, curve, point)) continue;
        ends.push({ curve, point });
      }
    }
    if (ends.length < 2) return [];
    const sampled = curves.map((curve) => ({ curve, points: samplePoints(curve, 17) }));
    const findings: CheckFinding[] = [];
    for (let i = 0; i < ends.length; i++) {
      for (let j = i + 1; j < ends.length; j++) {
        const a = ends[i];
        const b = ends[j];
        if (a.curve.curveId === b.curve.curveId) continue;
        const gap = Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y);
        if (gap > JOINT_GAP_TOLERANCE_MM) continue;
        const joint = { x: (a.point.x + b.point.x) / 2, y: (a.point.y + b.point.y) / 2 };
        let free = Infinity;
        for (const entry of sampled) {
          if (entry.curve.curveId === a.curve.curveId || entry.curve.curveId === b.curve.curveId) continue;
          for (const point of entry.points) {
            free = Math.min(free, Math.hypot(point.x - joint.x, point.y - joint.y));
          }
        }
        if (!Number.isFinite(free)) continue;
        const required = JOINT_ACCESS_RADIUS_FACTOR * Math.max(a.curve.wireDiameterMm, b.curve.wireDiameterMm);
        if (free >= required) continue;
        findings.push({
          checkId: 'noSolderJointAccess',
          severity: 'warn',
          policySeverity: 'warn',
          entityId: a.curve.curveId,
          entityKind: 'curve',
          title: 'Little room for pliers at the joint',
          message: `${a.curve.sketchName}: only ${free.toFixed(2)} mm of free space around the joint, ${required.toFixed(2)} mm is needed`,
          measure: free,
          expected: required,
          unit: 'mm',
          confidence: 'Heuristic',
          note: 'Heuristic workshop rule: cold joints need about 2.5 × wire diameter of free radius for pliers.'
        });
      }
    }
    return findings;
  }
};

/**
 * `wrapFeasibility` — a post that will carry a wrap needs a diameter of at
 * least 6 × the wire diameter (roadmap Appendix F).
 */
export const wrapFeasibility: Check = {
  id: 'wrapFeasibility',
  title: 'Wrap feasibility',
  severity: 'warn',
  scope: 'component',
  run: (ctx) => {
    const findings = componentsOf(ctx.project)
      .filter((component): component is ComponentObject & { type: 'finding' } => component.type === 'finding')
      .filter((component) => component.holeDiameterMm !== undefined)
      .flatMap((component) => {
        const required = WRAP_POST_DIAMETER_FACTOR * ctx.wireDiameterMm;
        const hole = component.holeDiameterMm!;
        if (hole + EPS >= required) return [];
        const allowance = wrapAllowanceMm(ctx.wireDiameterMm, hole);
        return [
          {
            checkId: 'wrapFeasibility',
            severity: 'warn' as const,
            policySeverity: 'warn' as const,
            entityId: component.id,
            entityKind: 'component' as const,
            title: 'Post too thin for the wrap',
            message: `${component.name}: a ${hole.toFixed(2)} mm hole cannot carry a Ø${ctx.wireDiameterMm} mm wrap (needs ${required.toFixed(2)} mm; a 3-turn wrap consumes ${allowance.toFixed(1)} mm of wire)`,
            measure: hole,
            expected: required,
            unit: 'mm',
            confidence: 'Heuristic' as const,
            note: 'Heuristic workshop rule: a wrap post needs at least 6 × wire diameter.'
          }
        ];
      });
    return findings;
  }
};

/**
 * `pegBoardFeasibility` — pegs and boards have to survive MDF drilling.
 */
export const pegBoardFeasibility: Check = {
  id: 'pegBoardFeasibility',
  title: 'Peg board feasibility',
  severity: 'warn',
  scope: 'project',
  run: (ctx) => {
    const findings: CheckFinding[] = [];
    for (const jig of Object.values(ctx.project.jigs)) {
      if (jig.boardThicknessMm < MIN_BOARD_THICKNESS_MM) {
        findings.push({
          checkId: 'pegBoardFeasibility',
          severity: 'warn',
          policySeverity: 'warn',
          entityId: jig.id,
          entityKind: 'jig',
          title: 'Jig board too thin',
          message: `${jig.name}: a ${jig.boardThicknessMm.toFixed(1)} mm board is thinner than the ${MIN_BOARD_THICKNESS_MM} mm MDF minimum`,
          measure: jig.boardThicknessMm,
          expected: MIN_BOARD_THICKNESS_MM,
          unit: 'mm',
          confidence: 'Heuristic',
          note: 'Heuristic workshop rule for MDF peg boards.'
        });
      }
      const pegs = Object.values(jig.pegs);
      for (const peg of pegs) {
        if (peg.diameterMm >= MIN_PEG_DIAMETER_MM) continue;
        findings.push({
          checkId: 'pegBoardFeasibility',
          severity: 'warn',
          policySeverity: 'warn',
          entityId: jig.id,
          entityKind: 'jig',
          title: 'Peg too thin for MDF',
          message: `${jig.name}: a Ø${peg.diameterMm.toFixed(2)} mm peg is thinner than the ${MIN_PEG_DIAMETER_MM} mm minimum`,
          measure: peg.diameterMm,
          expected: MIN_PEG_DIAMETER_MM,
          unit: 'mm',
          confidence: 'Heuristic',
          note: 'Heuristic workshop rule for MDF peg boards.'
        });
      }
      for (let i = 0; i < pegs.length; i++) {
        for (let j = i + 1; j < pegs.length; j++) {
          const spacing = Math.hypot(pegs[i].xMm - pegs[j].xMm, pegs[i].yMm - pegs[j].yMm);
          if (spacing >= MIN_PEG_SPACING_MM) continue;
          findings.push({
            checkId: 'pegBoardFeasibility',
            severity: 'warn',
            policySeverity: 'warn',
            entityId: jig.id,
            entityKind: 'jig',
            title: 'Pegs too close together',
            message: `${jig.name}: two pegs are ${spacing.toFixed(2)} mm apart, ${MIN_PEG_SPACING_MM} mm is needed`,
            measure: spacing,
            expected: MIN_PEG_SPACING_MM,
            unit: 'mm',
            confidence: 'Heuristic',
            note: 'Heuristic workshop rule for MDF peg boards.'
          });
        }
      }
    }
    return findings;
  }
};

/**
 * `weaveUnverified` — a woven panel is a prediction.
 *
 * The solver knows the band width, the pick pitch and the gap at the dive,
 * but the base wires spring apart at every dive and the hand tension decides
 * how tight the panel ends up. Until a test piece confirmed one of the panel
 * quantities, those numbers stay predictions and the panel stays Preview.
 */
export const weaveUnverified: Check = {
  id: 'weaveUnverified',
  title: 'Woven panel not verified',
  severity: 'warn',
  scope: 'project',
  run: (ctx) => {
    const findings: CheckFinding[] = [];
    for (const object of Object.values(ctx.project.objects)) {
      if (object.type !== 'weave') continue;
      const feature = Object.values(ctx.project.features).find(
        (candidate) => candidate.objectId === object.id && candidate.kind === 'weave'
      );
      if (!feature || feature.confidence === 'ManufacturingValidated') continue;
      const acceptedForFeature = Object.values(ctx.project.testResults).some((result) => {
        if (!result.accepted) return false;
        const specimen = ctx.project.specimens[result.specimenId];
        return specimen?.featureId === feature.id;
      });
      const acceptedForBatch = object.materialBatchId
        ? hasAcceptedResultForBatch(ctx.project.specimens, ctx.project.testResults, object.materialBatchId)
        : false;
      if (acceptedForFeature || acceptedForBatch) continue;
      const metrics = object.metrics;
      findings.push({
        checkId: 'weaveUnverified',
        severity: 'warn',
        policySeverity: 'warn',
        entityId: object.id,
        entityKind: 'weave',
        title: 'Woven panel is not verified',
        message: metrics
          ? `${object.name}: the band width (${metrics.bandWidthMm.toFixed(2)} mm), the pick pitch (${metrics.pickPitchMm.toFixed(2)} mm) and the dive gap (${metrics.diveGapMm.toFixed(2)} mm) are predictions until a test piece confirms them.`
          : `${object.name} has no accepted physical test result.`,
        unit: 'mm',
        confidence: 'Heuristic',
        note: 'Make a test piece in the Weave panel, measure one quantity and record the result.'
      });
    }
    return findings;
  }
};
