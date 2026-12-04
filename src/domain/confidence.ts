export type CalculationConfidence =
  | 'Exact'
  | 'Measured'
  | 'Interpolated'
  | 'Extrapolated'
  | 'Heuristic'
  | 'Unavailable';

export type FeatureReleaseLabel = 'Preview' | 'ManufacturingValidated';

export interface Prediction {
  value: number;
  unit: string;
  confidence: CalculationConfidence;
  calibrationSetId?: string;
  materialBatchId?: string;
  uncertainty?: { lower: number; upper: number };
  note?: string;
}

export function requiresPhysicalTest(confidence: CalculationConfidence): boolean {
  return confidence === 'Extrapolated' || confidence === 'Heuristic' || confidence === 'Unavailable';
}

export function canSupportManufacturingValidated(confidence: CalculationConfidence): boolean {
  return confidence === 'Measured' || confidence === 'Interpolated';
}
