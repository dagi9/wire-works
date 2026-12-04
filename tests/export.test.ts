import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { createExportManifest, geometryHash } from '../src/export/manifest';
import { svgDocumentForProject } from '../src/export/svg';

function earringProject() {
  let state = createDocument('Earring export');
  const projectId = state.project.id;
  state = dispatch(state, { type: 'sketch.add', projectId, name: 'Earring', at: '2026-12-03T00:00:00.000Z' });
  const sketchId = state.project.objectIds[0];
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId,
    kind: 'arc',
    closed: true,
    segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 12, startAngleRad: 0, sweepAngleRad: 2 * Math.PI },
    at: '2026-12-03T00:00:01.000Z'
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId,
    kind: 'line',
    segment: { type: 'line', start: { x: 0, y: 12 }, end: { x: 0, y: 22 } },
    at: '2026-12-03T00:00:02.000Z'
  });
  return state;
}

describe('export manifests and 1:1 SVG', () => {
  it('hashes authoritative geometry deterministically', () => {
    const state = earringProject();
    expect(geometryHash(state.project)).toBe(geometryHash(parseDocument(serializeDocument(state)).project));
  });

  it('records an export manifest in the replayable command log', () => {
    let state = earringProject();
    const projectId = state.project.id;
    const manifest = createExportManifest('svg', 'earring.svg', state.project);
    state = dispatch(state, { type: 'export.add', projectId, manifest, at: '2026-12-03T00:00:03.000Z' });
    expect(state.project.exportIds).toHaveLength(1);
    expect(Object.values(state.project.exports)[0].kind).toBe('svg');
    expect(parseDocument(serializeDocument(state)).project).toEqual(state.project);
  });

  it('emits a 1:1 millimetre SVG with a 100 mm verification bar', () => {
    const svg = svgDocumentForProject(earringProject().project, { title: 'Earring export' });
    expect(svg).toContain('width="');
    expect(svg).toContain('mm" height="');
    expect(svg).toContain('100 mm verification bar');
    expect(svg).toContain('<polyline');
    expect(svg).toContain('fabrication ±0.25 mm');
  });
});
