import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { createExportManifest, geometryHash } from '../src/export/manifest';
import { svgDocumentForProject } from '../src/export/svg';
import { renderSketch } from '../src/app/sketchGeometry';
import type { JigBoard, SketchObject, StrandObject } from '../src/domain/objects';

function g02EarringPair() {
  let state = createDocument('G02 freeform earring pair');
  const projectId = state.project.id;
  const at = (n: number) => `2026-12-03T00:00:${String(n).padStart(2, '0')}.000Z`;
  state = dispatch(state, {
    type: 'material.batch.add',
    projectId,
    batch: {
      supplier: 'ACME',
      productName: 'CU-ETP soft',
      lot: 'LOT-001',
      alloy: 'Cu-ETP',
      temper: 'dead-soft',
      surface: 'bare',
      nominalDiameterMm: 0.8,
      measuredDiameterMm: 0.81,
      measuredMassPerMeterG: 4.55
    },
    at: at(0)
  });
  const materialId = Object.keys(state.project.materials)[0];
  state = dispatch(state, {
    type: 'calibration.add',
    projectId,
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
  state = dispatch(state, { type: 'parameter.add', projectId, name: 'wireDiameter', expression: '0.8', at: at(2) });
  state = dispatch(state, { type: 'sketch.add', projectId, name: 'Left earring', at: at(3) });
  const leftId = state.project.objectIds[0];
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId: leftId,
    kind: 'arc',
    segment: { type: 'arc', center: { x: -6, y: 0 }, radiusMm: 10, startAngleRad: -Math.PI / 2, sweepAngleRad: Math.PI },
    at: at(4)
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId: leftId,
    kind: 'line',
    segment: { type: 'line', start: { x: -6, y: 10 }, end: { x: -6, y: 20 } },
    at: at(5)
  });
  state = dispatch(state, { type: 'sketch.mirrorX', projectId, sourceSketchId: leftId, name: 'Right earring', at: at(6) });
  const rightId = state.project.objectIds[1];
  state = dispatch(state, { type: 'strand.add', projectId, sketchId: leftId, name: 'Left strand', materialBatchId: materialId, at: at(7) });
  state = dispatch(state, { type: 'strand.add', projectId, sketchId: rightId, name: 'Right strand', materialBatchId: materialId, at: at(8) });
  state = dispatch(state, { type: 'jig.generate', projectId, sketchId: leftId, name: 'Left forming jig', at: at(9) });
  const manifest = createExportManifest('svg', 'g02-earring-pair.svg', state.project);
  state = dispatch(state, { type: 'export.add', projectId, manifest, at: at(10) });
  return { state, leftId, rightId, materialId };
}

describe('E3 golden path G02 — freeform mirrored earring pair', () => {
  it('builds, replays deterministically and exports with a jig', () => {
    const { state, leftId, rightId } = g02EarringPair();
    const reopened = parseDocument(serializeDocument(state));
    expect(reopened.project).toEqual(state.project);
    expect(geometryHash(reopened.project)).toBe(geometryHash(state.project));

    const left = state.project.objects[leftId] as SketchObject;
    const right = state.project.objects[rightId] as SketchObject;
    const leftLength = renderSketch(left).reduce((s, c) => s + c.lengthMm, 0);
    const rightLength = renderSketch(right).reduce((s, c) => s + c.lengthMm, 0);
    expect(rightLength).toBeCloseTo(leftLength, 9);
    expect(leftLength).toBeGreaterThan(30);

    const strands = Object.values(state.project.objects).filter((o): o is StrandObject => o.type === 'strand');
    expect(strands).toHaveLength(2);
    expect(new Set(strands.map((s) => s.sketchId))).toEqual(new Set([leftId, rightId]));

    const jig = Object.values(state.project.jigs)[0] as JigBoard;
    expect(jig.boardThicknessMm).toBe(12);
    expect(jig.pegDiameterMm).toBe(6);
    expect(jig.pegIds.length).toBeGreaterThan(2);
    expect(jig.operations.map((o) => o.seq)).toEqual([1, 2, 3, 4, 5]);
    for (const peg of Object.values(jig.pegs)) {
      expect(peg.cutLengthMm).toBeGreaterThanOrEqual(20);
      expect(peg.cutLengthMm).toBeLessThanOrEqual(60);
      expect(peg.diameterMm).toBe(6);
    }

    const exportRecord = Object.values(state.project.exports)[0];
    expect(exportRecord.kind).toBe('svg');
    expect(exportRecord.materialBatchIds).toHaveLength(1);
    const svg = svgDocumentForProject(state.project, { title: state.project.name });
    expect(svg).toContain('100 mm verification bar');
    expect(svg).toContain('<polyline');
  });
});
