import type { ObjectId } from './ids';
import type { CalculationConfidence, Prediction } from './confidence';

export type FixtureType = 'mandrel' | 'angle-bend' | 'coil' | 'pull-through' | 'surface' | 'other';

export interface CalibrationFixture {
  id: ObjectId;
  name: string;
  type: FixtureType;
  mandrelDiametersMm?: number[];
  angleReferenceDeg?: number;
  notes?: string;
}

export type CalibrationTestType =
  | 'mandrel-wrap-unload'
  | 'controlled-bend-unload'
  | 'coil-winding-release'
  | 'repeated-bend'
  | 'pull-through'
  | 'coated-surface-damage';

export interface CalibrationMeasurement {
  id: ObjectId;
  calibrationSetId?: ObjectId;
  materialBatchId: ObjectId;
  fixtureId: ObjectId;
  testType: CalibrationTestType;
  date: string;
  operator: string;
  specimenId: string;
  method: string;
  /** Raw instrument readings, e.g. mandrel diameter, wrap turns, released radius. */
  raw: Record<string, number | string>;
  /** Derived values, e.g. springback factor or released angle. */
  derived?: Record<string, number>;
  valid: boolean;
  rejectionReason?: string;
  createdAt: string;
}

export interface PhysicalTestSpecimen {
  id: ObjectId;
  description: string;
  strandId?: ObjectId;
  featureId?: ObjectId;
  materialBatchId: ObjectId;
  calibrationSetId?: ObjectId;
  /**
   * What is measured on this specimen.
   *
   * For a weave this is one of the bench quantities of the panel
   * (`bandWidthMm`, `pickPitchMm`, `diveGapMm`, `basePitchMm`,
   * `weftLengthMm`); the solver predicts it and the test confirms it.
   */
  quantity?: string;
  expected?: Prediction;
  createdAt: string;
}

export interface PhysicalTestResult {
  id: ObjectId;
  specimenId: ObjectId;
  measuredValue: number;
  unit: string;
  expectedValue?: number;
  error?: number;
  withinTolerance?: boolean;
  accepted: boolean;
  reason?: string;
  recordedAt: string;
}

export function findValidMeasurements(
  measurements: Record<ObjectId, CalibrationMeasurement>,
  materialBatchId: ObjectId,
  testType?: CalibrationTestType
): CalibrationMeasurement[] {
  return Object.values(measurements).filter(
    (m) => m.valid && m.materialBatchId === materialBatchId && (!testType || m.testType === testType)
  );
}

export function hasAcceptedResultForBatch(
  specimens: Record<ObjectId, PhysicalTestSpecimen>,
  results: Record<ObjectId, PhysicalTestResult>,
  materialBatchId: ObjectId
): boolean {
  return Object.values(results).some((r) => {
    if (!r.accepted) return false;
    const specimen = specimens[r.specimenId];
    return specimen?.materialBatchId === materialBatchId;
  });
}

export function measurementConfidence(
  measurements: Record<ObjectId, CalibrationMeasurement>,
  materialBatchId: ObjectId | undefined,
  fallback: CalculationConfidence
): CalculationConfidence {
  if (!materialBatchId) return fallback;
  const valid = findValidMeasurements(measurements, materialBatchId);
  if (valid.length === 0) return fallback;
  return 'Measured';
}
