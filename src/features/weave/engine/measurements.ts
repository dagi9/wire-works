import type { Prediction } from '../../../domain/confidence';
import type { ObjectId } from '../../../domain/ids';
import type { WeaveMetrics, WeaveObject } from '../../../domain/objects';
import type { Project } from '../../../domain/project';
import { hasAcceptedResultForBatch } from '../../../domain/validation';
import type { WeaveTechnique } from './techniques';

/**
 * The quantities of a woven panel that can be checked on the bench.
 *
 * A weave is not a length of wire that either fits or does not: the panel
 * takes up while it is woven, the base wires spring apart at every dive and
 * the weaver decides how hard the panel is beaten up. The solver predicts the
 * numbers, and a physical test says whether the prediction held.
 */
export type WeaveMeasurementKind =
  | 'bandWidthMm'
  | 'pickPitchMm'
  | 'diveGapMm'
  | 'basePitchMm'
  | 'weftLengthMm'
  | 'cordDiameterMm'
  | 'layLengthMm'
  | 'coilDiameterMm'
  | 'coilPitchMm'
  | 'outlineLengthMm'
  | 'stationPitchMm'
  | 'stackHeightMm'
  | 'bundleWidthMm';

export interface WeaveMeasurementDef {
  kind: WeaveMeasurementKind;
  /** What the maker reads on the caliper. */
  label: string;
  unit: 'mm';
  /** How the measurement is taken at the bench. */
  how: string;
  /** The technique the quantity belongs to; a woven panel when it is not set. */
  technique?: WeaveTechnique;
  /** Other techniques the quantity is measured on as well. */
  also?: readonly WeaveTechnique[];
}

export const WEAVE_MEASUREMENTS: readonly WeaveMeasurementDef[] = [
  {
    kind: 'bandWidthMm',
    label: 'Band width across the base wires',
    unit: 'mm',
    how: 'Measure the widest part of the woven band with calipers, across the base wires — that is where the base wires open for a dive.'
  },
  {
    kind: 'pickPitchMm',
    label: 'Distance between two neighbouring weaving wires',
    unit: 'mm',
    how: 'Measure the centre-to-centre distance of two adjacent weaving wires over several picks and divide by the number of gaps.'
  },
  {
    kind: 'diveGapMm',
    label: 'Clear gap where the weaving wire dives',
    unit: 'mm',
    how: 'With a feeler gauge, measure the free gap between two base wires where the weaving wire passes underneath.'
  },
  {
    kind: 'basePitchMm',
    label: 'Distance between two neighbouring base wires',
    unit: 'mm',
    how: 'Measure the centre-to-centre distance of two base wires between two dives, where they lie next to each other.',
    also: ['shape']
  },
  {
    kind: 'weftLengthMm',
    label: 'Length of one weaving wire, tip to tip',
    unit: 'mm',
    how: 'Weave a single pick and measure the wire from tip to tip before trimming the tails; it must reach around both edge base wires.',
    also: ['shape']
  },
  {
    kind: 'cordDiameterMm',
    label: 'Diameter of the twisted cord',
    unit: 'mm',
    how: 'Measure the cord across the bundle with calipers, between two opposite strands — not over the lay.',
    technique: 'cord'
  },
  {
    kind: 'layLengthMm',
    label: 'Lay length — one full turn of the cord',
    unit: 'mm',
    how: 'Measure along the axis of the finished cord the distance of one full turn of the lay.',
    technique: 'cord'
  },
  {
    kind: 'coilDiameterMm',
    label: 'Diameter of the whipped coil',
    unit: 'mm',
    how: 'Measure the coil across the core with calipers, over the whipping wire.',
    technique: 'whip'
  },
  {
    kind: 'coilPitchMm',
    label: 'Distance between two coils',
    unit: 'mm',
    how: 'Measure the centre-to-centre distance of two neighbouring coils of the whipping wire.',
    technique: 'whip'
  },
  {
    kind: 'outlineLengthMm',
    label: 'Length around the outline',
    unit: 'mm',
    how: 'Lay the bent base wire on a flat bench and measure it from end to end along its length, following the bends.',
    technique: 'shape'
  },
  {
    kind: 'stationPitchMm',
    label: 'Distance between two neighbouring weaving wires',
    unit: 'mm',
    how: 'Measure along the outline the centre-to-centre distance of two adjacent weaving wires over several stations and divide by the number of gaps.',
    technique: 'shape'
  },
  {
    kind: 'stackHeightMm',
    label: 'Height of the stack of base wires',
    unit: 'mm',
    how: 'Stand the bundle on edge and measure the height of the stack with calipers, from the underside of the lowest hoop to the top of the highest one.',
    technique: 'shape'
  },
  {
    kind: 'bundleWidthMm',
    label: 'Width across the bundle',
    unit: 'mm',
    how: 'Measure across the bundle, from the innermost ring to the outermost one, with the rings nested as they are on screen.',
    technique: 'shape'
  }
];

