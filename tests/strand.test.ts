import { describe, expect, it } from 'vitest';
import { parseCommandLine, withProject } from '../src/app/commandLine';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { arcLengthMm, mirrorSegmentX, type Curve } from '../src/geometry/curves';
import { renderSketch } from '../src/app/sketchGeometry';
import type { SketchObject, StrandObject } from '../src/domain/objects';

function baseState() {
  let state = createDocument('Pair');
  const projectId = state.project.id;
  state = dispatch(state, { type: 'sketch.add', projectId, name: 'Left earring', at: '2026-12-03T00:00:00.000Z' });
  const sketchId = state.project.objectIds[0];
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId,
    kind: 'arc',
    segment: { type: 'arc', center: { x: 5, y: 0 }, radiusMm: 8, startAngleRad: 0, sweepAngleRad: Math.PI },
    at: '2026-12-03T00:00:01.000Z'
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId,
    kind: 'line',
    segment: { type: 'line', start: { x: -3, y: 8 }, end: { x: 13, y: 8 } },
    at: '2026-12-03T00:00:02.000Z'
  });
  return { state, sketchId, projectId };
}

describe('strand and mirrored pair modelling', () => {
  it('creates a strand bound to a sketch and material batch, and replays exactly', () => {
    let { state, sketchId, projectId } = baseState();
    state = dispatch(state, {
      type: 'material.batch.add',
      projectId,
      batch: {
        supplier: 'ACME',
        productName: 'CU soft',
        lot: 'L1',
        alloy: 'Cu',
        temper: 'dead-soft',
        surface: 'bare',
        nominalDiameterMm: 0.8,
        measuredDiameterMm: 0.81
      },
      at: '2026-12-03T00:00:03.000Z'
    });
    const materialId = Object.keys(state.project.materials)[0];
    state = dispatch(state, { type: 'strand.add', projectId, sketchId, name: 'Left strand', materialBatchId: materialId, at: '2026-12-03T00:00:04.000Z' });
    const strand = Object.values(state.project.objects).find((o): o is StrandObject => o.type === 'strand')!;
    expect(strand.sketchId).toBe(sketchId);
    expect(strand.materialBatchId).toBe(materialId);
    expect(parseDocument(serializeDocument(state)).project).toEqual(state.project);
  });

  it('mirrors a sketch across the Y axis and preserves arc length', () => {
    let { state, sketchId, projectId } = baseState();
    state = dispatch(state, { type: 'sketch.mirrorX', projectId, sourceSketchId: sketchId, name: 'Right earring', at: '2026-12-03T00:00:05.000Z' });
    const source = state.project.objects[sketchId] as SketchObject;
    const targetId = state.project.objectIds[1];
    const target = state.project.objects[targetId] as SketchObject;
    expect(target.curveIds).toHaveLength(2);
    const sourceLength = renderSketch(source).reduce((sum, c) => sum + c.lengthMm, 0);
    const targetLength = renderSketch(target).reduce((sum, c) => sum + c.lengthMm, 0);
    expect(targetLength).toBeCloseTo(sourceLength, 9);
    const arc = target.curves[target.curveIds[0]];
    expect(arc.segment.type).toBe('arc');
    if (arc.segment.type === 'arc') expect(arc.segment.center.x).toBeCloseTo(-5, 12);
    expect(parseDocument(serializeDocument(state)).project).toEqual(state.project);
  });

  it('mirrors segments mathematically', () => {
    const curve: Curve = {
      id: 'c',
      kind: 'arc',
      closed: false,
      segment: { type: 'arc', center: { x: 2, y: 1 }, radiusMm: 4, startAngleRad: 0.3, sweepAngleRad: 1.2 }
    };
    const mirrored = mirrorSegmentX(curve.segment);
    expect(arcLengthMm({ ...curve, segment: mirrored })).toBeCloseTo(arcLengthMm(curve), 12);
  });

  it('parses strand and mirror against the active sketch', () => {
    const strand = withProject(parseCommandLine('strand Left strand'), 'prj_1', 'sk_active');
    expect(strand.ok && (strand.command as any).sketchId).toBe('sk_active');
    const mirror = withProject(parseCommandLine('mirror Right earring'), 'prj_1', 'sk_active');
    expect(mirror.ok && (mirror.command as any).sourceSketchId).toBe('sk_active');
  });
});
