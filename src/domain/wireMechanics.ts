import type { CalculationConfidence, Prediction } from './confidence';
import {
  isBatchCoveredByCalibration,
  isWithinTargetDiameterRange,
  type CalibrationSet,
  type WireBatch
} from './material';
import { findValidMeasurements, measurementConfidence, type CalibrationMeasurement } from './validation';

/** Density of pure copper in g/mm^3; used only for heuristic mass estimates. */
export const COPPER_DENSITY_G_PER_MM3 = 0.00896;

export interface WirePredictionContext {
  batch?: WireBatch;
  calibration?: CalibrationSet;
  measurements?: Record<string, CalibrationMeasurement>;
  /** Explicit diameter override; otherwise the batch measured/nominal diameter is used. */
  diameterMm?: number;
}

function resolvedDiameterMm(ctx: WirePredictionContext): number {
  const diameter = ctx.diameterMm ?? ctx.batch?.measuredDiameterMm ?? ctx.batch?.nominalDiameterMm;
  if (!diameter || !Number.isFinite(diameter) || diameter <= 0) {
    throw new Error('A positive wire diameter is required');
  }
  return diameter;
}

function baseConfidence(ctx: WirePredictionContext, diameterMm: number): CalculationConfidence {
  if (!ctx.batch) return 'Unavailable';
  if (!isWithinTargetDiameterRange(diameterMm)) return 'Extrapolated';
  const measured = measurementConfidence(ctx.measurements ?? {}, ctx.batch.id, 'Heuristic');
  if (measured === 'Measured') return 'Measured';
  if (isBatchCoveredByCalibration(ctx.batch, ctx.calibration)) return 'Interpolated';
  return 'Heuristic';
}

export function massPerMeterPrediction(ctx: WirePredictionContext): Prediction {
  const diameterMm = resolvedDiameterMm(ctx);
  if (ctx.batch?.measuredMassPerMeterG !== undefined) {
    return {
      value: ctx.batch.measuredMassPerMeterG,
      unit: 'g/m',
      confidence: 'Measured',
      materialBatchId: ctx.batch.id,
      calibrationSetId: ctx.calibration?.id,
      note: 'Measured mass per metre from the material batch record'
    };
  }
  const areaMm2 = Math.PI * (diameterMm / 2) ** 2;
  const gPerM = COPPER_DENSITY_G_PER_MM3 * 1000 * areaMm2;
  const confidence = baseConfidence(ctx, diameterMm);
  return {
    value: gPerM,
    unit: 'g/m',
    confidence,
    materialBatchId: ctx.batch?.id,
    calibrationSetId: ctx.calibration?.id,
    note:
      confidence === 'Interpolated'
        ? 'Estimated from copper density inside the calibrated diameter range; verify with a measured batch value'
        : 'Density estimate without batch mass measurement; physical test required'
  };
}

/**
 * Minimum bend radius as a multiple of the wire diameter, per temper.
 * Single source of truth: the catalogue seeds and the predictions both use it.
 */
export const BEND_RADIUS_FACTOR: Record<string, number> = {
  'dead-soft': 1.0,
  'half-hard': 2.0,
  'full-hard': 4.0,
  unknown: 3.0
};

export function minimumBendRadiusPrediction(ctx: WirePredictionContext): Prediction {
  const diameterMm = resolvedDiameterMm(ctx);
  const temper = ctx.batch?.temper ?? 'unknown';
  const factor = BEND_RADIUS_FACTOR[temper] ?? BEND_RADIUS_FACTOR.unknown;
  const confidence = baseConfidence(ctx, diameterMm);
  return {
    value: factor * diameterMm,
    unit: 'mm',
    confidence,
    materialBatchId: ctx.batch?.id,
    calibrationSetId: ctx.calibration?.id,
    note:
      confidence === 'Interpolated'
        ? `Temper factor ${factor} × Ø inside calibrated range; confirm on a mandrel test piece`
        : `Temper factor ${factor} × Ø is a heuristic estimate; physical bend test required`
  };
}

export function springbackFactorPrediction(ctx: WirePredictionContext): Prediction {
  const diameterMm = resolvedDiameterMm(ctx);
  const valid = ctx.measurements
    ? findValidMeasurements(ctx.measurements, ctx.batch?.id ?? '', 'controlled-bend-unload')
        .concat(findValidMeasurements(ctx.measurements, ctx.batch?.id ?? '', 'mandrel-wrap-unload'))
    : [];
  const factors = valid
    .map((m) => m.derived?.springbackFactor)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const confidence = baseConfidence(ctx, diameterMm);
  if (factors.length > 0) {
    const value = factors.reduce((a, b) => a + b, 0) / factors.length;
    return {
      value,
      unit: 'ratio',
      confidence: 'Measured',
      materialBatchId: ctx.batch?.id,
      calibrationSetId: ctx.calibration?.id,
      note: `Mean measured springback factor from ${factors.length} valid ${valid[0]?.testType} records`
    };
  }
  return {
    value: 1.0,
    unit: 'ratio',
    confidence,
    materialBatchId: ctx.batch?.id,
    calibrationSetId: ctx.calibration?.id,
    note: 'No measured springback records; released geometry assumed equal to formed geometry and requires a test piece'
  };
}

export function wireCutLengthPrediction(curveLengthMm: number, trimAllowanceMm = 0): Prediction {
  if (!Number.isFinite(curveLengthMm) || curveLengthMm < 0) throw new Error('Curve length must be finite and non-negative');
  const allowance = Math.max(0, trimAllowanceMm);
  return {
    value: curveLengthMm + allowance,
    unit: 'mm',
    confidence: allowance === 0 ? 'Exact' : 'Heuristic',
    note: allowance === 0 ? 'Analytic centreline length' : 'Centreline length plus heuristic trim allowance; test piece required for the allowance'
  };
}
