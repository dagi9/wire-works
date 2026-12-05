import { createDocument, dispatch, type DocumentState } from '../../src/document/store';
import type { CurveSegment } from '../../src/geometry/curves';

/**
 * Golden project G04 — a stone held by a wrapped wire frame.
 *
 * The fixture is the regression anchor of the E22 makeability engine: it is a
 * *healthy* design, so `runMakeability` has to stay silent about it. Every
 * object id is fixed, so the fixture is byte-stable across runs.
 *
 * Layout (millimetres):
 *
 *   - stone 8 × 6 × 4 at the origin;
 *   - a wrapped wire frame: a 10 × 8 rounded rectangle (2 mm corner radius)
 *     around the stone, so the wire never passes through the stone;
 *   - a bead with a 1.0 mm bore that passes 0.8 mm wire;
 *   - a resin cavity that fully contains the frame;
 *   - a wrap-post finding with a 5 mm hole (6 × wire Ø).
 */

export const GOLDEN_STONE_WRAP_NAME = 'G04 stone and wrapped wire';

export const GOLDEN_WIRE_DIAMETER_MM = 0.8;

/** The wire frame: four straights joined by four 2 mm arcs. */
export const GOLDEN_FRAME_SEGMENTS: CurveSegment[] = [
  { type: 'line', start: { x: -3, y: 4 }, end: { x: 3, y: 4 } },
  { type: 'arc', center: { x: 3, y: 2 }, radiusMm: 2, startAngleRad: Math.PI / 2, sweepAngleRad: -Math.PI / 2 },
  { type: 'line', start: { x: 5, y: 2 }, end: { x: 5, y: -2 } },
  { type: 'arc', center: { x: 3, y: -2 }, radiusMm: 2, startAngleRad: 0, sweepAngleRad: -Math.PI / 2 },
  { type: 'line', start: { x: 3, y: -4 }, end: { x: -3, y: -4 } },
  { type: 'arc', center: { x: -3, y: -2 }, radiusMm: 2, startAngleRad: -Math.PI / 2, sweepAngleRad: -Math.PI / 2 },
  { type: 'line', start: { x: -5, y: -2 }, end: { x: -5, y: 2 } },
  { type: 'arc', center: { x: -3, y: 2 }, radiusMm: 2, startAngleRad: Math.PI, sweepAngleRad: -Math.PI / 2 }
];

export interface GoldenStoneWrap {
  state: DocumentState;
  ids: {
    projectId: string;
    sketchId: string;
    curveIds: string[];
    materialId: string;
    stoneId: string;
    beadId: string;
    resinId: string;
    findingId: string;
  };
}

/** Build the golden project from scratch, through the command log only. */
export function buildGoldenStoneWrap(): GoldenStoneWrap {
  let state = createDocument(GOLDEN_STONE_WRAP_NAME);
  const projectId = state.project.id;
  const at = (n: number) => `2026-12-05T00:00:${String(n).padStart(2, '0')}.000Z`;

  state = dispatch(state, {
    type: 'material.batch.add',
    projectId,
    batchId: 'mat_g04',
    batch: {
      supplier: 'ACME',
      productName: 'CU-ETP dead-soft',
      lot: 'LOT-G04',
      alloy: 'Cu-ETP',
      temper: 'dead-soft',
      surface: 'bare',
      nominalDiameterMm: GOLDEN_WIRE_DIAMETER_MM,
      measuredDiameterMm: 0.8,
      stockLengthMm: 5000
    },
    at: at(0)
  });

  state = dispatch(state, {
    type: 'calibration.add',
    projectId,
    calibrationId: 'cal_g04',
    calibration: {
      version: 1,
      materialFamily: 'copper',
      diameterRangeMm: { min: 0.2, max: 2.0 },
      surfaces: ['bare', 'coated'],
      tempers: ['dead-soft', 'half-hard'],
      createdAt: at(1),
      measurements: []
    },
    at: at(1)
  });

  state = dispatch(state, {
    type: 'parameter.add',
    projectId,
    parameterId: 'par_g04_wire',
    name: 'wireDiameter',
    expression: String(GOLDEN_WIRE_DIAMETER_MM),
    at: at(2)
  });

  state = dispatch(state, {
    type: 'sketch.add',
    projectId,
    sketchId: 'sk_g04_frame',
    featureId: 'feat_g04_frame',
    name: 'Wrapped frame',
    at: at(3)
  });

  const curveIds: string[] = [];
  GOLDEN_FRAME_SEGMENTS.forEach((segment, index) => {
    const curveId = `crv_g04_${index}`;
    curveIds.push(curveId);
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId: 'sk_g04_frame',
      curveId,
      kind: segment.type,
      segment,
      at: at(4 + index)
    });
  });

  state = dispatch(state, {
    type: 'strand.add',
    projectId,
    strandId: 'str_g04_frame',
    featureId: 'feat_g04_strand',
    sketchId: 'sk_g04_frame',
    name: 'Frame strand',
    materialBatchId: 'mat_g04',
    at: at(12)
  });

  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_g04_stone',
    featureId: 'feat_g04_stone',
    spec: { kind: 'stone', name: 'Amethyst', position: { x: 0, y: 0 }, widthMm: 8, heightMm: 6, depthMm: 4 },
    at: at(13)
  });

  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_g04_bead',
    featureId: 'feat_g04_bead',
    spec: { kind: 'bead', name: 'Amber', position: { x: 30, y: 0 }, outerDiameterMm: 4, holeDiameterMm: 1 },
    at: at(14)
  });

  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_g04_resin',
    featureId: 'feat_g04_resin',
    spec: { kind: 'resin', name: 'Resin bed', position: { x: 0, y: 0 }, widthMm: 30, heightMm: 20, depthMm: 4, layerCount: 2 },
    at: at(15)
  });

  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_g04_finding',
    featureId: 'feat_g04_finding',
    spec: {
      kind: 'finding',
      name: 'Wrap post',
      position: { x: 0, y: -12 },
      findingType: 'bail',
      wireDiameterMm: GOLDEN_WIRE_DIAMETER_MM,
      lengthMm: 12,
      holeDiameterMm: 5
    },
    at: at(16)
  });

  return {
    state,
    ids: {
      projectId,
      sketchId: 'sk_g04_frame',
      curveIds,
      materialId: 'mat_g04',
      stoneId: 'cmp_g04_stone',
      beadId: 'cmp_g04_bead',
      resinId: 'cmp_g04_resin',
      findingId: 'cmp_g04_finding'
    }
  };
}
