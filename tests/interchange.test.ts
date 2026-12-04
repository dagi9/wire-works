import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { createExportManifest } from '../src/export/manifest';
import { csvJigSchedule, jigBoards, stlAsciiFromProject, stepAp242Bytes } from '../src/export/interchange';
import type { GeometryKernel, CurveHandle } from '../src/geometry/kernel';
import type { ObjectId } from '../src/domain/ids';
import type { Vec2 } from '../src/math/vector';

function projectWithJig() {
  let state = createDocument('Interchange');
  const projectId = state.project.id;
  const at = (n: number) => `2026-12-03T00:00:${String(n).padStart(2, '0')}.000Z`;
  state = dispatch(state, { type: 'sketch.add', projectId, name: 'Loop', at: at(0) });
  const sketchId = state.project.objectIds[0];
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId,
    kind: 'arc',
    closed: true,
    segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 8, startAngleRad: 0, sweepAngleRad: 2 * Math.PI },
    at: at(1)
  });
  state = dispatch(state, { type: 'jig.generate', projectId, sketchId, name: 'Loop jig', at: at(2) });
  return state;
}

describe('E4 interchange exports', () => {
  it('exports a CSV peg schedule for every jig', () => {
    const state = projectWithJig();
    const csv = csvJigSchedule(state.project);
    expect(csv.split('\n')[0]).toBe('jigId,jigName,pegId,role,xMm,yMm,diameterMm,exposedLengthMm,cutLengthMm,boardThicknessMm');
    const rows = csv.trim().split('\n').slice(1);
    expect(rows.length).toBe(jigBoards(state.project)[0].pegIds.length);
    expect(rows[0]).toContain(',6.000,');
    expect(rows[0]).toContain(',12.000');
  });

  it('exports ASCII STL as a derived mesh and requires a manifest for units', () => {
    const state = projectWithJig();
    const stl = stlAsciiFromProject(state.project, 0.8, 6);
    expect(stl.startsWith('solid wireworks')).toBe(true);
    expect(stl.trim().endsWith('endsolid wireworks')).toBe(true);
    expect(stl).toContain('facet normal');
    const manifest = createExportManifest('stl', 'loop.stl', state.project, { note: 'STL has no units; manifest records millimetres' });
    expect(manifest.units.length).toBe('mm');
    expect(manifest.note).toContain('no units');
  });

  it('routes STEP AP242 through the geometry kernel boundary', async () => {
    const state = projectWithJig();
    const bytes = new TextEncoder().encode('ISO-10303-242');
    const fakeKernel: GeometryKernel = {
      async arcLengthMm(_c: CurveHandle) { return 0; },
      async pointAt(_c: CurveHandle, _u: number): Promise<Vec2> { return { x: 0, y: 0 }; },
      async tangentAt(_c: CurveHandle, _u: number): Promise<Vec2> { return { x: 1, y: 0 }; },
      async curvatureAt(_c: CurveHandle, _u: number) { return 0; },
      async sweepSolid(_c: CurveHandle, _d: number): Promise<ObjectId> { return 'sol_fake'; },
      async exportStepAp242(ids: ObjectId[]) {
        expect(ids.length).toBeGreaterThan(0);
        return bytes;
      }
    };
    const out = await stepAp242Bytes(fakeKernel, state.project);
    expect(new TextDecoder().decode(out)).toBe('ISO-10303-242');

    const manifest = createExportManifest('step-ap242', 'loop.step', state.project);
    const withExport = dispatch(state, { type: 'export.add', projectId: state.project.id, manifest, at: '2026-12-03T00:00:09.000Z' });
    expect(parseDocument(serializeDocument(withExport)).project).toEqual(withExport.project);
  });
});
