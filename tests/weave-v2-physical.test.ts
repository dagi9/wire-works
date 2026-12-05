import { describe, expect, it } from 'vitest';
import { parseCommandLine } from '../src/app/commandLine';
import { createDocument, dispatch } from '../src/document/store';
import { runMakeability } from '../src/domain/makeability';
import type { WeaveObject } from '../src/domain/objects';
import { WEAVE_MEASUREMENTS, measurementsForTechnique, predictWeaveMeasurement, weaveVerification } from '../src/features/weave/engine/measurements';

const AT = '2026-12-05T00:00:00.000Z';

const BATCH = {
  supplier: 'Metal',
  productName: 'Copper',
  lot: 'L-1',
  alloy: 'Cu',
  temper: 'dead-soft' as const,
  surface: 'bare' as const,
  nominalDiameterMm: 0.8
};

function weaveProject() {
  let state = createDocument('Weave physical test');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'material.batch.add',
    projectId,
    batchId: 'mat_cu',
    batch: BATCH,
    at: AT
  });
  state = dispatch(state, {
    type: 'weave.generate',
    projectId,
    version: 2,
    weaveId: 'wv_panel',
    featureId: 'feat_panel',
    name: 'Panel',
    widthMm: 40,
    heightMm: 30,
    warpCount: 8,
    weftCount: 6,
    wireDiameterMm: 0.8,
    baseWireMm: 1,
    weaveWireMm: 0.8,
    pattern: 'plain',
    at: AT
  });
  return state;
}

function weaveOf(state: ReturnType<typeof weaveProject>): WeaveObject {
  const weave = state.project.objects['wv_panel'];
  if (!weave || weave.type !== 'weave') throw new Error('no weave');
  return weave;
}

describe('weave — bench measurements', () => {
  it('predicts the quantities the maker can measure', () => {
    const state = weaveProject();
    const metrics = weaveOf(state).metrics!;
    expect(metrics).toBeDefined();
    // The band is at least as tall as asked for, and the picks fill the panel.
    expect(metrics.bandWidthMm).toBeGreaterThanOrEqual(30);
    expect(metrics.pickPitchMm).toBeCloseTo(40 / 6, 6);
    // The base wires open where the weaving wire dives.
    expect(metrics.diveGapMm).toBeGreaterThanOrEqual(metrics.basePitchMm - 1);
    expect(metrics.weftLengthMm).toBeGreaterThan(40);
    expect(metrics.panelLengthMm).toBe(40);
  });

  it('labels the predictions as heuristic — they need a test piece', () => {
    const state = weaveProject();
    const metrics = weaveOf(state).metrics!;
    for (const entry of measurementsForTechnique('weave')) {
      const prediction = predictWeaveMeasurement(metrics, entry.kind);
      expect(prediction.value).toBeCloseTo(metrics[entry.kind] as number, 6);
      expect(prediction.unit).toBe('mm');
      expect(prediction.confidence).toBe('Heuristic');
      expect(prediction.note).toBeTruthy();
    }
  });
});

