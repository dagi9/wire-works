import { describe, expect, it } from 'vitest';
import { parseCommandLine } from '../src/app/commandLine';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { canSupportManufacturingValidated, requiresPhysicalTest } from '../src/domain/confidence';
import { isBatchCoveredByCalibration, isWithinTargetDiameterRange, type CalibrationSet, type WireBatch } from '../src/domain/material';
import { massPerMeterPrediction, minimumBendRadiusPrediction, wireCutLengthPrediction } from '../src/domain/wireMechanics';

const batch: Omit<WireBatch, 'id'> = {
  supplier: 'Example Copper',
  productName: 'CU-ETP soft',
  lot: 'LOT-001',
  alloy: 'Cu-ETP',
  temper: 'dead-soft',
  surface: 'bare',
  nominalDiameterMm: 0.8,
  measuredDiameterMm: 0.81
};

const calibration: Omit<CalibrationSet, 'id'> = {
  version: 1,
  materialFamily: 'copper',
  diameterRangeMm: { min: 0.2, max: 2.0 },
  surfaces: ['bare', 'coated'],
  tempers: ['dead-soft', 'half-hard'],
  createdAt: '2026-12-03T00:00:00.000Z',
  measurements: ['msr_1']
};

describe('material and calibration commands', () => {
  it('stores material batches and calibration sets and replays exactly', () => {
    let state = createDocument('Material replay');
    const projectId = state.project.id;
    state = dispatch(state, { type: 'material.batch.add', projectId, batch, at: '2026-12-03T00:00:00.000Z' });
    state = dispatch(state, { type: 'calibration.add', projectId, calibration, at: '2026-12-03T00:00:01.000Z' });
    expect(Object.keys(state.project.materials)).toHaveLength(1);
    expect(Object.keys(state.project.calibrations)).toHaveLength(1);
    expect(parseDocument(serializeDocument(state)).project).toEqual(state.project);
  });

  it('parses material and calibration command lines', () => {
    const material = parseCommandLine('material supplier=ACME product=CU lot=L1 alloy=Cu temper=dead-soft surface=bare nominal=0.8 measured=0.81 mass=4.55');
    expect(material.ok && material.command.type).toBe('material.batch.add');
    const calibrationParsed = parseCommandLine('calibration copper 0.2 2.0 bare,coated dead-soft,half-hard');
    expect(calibrationParsed.ok && calibrationParsed.command.type).toBe('calibration.add');
    expect(parseCommandLine('material supplier=ACME product=CU lot=L1 alloy=Cu temper=bouncy surface=bare nominal=0.8').ok).toBe(false);
  });
});

describe('wire mechanics predictions', () => {
  it('uses measured batch mass when available', () => {
    const prediction = massPerMeterPrediction({ batch: { ...batch, id: 'mat_1', measuredMassPerMeterG: 4.55 } });
    expect(prediction.confidence).toBe('Measured');
    expect(prediction.value).toBe(4.55);
    expect(canSupportManufacturingValidated(prediction.confidence)).toBe(true);
  });

  it('labels density estimates as interpolated only inside calibration coverage', () => {
    const covered = massPerMeterPrediction({ batch: { ...batch, id: 'mat_1' }, calibration: { ...calibration, id: 'cal_1' } });
    expect(covered.confidence).toBe('Interpolated');
    const uncovered = massPerMeterPrediction({ batch: { ...batch, id: 'mat_1' } });
    expect(uncovered.confidence).toBe('Heuristic');
    expect(requiresPhysicalTest(uncovered.confidence)).toBe(true);
  });

  it('computes temper-based minimum bend radius and flags outside target range', () => {
    const inside = minimumBendRadiusPrediction({ batch: { ...batch, id: 'mat_1' }, calibration: { ...calibration, id: 'cal_1' }, diameterMm: 0.8 });
    expect(inside.value).toBeCloseTo(0.8, 12);
    expect(inside.confidence).toBe('Interpolated');
    const outside = minimumBendRadiusPrediction({ batch: { ...batch, id: 'mat_1' }, diameterMm: 3.0 });
    expect(outside.confidence).toBe('Extrapolated');
    expect(requiresPhysicalTest(outside.confidence)).toBe(true);
    expect(isWithinTargetDiameterRange(3.0)).toBe(false);
    expect(isBatchCoveredByCalibration({ ...batch, id: 'mat_1' }, { ...calibration, id: 'cal_1' })).toBe(true);
  });

  it('keeps pure centreline cut length exact and allowances heuristic', () => {
    expect(wireCutLengthPrediction(75.398).confidence).toBe('Exact');
    expect(wireCutLengthPrediction(75.398, 5).confidence).toBe('Heuristic');
  });
});