/**
 * The measurements that belong to a technique.
 *
 * The quantities that are the technique's own come first; the ones it shares
 * with another technique (the length of a weaving wire, the distance between
 * two base wires) follow them.
 */
export function measurementsForTechnique(technique: WeaveTechnique): WeaveMeasurementDef[] {
  const own = WEAVE_MEASUREMENTS.filter((entry) => (entry.technique ?? 'weave') === technique);
  const shared = WEAVE_MEASUREMENTS.filter(
    (entry) => (entry.technique ?? 'weave') !== technique && entry.also?.includes(technique)
  );
  return [...own, ...shared];
}

/** The catalogue entry of a measurement kind. */
export function weaveMeasurementDef(kind: string): WeaveMeasurementDef | undefined {
  return WEAVE_MEASUREMENTS.find((entry) => entry.kind === kind);
}

/**
 * The value the solver predicts for a measurement.
 *
 * The confidence is `Heuristic` on purpose: the geometry is exact, but the
 * hand tension and the springback of the wire are not, so the app treats the
 * number as something a test piece has to confirm.
 */
export function predictWeaveMeasurement(
  metrics: WeaveMetrics,
  kind: WeaveMeasurementKind,
  materialBatchId?: string
): Prediction {
  const def = weaveMeasurementDef(kind);
  const value = metrics[kind];
  return {
    value: value ?? 0,
    unit: def?.unit ?? 'mm',
    confidence: 'Heuristic',
    materialBatchId,
    note: def?.how
  };
}

/** How the physical test of a panel stands. */
export interface WeaveVerification {
  /** True when a physical test confirmed the panel. */
  verified: boolean;
  /** Why the panel is still unverified. */
  reason?: string;
  /** The accepted result that verified it. */
  resultId?: ObjectId;
  /** The specimen the accepted result belongs to. */
  specimenId?: ObjectId;
}

/**
 * The verification state of a woven panel.
 *
 * A panel is verified when a test piece of the panel itself — or of the wire
 * batch it is cut from — was measured and accepted. Until then the panel
 * numbers are predictions and the panel stays Preview.
 */
export function weaveVerification(project: Project, weave: WeaveObject): WeaveVerification {
  const feature = Object.values(project.features).find(
    (candidate) => candidate.objectId === weave.id && candidate.kind === 'weave'
  );
  const accepted = Object.values(project.testResults).filter((result) => result.accepted);
  for (const result of accepted) {
    const specimen = project.specimens[result.specimenId];
    if (feature && specimen?.featureId === feature.id) {
      return { verified: true, resultId: result.id, specimenId: specimen.id };
    }
  }
  if (weave.materialBatchId && hasAcceptedResultForBatch(project.specimens, project.testResults, weave.materialBatchId)) {
    return { verified: true };
  }
  return {
    verified: false,
    reason: feature
      ? 'No accepted physical test result for this panel or for its wire batch.'
      : 'The panel has no feature, so no physical test can be attached to it.'
  };
}