describe('weave — physical test', () => {
  it('fills the expectation from the solver when a test piece is made', () => {
    let state = weaveProject();
    state = dispatch(state, {
      type: 'physicalTest.specimen.add',
      projectId: state.project.id,
      specimenId: 'spc_panel',
      specimen: {
        description: 'Panel — band width',
        featureId: 'feat_panel',
        materialBatchId: 'mat_cu',
        quantity: 'bandWidthMm',
        createdAt: AT
      },
      at: AT
    });
    const specimen = state.project.specimens['spc_panel'];
    const metrics = weaveOf(state).metrics!;
    expect(specimen.quantity).toBe('bandWidthMm');
    expect(specimen.expected?.value).toBeCloseTo(metrics.bandWidthMm, 6);
    expect(specimen.expected?.confidence).toBe('Heuristic');
  });

  it('accepts a result that agrees with the prediction', () => {
    let state = weaveProject();
    state = dispatch(state, {
      type: 'physicalTest.specimen.add',
      projectId: state.project.id,
      specimenId: 'spc_panel',
      specimen: {
        description: 'Panel — band width',
        featureId: 'feat_panel',
        materialBatchId: 'mat_cu',
        quantity: 'bandWidthMm',
        createdAt: AT
      },
      at: AT
    });
    const expected = state.project.specimens['spc_panel'].expected!.value;
    state = dispatch(state, {
      type: 'physicalTest.result.record',
      projectId: state.project.id,
      specimenId: 'spc_panel',
      measuredValue: expected + 0.05,
      unit: 'mm',
      at: AT
    });
    const result = Object.values(state.project.testResults)[0];
    expect(result.accepted).toBe(true);
    expect(result.withinTolerance).toBe(true);
    expect(result.error).toBeCloseTo(0.05, 6);
  });

  it('does not accept a result outside the fabrication tolerance', () => {
    let state = weaveProject();
    state = dispatch(state, {
      type: 'physicalTest.specimen.add',
      projectId: state.project.id,
      specimenId: 'spc_panel',
      specimen: {
        description: 'Panel — band width',
        featureId: 'feat_panel',
        materialBatchId: 'mat_cu',
        quantity: 'bandWidthMm',
        createdAt: AT
      },
      at: AT
    });
    const expected = state.project.specimens['spc_panel'].expected!.value;
    state = dispatch(state, {
      type: 'physicalTest.result.record',
      projectId: state.project.id,
      specimenId: 'spc_panel',
      measuredValue: expected + 5,
      unit: 'mm',
      at: AT
    });
    const result = Object.values(state.project.testResults)[0];
    expect(result.accepted).toBe(false);
    expect(result.withinTolerance).toBe(false);
    expect(() =>
      dispatch(state, {
        type: 'physicalTest.result.record',
        projectId: state.project.id,
        specimenId: 'spc_panel',
        measuredValue: expected + 5,
        unit: 'mm',
        accepted: true,
        at: AT
      })
    ).toThrow(/outside fabrication tolerance/);
  });

  it('refuses to label the panel as validated before a physical test', () => {
    const state = weaveProject();
    expect(() =>
      dispatch(state, {
        type: 'feature.setReleaseLabel',
        projectId: state.project.id,
        featureId: 'feat_panel',
        label: 'ManufacturingValidated',
        at: AT
      })
    ).toThrow(/physical test/);
  });

  it('labels the panel as validated once the bench agrees', () => {
    let state = weaveProject();
    state = dispatch(state, {
      type: 'physicalTest.specimen.add',
      projectId: state.project.id,
      specimenId: 'spc_panel',
      specimen: {
        description: 'Panel — band width',
        featureId: 'feat_panel',
        materialBatchId: 'mat_cu',
        quantity: 'bandWidthMm',
        createdAt: AT
      },
      at: AT
    });
    const expected = state.project.specimens['spc_panel'].expected!.value;
    state = dispatch(state, {
      type: 'physicalTest.result.record',
      projectId: state.project.id,
      specimenId: 'spc_panel',
      measuredValue: expected,
      unit: 'mm',
      at: AT
    });
    state = dispatch(state, {
      type: 'feature.setReleaseLabel',
      projectId: state.project.id,
      featureId: 'feat_panel',
      label: 'ManufacturingValidated',
      at: AT
    });
    expect(state.project.features['feat_panel'].confidence).toBe('ManufacturingValidated');
  });
});

