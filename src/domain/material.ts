import type { ObjectId } from './ids';

export type WireSurface = 'bare' | 'coated';
export type WireTemper = 'dead-soft' | 'half-hard' | 'full-hard' | 'unknown';

export interface WireBatch {
  id: ObjectId;
  supplier: string;
  productName: string;
  lot: string;
  alloy: string;
  temper: WireTemper;
  surface: WireSurface;
  coating?: string;
  nominalDiameterMm: number;
  measuredDiameterMm?: number;
  ovalityMm?: number;
  measuredMassPerMeterG?: number;
  /** Length of wire in the purchased stock (mm). Used by the wire-length check. */
  stockLengthMm?: number;
  purchasedAt?: string;
  notes?: string;
}

export interface CalibrationSet {
  id: ObjectId;
  version: number;
  materialFamily: string;
  diameterRangeMm: { min: number; max: number };
  surfaces: WireSurface[];
  tempers?: WireTemper[];
  createdAt: string;
  measurements: ObjectId[];
  notes?: string;
}

export const TARGET_DIAMETER_RANGE_MM = { min: 0.2, max: 2.0 } as const;

export function isDiameterInCalibration(batchDiameterMm: number, calibration?: CalibrationSet): boolean {
  if (!calibration) return false;
  return (
    batchDiameterMm >= calibration.diameterRangeMm.min &&
    batchDiameterMm <= calibration.diameterRangeMm.max
  );
}

export function isBatchCoveredByCalibration(batch: WireBatch, calibration?: CalibrationSet): boolean {
  if (!calibration) return false;
  const diameterMm = batch.measuredDiameterMm ?? batch.nominalDiameterMm;
  if (!isDiameterInCalibration(diameterMm, calibration)) return false;
  if (!calibration.surfaces.includes(batch.surface)) return false;
  if (calibration.tempers && !calibration.tempers.includes(batch.temper)) return false;
  return true;
}

export function isWithinTargetDiameterRange(diameterMm: number): boolean {
  return diameterMm >= TARGET_DIAMETER_RANGE_MM.min && diameterMm <= TARGET_DIAMETER_RANGE_MM.max;
}

export function validateWireBatch(batch: WireBatch): void {
  for (const value of [batch.nominalDiameterMm, batch.measuredDiameterMm ?? batch.nominalDiameterMm]) {
    if (!Number.isFinite(value) || value <= 0) throw new Error('Wire diameter must be a positive finite number');
  }
  if (!batch.supplier.trim() || !batch.productName.trim() || !batch.lot.trim()) {
    throw new Error('Material batch requires supplier, productName and lot');
  }
}
