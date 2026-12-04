import { describe, expect, it } from 'vitest';
import { parseCommandLine, withProject } from '../src/app/commandLine';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { renderSketch } from '../src/app/sketchGeometry';
import type { JigBoard, SketchObject, StrandObject } from '../src/domain/objects';

function withMaterial() {
  let state = createDocument('Products');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'material.batch.add',
    projectId,
    batch: { supplier: 'ACME', productName: 'CU soft', lot: 'L1', alloy: 'Cu', temper: 'dead-soft', surface: 'bare', nominalDiameterMm: 0.8, measuredDiameterMm: 0.81 },
    at: '2026-12-03T00:00:00.000Z'
  });
  return { state, projectId, materialId: Object.keys(state.project.materials)[0] };
}

describe('E5 product generators', () => {
  it('generates a calibrated ring with strand and jig and replays exactly', () => {
    let { state, projectId, materialId } = withMaterial();
    state = dispatch(state, {
      type: 'product.generate',
      projectId,
      kind: 'ring',
      name: 'Ring 17',
      params: { finger: 17, wire: 0.8 },
      materialBatchId: materialId,
      jig: true,
      at: '2026-12-03T00:00:01.000Z'
    });
    const sketch = Object.values(state.project.objects).find((o): o is SketchObject => o.type === 'sketch')!;
    const strand = Object.values(state.project.objects).find((o): o is StrandObject => o.type === 'strand')!;
    const jig = Object.values(state.project.jigs)[0] as JigBoard;
    const length = renderSketch(sketch).reduce((s, c) => s + c.lengthMm, 0);
    expect(length).toBeCloseTo(2 * Math.PI * ((17 + 0.8) / 2), 6);
    expect(strand.materialBatchId).toBe(materialId);
    expect(jig.pegDiameterMm).toBe(6);
    expect(parseDocument(serializeDocument(state)).project).toEqual(state.project);
  });

  it('generates pendant and cuff with expected curve counts and open cuff length', () => {
    let { state, projectId } = withMaterial();
    state = dispatch(state, { type: 'product.generate', projectId, kind: 'pendant', name: 'P', params: { width: 30, height: 40, bail: 6, corner: 5 }, at: '2026-12-03T00:00:02.000Z' });
    state = dispatch(state, { type: 'product.generate', projectId, kind: 'cuff', name: 'C', params: { wrist: 60, wire: 1.0, gapDeg: 45 }, at: '2026-12-03T00:00:03.000Z' });
    const sketches = Object.values(state.project.objects).filter((o): o is SketchObject => o.type === 'sketch');
    expect(sketches[0].curveIds).toHaveLength(9); // rounded body + bail
    const cuff = sketches[1];
    const cuffLength = renderSketch(cuff).reduce((s, c) => s + c.lengthMm, 0);
    expect(cuffLength).toBeCloseTo((60 + 1.0) * (1 - 45 / 360), 5);
    expect(cuff.curves[cuff.curveIds[0]].closed).toBe(false);
  });

  it('parses product and weave commands', () => {
    const ring = withProject(parseCommandLine('ring finger=17 wire=0.8 name=Band jig=true material=mat_1'), 'prj_1');
    expect(ring.ok && ring.command.type).toBe('product.generate');
    expect(ring.ok && (ring.command as any).jig).toBe(true);
    const weave = withProject(parseCommandLine('weave width=40 height=20 warp=8 weft=6 wire=0.8 pattern=twill2 name=Sample'), 'prj_1');
    expect(weave.ok && weave.command.type).toBe('weave.generate');
    expect(weave.ok && (weave.command as any).pattern).toBe('twill2');
  });
});