describe('weave — material batch', () => {
  it('reports an unverified panel in the design health', () => {
    let state = weaveProject();
    const findings = runMakeability(state.project, { only: ['weaveUnverified'] });
    expect(findings).toHaveLength(1);
    expect(findings[0].entityKind).toBe('weave');
    expect(findings[0].entityId).toBe('wv_panel');
    expect(findings[0].confidence).toBe('Heuristic');
    expect(findings[0].severity).toBe('warn');

    state = dispatch(state, {
      type: 'physicalTest.specimen.add',
      projectId: state.project.id,
      specimenId: 'spc_panel',
      specimen: {
        description: 'Panel — band width',
        featureId: 'feat_panel',
        materialBatchId: 'mat_cu',
        quantity: 'bandWidthMm',
        createdAt: AT
      },
      at: AT
    });
    const expected = state.project.specimens['spc_panel'].expected!.value;
    state = dispatch(state, {
      type: 'physicalTest.result.record',
      projectId: state.project.id,
      specimenId: 'spc_panel',
      measuredValue: expected,
      unit: 'mm',
      at: AT
    });
    expect(runMakeability(state.project, { only: ['weaveUnverified'] })).toHaveLength(0);
  });

  it('says that the panel is only a prediction until the bench confirms it', () => {
    let state = weaveProject();
    expect(weaveVerification(state.project, weaveOf(state)).verified).toBe(false);
    state = dispatch(state, {
      type: 'physicalTest.specimen.add',
      projectId: state.project.id,
      specimenId: 'spc_panel',
      specimen: {
        description: 'Panel — band width',
        featureId: 'feat_panel',
        materialBatchId: 'mat_cu',
        quantity: 'bandWidthMm',
        createdAt: AT
      },
      at: AT
    });
    const expected = state.project.specimens['spc_panel'].expected!.value;
    state = dispatch(state, {
      type: 'physicalTest.result.record',
      projectId: state.project.id,
      specimenId: 'spc_panel',
      measuredValue: expected + 0.02,
      unit: 'mm',
      at: AT
    });
    const verification = weaveVerification(state.project, weaveOf(state));
    expect(verification.verified).toBe(true);
    expect(verification.specimenId).toBe('spc_panel');
  });

  it('links the panel to the batch it is cut from', () => {
    let state = weaveProject();
    state = dispatch(state, {
      type: 'weave.setMaterialBatch',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      materialBatchId: 'mat_cu',
      at: AT
    });
    expect(weaveOf(state).materialBatchId).toBe('mat_cu');
    // The batch survives a parameter change.
    state = dispatch(state, {
      type: 'weave.setParam',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      changes: { widthMm: 50 },
      at: AT
    });
    expect(weaveOf(state).materialBatchId).toBe('mat_cu');
  });

  it('rejects an unknown batch', () => {
    const state = weaveProject();
    expect(() =>
      dispatch(state, {
        type: 'weave.setMaterialBatch',
        projectId: state.project.id,
        weaveId: 'wv_panel',
        materialBatchId: 'mat_nope',
        at: AT
      })
    ).toThrow(/Unknown material batch/);
  });

  it('validates the panel through an accepted result for its batch', () => {
    let state = weaveProject();
    state = dispatch(state, {
      type: 'weave.setMaterialBatch',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      materialBatchId: 'mat_cu',
      at: AT
    });
    // A test piece of the same wire, but not of the panel itself.
    state = dispatch(state, {
      type: 'physicalTest.specimen.add',
      projectId: state.project.id,
      specimenId: 'spc_wire',
      specimen: {
        description: 'Wire test piece',
        materialBatchId: 'mat_cu',
        createdAt: AT
      },
      at: AT
    });
    state = dispatch(state, {
      type: 'physicalTest.result.record',
      projectId: state.project.id,
      specimenId: 'spc_wire',
      measuredValue: 1,
      unit: 'mm',
      accepted: true,
      at: AT
    });
    state = dispatch(state, {
      type: 'feature.setReleaseLabel',
      projectId: state.project.id,
      featureId: 'feat_panel',
      label: 'ManufacturingValidated',
      at: AT
    });
    expect(state.project.features['feat_panel'].confidence).toBe('ManufacturingValidated');
  });
});

describe('weave — command line', () => {
  it('links a batch to a weave', () => {
    const result = parseCommandLine('weave batch wv_panel mat_cu');
    expect(result.ok).toBe(true);
    expect(result.ok && (result.command as { type: string }).type).toBe('weave.setMaterialBatch');
    expect(result.ok && (result.command as { materialBatchId?: string }).materialBatchId).toBe('mat_cu');
  });

  it('clears the batch of a weave', () => {
    const result = parseCommandLine('weave batch wv_panel none');
    expect(result.ok).toBe(true);
    expect(result.ok && (result.command as { materialBatchId?: string }).materialBatchId).toBeUndefined();
  });

  it('names the quantity on a specimen', () => {
    const result = parseCommandLine('specimen desc="Panel" batch=mat_cu feature=feat_panel quantity=bandWidthMm');
    expect(result.ok).toBe(true);
    expect(result.ok && (result.command as unknown as { specimen: { quantity?: string } }).specimen.quantity).toBe('bandWidthMm');
  });

  it('lets the bench decide a test result', () => {
    const result = parseCommandLine('test result spc_panel value=30.1');
    expect(result.ok).toBe(true);
    expect(result.ok && (result.command as { accepted?: boolean }).accepted).toBeUndefined();
  });
});
