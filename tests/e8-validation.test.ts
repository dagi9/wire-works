import { describe, expect, it } from 'vitest';
import { parseCommandLine, withProject } from '../src/app/commandLine';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { springbackFactorPrediction } from '../src/domain/wireMechanics';
import { canSupportManufacturingValidated, requiresPhysicalTest } from '../src/domain/confidence';
import type { Feature, StrandObject } from '../src/domain/objects';

function base() {
  let state = createDocument('E8 validation');
  const projectId = state.project.id;
  const at = (n: number) => `2026-12-03T00:00:${String(n).padStart(2, '0')}.000Z`;
  state = dispatch(state, {
    type: 'material.batch.add',
    projectId,
    batch: { supplier: 'ACME', productName: 'CU soft', lot: 'L8', alloy: 'Cu', temper: 'dead-soft', surface: 'bare', nominalDiameterMm: 0.8, measuredDiameterMm: 0.81 },
    at: at(0)
  });
  state = dispatch(state, {
    type: 'calibration.add',
    projectId,
    calibration: { version: 1, materialFamily: 'copper', diameterRangeMm: { min: 0.2, max: 2.0 }, surfaces: ['bare'], tempers: ['dead-soft'], createdAt: at(1), measurements: [] },
    at: at(1)
  });
  state = dispatch(state, { type: 'product.generate', projectId, kind: 'ring', name: 'Ring', params: { finger: 17, wire: 0.8 }, materialBatchId: Object.keys(state.project.materials)[0], jig: true, at: at(2) });
  return { state, projectId, at };
}

