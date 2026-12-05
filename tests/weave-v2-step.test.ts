import { describe, expect, it } from 'vitest';
import { createDocument, dispatch } from '../src/document/store';
import { stepBytes, samplePathElements } from '../src/export/step';
import { stepAp242Bytes } from '../src/export/interchange';
import { UnimplementedGeometryKernel } from '../src/geometry/kernel';

const AT = '2026-12-05T00:00:00.000Z';

function weaveProject() {
  let state = createDocument('Step export');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'weave.generate',
    projectId,
    version: 2,
    weaveId: 'wv_panel',
    featureId: 'feat_panel',
    name: 'Panel',
    widthMm: 40,
    heightMm: 30,
    warpCount: 4,
    weftCount: 4,
    wireDiameterMm: 0.8,
    baseWireMm: 1,
    weaveWireMm: 0.8,
    pattern: 'plain',
    at: AT
  });
  return state.project;
}

/** The entity ids of the file, so a reference can be checked. */
function entityIds(text: string): Set<number> {
  const ids = new Set<number>();
  for (const match of text.matchAll(/^#(\d+) = /gm)) ids.add(Number(match[1]));
  return ids;
}

describe('weave — STEP export', () => {
  it('writes a well formed STEP file', () => {
    const text = stepBytes(weaveProject());
    expect(text.startsWith('ISO-10303-21;\nHEADER;')).toBe(true);
    expect(text).toContain("FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 3 1 1 1 }'));");
    expect(text.trimEnd().endsWith('END-ISO-10303-21;')).toBe(true);
    // Every data line is an entity, and every reference points at one.
    const data = text.slice(text.indexOf('DATA;') + 5, text.indexOf('ENDSEC;', text.indexOf('DATA;')));
    const ids = entityIds(text);
    expect(ids.size).toBeGreaterThan(10);
    for (const line of data.split('\n')) {
      if (!line.trim()) continue;
      expect(line).toMatch(/^#\d+ = .+;$/);
    }
    for (const match of text.matchAll(/#(\d+)/g)) {
      expect(ids.has(Number(match[1]))).toBe(true);
    }
  });

  it('carries the solved strands of the panel as 3D curves', () => {
    const text = stepBytes(weaveProject());
    // 4 base wires + 4 weaving wires, each a B-spline centreline.
    const curves = text.match(/B_SPLINE_CURVE_WITH_KNOTS/g) ?? [];
    expect(curves).toHaveLength(8);
    expect(text).toContain("GEOMETRIC_CURVE_SET('Panel'");
    expect(text).toContain('base wire 1');
    expect(text).toContain('weaving wire 1');
    // The millimetre unit is the one of the app.
    expect(text).toContain('SI_UNIT(.MILLI.,.METRE.)');
  });

  it('keeps the dive of the weaving wire in the curve', () => {
    let state = createDocument('Step export legacy');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      weaveId: 'wv_legacy',
      featureId: 'feat_legacy',
      name: 'Legacy',
      widthMm: 30,
      heightMm: 20,
      warpCount: 3,
      weftCount: 3,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: AT
    });
    const text = stepBytes(state.project);
    expect(text).toContain('base wire 1');
    expect(text.match(/B_SPLINE_CURVE_WITH_KNOTS/g)?.length).toBe(6);
  });

  it('falls back to the portable writer when the native kernel cannot write', async () => {
    const bytes = await stepAp242Bytes(new UnimplementedGeometryKernel(), weaveProject());
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('ISO-10303-21;');
    expect(text).toContain("GEOMETRIC_CURVE_SET('Panel'");
  });

  it('samples an arc finely enough to keep the tangent contact', () => {
    const points = samplePathElements({
      lengthMm: 1,
      elements: [
        {
          kind: 'arc',
          center: { x: 0, y: 0, z: 0 },
          normal: { x: 1, y: 0, z: 0 },
          basisU: { x: 0, y: 1, z: 0 },
          radiusMm: 1,
          startAngleRad: 0,
          sweepAngleRad: Math.PI / 2
        }
      ]
    });
    // A quarter circle is sampled in more than two steps.
    expect(points.length).toBeGreaterThanOrEqual(4);
    const first = points[0];
    const last = points[points.length - 1];
    // The arc starts on the basis vector and ends on normal × basis.
    expect(first.y).toBeCloseTo(1, 6);
    expect(last.z).toBeCloseTo(1, 6);
    // Every sampled point stays on the circle around the centre.
    for (const point of points) {
      expect(Math.hypot(point.x, point.y, point.z)).toBeCloseTo(1, 6);
    }
  });
});
