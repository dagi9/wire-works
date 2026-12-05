import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { dxfFromProject } from '../src/export/dxf';
import { mapWeaveToArc } from '../src/features/weave/engine/curvedWeave';
import type { WeaveObject } from '../src/domain/objects';

describe('E10 curved-support weave mapping', () => {
  it('maps rectangular crossings onto a cuff arc preserving over/under and count', () => {
    let state = createDocument('Curved weave');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'weave.generate',
      projectId,
      name: 'Cuff weave',
      widthMm: 40,
      heightMm: 10,
      warpCount: 5,
      weftCount: 3,
      wireDiameterMm: 0.8,
      pattern: 'twill2',
      at: '2026-12-03T00:00:00.000Z'
    });
    const weave = Object.values(state.project.objects).find((o): o is WeaveObject => o.type === 'weave')!;
    const radius = 30;
    const curved = mapWeaveToArc(weave, radius, -22.5, 315);
    expect(curved).toHaveLength(weave.crossingIds.length);
    expect(curved.map((c) => c.over)).toEqual(weave.crossingIds.map((id) => weave.crossings[id].over));
    for (const c of curved) {
      expect(c.angleRad).toBeGreaterThanOrEqual(-22.5 * Math.PI / 180 - 1e-9);
      expect(c.angleRad).toBeLessThanOrEqual((-22.5 + 315) * Math.PI / 180 + 1e-9);
      expect(c.radiusMm).toBeGreaterThan(radius - weave.heightMm / 2 - 1e-9);
      expect(c.radiusMm).toBeLessThan(radius + weave.heightMm / 2 + 1e-9);
    }
    expect(parseDocument(serializeDocument(state)).project).toEqual(state.project);
  });
});

describe('E11 DXF interchange', () => {
  it('exports millimetre DXF entities for sketches and jig pegs', () => {
    let state = createDocument('DXF');
    const projectId = state.project.id;
    state = dispatch(state, { type: 'sketch.add', projectId, name: 'Loop', at: '2026-12-03T00:00:00.000Z' });
    const sketchId = state.project.objectIds[0];
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId,
      kind: 'arc',
      closed: true,
      segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 8, startAngleRad: 0, sweepAngleRad: 2 * Math.PI },
      at: '2026-12-03T00:00:01.000Z'
    });
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId,
      kind: 'line',
      segment: { type: 'line', start: { x: -8, y: 0 }, end: { x: 8, y: 0 } },
      at: '2026-12-03T00:00:02.000Z'
    });
    state = dispatch(state, { type: 'jig.generate', projectId, sketchId, name: 'Jig', at: '2026-12-03T00:00:03.000Z' });
    const dxf = dxfFromProject(state.project);
    expect(dxf).toContain('$INSUNITS');
    expect(dxf).toContain('70\n4'); // millimetres
    expect(dxf).toContain('0\nCIRCLE');
    expect(dxf).toContain('0\nLINE');
    expect(dxf.trim().endsWith('0\nEOF')).toBe(true);
    expect(dxf).toContain('8\njig');
  });
});