describe('E8 ManufacturingValidated readiness', () => {
  it('stores fixtures, measurements, specimens, results and enforces release labels', () => {
    let { state, projectId, at } = base();
    state = dispatch(state, { type: 'fixture.add', projectId, fixture: { name: 'Mandrel set', type: 'mandrel', mandrelDiametersMm: [6, 8, 10] }, at: at(3) });
    const fixtureId = Object.keys(state.project.fixtures)[0];
    const batchId = Object.keys(state.project.materials)[0];
    const calId = Object.keys(state.project.calibrations)[0];
    state = dispatch(state, {
      type: 'calibration.measurement.add',
      projectId,
      measurement: {
        calibrationSetId: calId,
        materialBatchId: batchId,
        fixtureId,
        testType: 'controlled-bend-unload',
        date: '2026-12-03',
        operator: 'mahea',
        specimenId: 'SP-1',
        method: '90 degree bend, unload, measure released angle',
        raw: { bendAngleDeg: 90, releasedAngleDeg: 82 },
        derived: { springbackFactor: 90 / 82 },
        valid: true,
        createdAt: at(4)
      },
      at: at(4)
    });
    const msrId = Object.keys(state.project.measurements)[0];
    expect(Object.keys(state.project.measurements)).toHaveLength(1);

    const strand = Object.values(state.project.objects).find((o): o is StrandObject => o.type === 'strand')!;
    const strandFeature = Object.values(state.project.features).find((f) => f.objectId === strand.id)! as Feature;
    expect(() => dispatch(state, { type: 'feature.setReleaseLabel', projectId, featureId: strandFeature.id, label: 'ManufacturingValidated', at: at(5) })).toThrow(/accepted physical test/);

    state = dispatch(state, {
      type: 'physicalTest.specimen.add',
      projectId,
      specimen: { description: 'ring bend acceptance', strandId: strand.id, featureId: strandFeature.id, materialBatchId: batchId, calibrationSetId: calId, expected: { value: 55.92, unit: 'mm', confidence: 'Exact' }, createdAt: at(5) },
      at: at(5)
    });
    const spcId = Object.keys(state.project.specimens)[0];
    state = dispatch(state, { type: 'physicalTest.result.record', projectId, specimenId: spcId, measuredValue: 55.9, unit: 'mm', accepted: true, reason: 'within tolerance', at: at(6) });
    const result = Object.values(state.project.testResults)[0];
    expect(result.withinTolerance).toBe(true);
    expect(result.accepted).toBe(true);

    state = dispatch(state, { type: 'feature.setReleaseLabel', projectId, featureId: strandFeature.id, label: 'ManufacturingValidated', at: at(7) });
    expect(state.project.features[strandFeature.id].confidence).toBe('ManufacturingValidated');
    expect(canSupportManufacturingValidated('Measured')).toBe(true);
    expect(requiresPhysicalTest('Heuristic')).toBe(true);

    state = dispatch(state, { type: 'calibration.measurement.setValidity', projectId, measurementId: msrId, valid: false, rejectionReason: 'operator error', at: at(8) });
    expect(state.project.measurements[msrId].valid).toBe(false);
    expect(parseDocument(serializeDocument(state)).project).toEqual(state.project);
  });

  it('uses measured springback records when present and stays heuristic without them', () => {
    let { state, projectId, at } = base();
    const batch = Object.values(state.project.materials)[0];
    const cal = Object.values(state.project.calibrations)[0];
    const without = springbackFactorPrediction({ batch, diameterMm: 0.81 });
    expect(without.confidence).toBe('Heuristic');
    const withCalibrationOnly = springbackFactorPrediction({ batch, calibration: cal, diameterMm: 0.81 });
    expect(withCalibrationOnly.confidence).toBe('Interpolated');
    state = dispatch(state, { type: 'fixture.add', projectId, fixture: { name: 'Bend', type: 'angle-bend', angleReferenceDeg: 90 }, at: at(3) });
    const fixtureId = Object.keys(state.project.fixtures)[0];
    state = dispatch(state, {
      type: 'calibration.measurement.add',
      projectId,
      measurement: { materialBatchId: batch.id, fixtureId, testType: 'controlled-bend-unload', date: '2026-12-03', operator: 'mahea', specimenId: 'S1', method: 'bend', raw: { bendAngleDeg: 90 }, derived: { springbackFactor: 1.1 }, valid: true, createdAt: at(4) },
      at: at(4)
    });
    const withMeasurements = springbackFactorPrediction({ batch, calibration: cal, diameterMm: 0.81, measurements: state.project.measurements });
    expect(withMeasurements.confidence).toBe('Measured');
    expect(withMeasurements.value).toBeCloseTo(1.1, 12);
  });

  it('parses E8 command-line forms', () => {
    const fixture = withProject(parseCommandLine('fixture Mandrels mandrel mandrels=6,8,10'), 'prj_1');
    expect(fixture.ok && fixture.command.type).toBe('fixture.add');
    const measure = withProject(parseCommandLine('measure batch=mat_1 fixture=fix_1 type=controlled-bend-unload date=2026-12-03 operator=me specimen=S1 method=bend raw_bendAngleDeg=90 derived_springbackFactor=1.1'), 'prj_1');
    expect(measure.ok && measure.command.type).toBe('calibration.measurement.add');
    expect((measure as any).command.measurement.derived.springbackFactor).toBe(1.1);
    const specimen = withProject(parseCommandLine('specimen strand=str_1 batch=mat_1 desc=ring expected=55.92 unit=mm confidence=Exact'), 'prj_1');
    expect(specimen.ok && specimen.command.type).toBe('physicalTest.specimen.add');
    const result = withProject(parseCommandLine('test result spc_1 value=55.9 unit=mm accepted=true reason=ok'), 'prj_1');
    expect(result.ok && result.command.type).toBe('physicalTest.result.record');
    const release = withProject(parseCommandLine('release feat_1 ManufacturingValidated'), 'prj_1');
    expect(release.ok && release.command.type).toBe('feature.setReleaseLabel');
  });

  it('blocks ManufacturingValidated on heuristic-only projects', () => {
    const { state, projectId, at } = base();
    const strandFeature = Object.values(state.project.features).find((f) => f.kind === 'strand')!;
    expect(() => dispatch(state, { type: 'feature.setReleaseLabel', projectId, featureId: strandFeature.id, label: 'ManufacturingValidated', at: at(9) })).toThrow(/accepted physical test/);
  });
});
