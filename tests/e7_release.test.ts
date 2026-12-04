import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { createExportManifest, geometryHash } from '../src/export/manifest';
import { csvJigSchedule, stlAsciiFromProject } from '../src/export/interchange';
import { svgDocumentForProject } from '../src/export/svg';
import { renderSketch } from '../src/app/sketchGeometry';
import type { SketchObject, StrandObject, WeaveObject } from '../src/domain/objects';

describe('E7 release integration — product families + weave + jig + interchange', () => {
  it('builds a release-candidate project and replays it deterministically', () => {
    let state = createDocument('E7 release candidate');
    const projectId = state.project.id;
    const at = (n: number) => `2026-12-03T00:00:${String(n).padStart(2, '0')}.000Z`;

    state = dispatch(state, {
      type: 'material.batch.add',
      projectId,
      batch: { supplier: 'ACME', productName: 'CU-ETP soft', lot: 'LOT-7', alloy: 'Cu-ETP', temper: 'dead-soft', surface: 'bare', nominalDiameterMm: 0.8, measuredDiameterMm: 0.81, measuredMassPerMeterG: 4.55 },
      at: at(0)
    });
    const materialId = Object.keys(state.project.materials)[0];
    state = dispatch(state, {
      type: 'calibration.add',
      projectId,
      calibration: { version: 1, materialFamily: 'copper', diameterRangeMm: { min: 0.2, max: 2.0 }, surfaces: ['bare', 'coated'], tempers: ['dead-soft', 'half-hard'], createdAt: at(1), measurements: [] },
      at: at(1)
    });
    state = dispatch(state, { type: 'parameter.add', projectId, name: 'wireDiameter', expression: '0.8', at: at(2) });

    // E3 earring pair
    state = dispatch(state, { type: 'sketch.add', projectId, name: 'Left earring', at: at(3) });
    const leftId = state.project.objectIds[0];
    state = dispatch(state, { type: 'curve.add', projectId, sketchId: leftId, kind: 'arc', segment: { type: 'arc', center: { x: -6, y: 0 }, radiusMm: 10, startAngleRad: -Math.PI / 2, sweepAngleRad: Math.PI }, at: at(4) });
    state = dispatch(state, { type: 'sketch.mirrorX', projectId, sourceSketchId: leftId, name: 'Right earring', at: at(5) });
    const rightId = state.project.objectIds[1];
    state = dispatch(state, { type: 'strand.add', projectId, sketchId: leftId, materialBatchId: materialId, at: at(6) });
    state = dispatch(state, { type: 'strand.add', projectId, sketchId: rightId, materialBatchId: materialId, at: at(7) });

    // E5 product families
    state = dispatch(state, { type: 'product.generate', projectId, kind: 'ring', name: 'Ring 17', params: { finger: 17, wire: 0.8 }, materialBatchId: materialId, jig: true, at: at(8) });
    state = dispatch(state, { type: 'product.generate', projectId, kind: 'pendant', name: 'Pendant', params: { width: 30, height: 40, bail: 6, corner: 5 }, materialBatchId: materialId, at: at(9) });
    state = dispatch(state, { type: 'product.generate', projectId, kind: 'cuff', name: 'Cuff', params: { wrist: 60, wire: 1.0, gapDeg: 45 }, materialBatchId: materialId, jig: true, at: at(10) });

    // E6 weave
    state = dispatch(state, { type: 'weave.generate', projectId, name: 'Cuff weave', widthMm: 40, heightMm: 20, warpCount: 8, weftCount: 6, wireDiameterMm: 0.8, pattern: 'twill2', at: at(11) });

    // E4 interchange manifests
    for (const [kind, fileName, n] of [['svg', 'release.svg', 12], ['csv', 'release-jigs.csv', 13], ['stl', 'release.stl', 14]] as const) {
      state = dispatch(state, { type: 'export.add', projectId, manifest: createExportManifest(kind as any, fileName, state.project, kind === 'stl' ? { note: 'STL has no units; manifest records millimetres' } : undefined), at: at(n) });
    }

    const reopened = parseDocument(serializeDocument(state));
    expect(reopened.project).toEqual(state.project);
    expect(geometryHash(reopened.project)).toBe(geometryHash(state.project));

    const objects = Object.values(state.project.objects);
    const sketches = objects.filter((o): o is SketchObject => o.type === 'sketch');
    const strands = objects.filter((o): o is StrandObject => o.type === 'strand');
    const weaves = objects.filter((o): o is WeaveObject => o.type === 'weave');
    expect(sketches.length).toBe(5); // earring L/R + ring + pendant + cuff
    expect(strands.length).toBe(5); // earring pair + ring + pendant + cuff
    expect(weaves).toHaveLength(1);
    expect(Object.keys(state.project.jigs).length).toBe(2);
    expect(state.project.exportIds).toHaveLength(3);

    const svg = svgDocumentForProject(state.project);
    const csv = csvJigSchedule(state.project);
    const stl = stlAsciiFromProject(state.project, 0.8, 6);
    expect(svg).toContain('100 mm verification bar');
    expect(csv.trim().split('\n').length).toBeGreaterThan(2);
    expect(stl.startsWith('solid wireworks')).toBe(true);
    const left = state.project.objects[leftId] as SketchObject;
    expect(renderSketch(left).length).toBeGreaterThan(0);
  });
});
