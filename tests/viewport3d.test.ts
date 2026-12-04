import { describe, expect, it } from 'vitest';
import { tubeSpecForCurve } from '../src/app/tubeSpec';
import type { RenderedCurve } from '../src/app/sketchGeometry';

const curve: RenderedCurve = {
  id: 'crv_test',
  sketchId: 'sk_test',
  kind: 'arc',
  closed: true,
  points: [{ x: 10, y: 0 }],
  lengthMm: 2 * Math.PI * 10,
  segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 10, startAngleRad: 0, sweepAngleRad: 2 * Math.PI }
};

describe('derived 3D tube settings', () => {
  it('uses half the parametric wire diameter as tube radius', () => {
    const spec = tubeSpecForCurve(curve, 0.8);
    expect(spec.radiusMm).toBeCloseTo(0.4, 12);
    expect(spec.tubularSegments).toBeGreaterThan(24);
    expect(spec.radialSegments).toBeGreaterThanOrEqual(8);
  });

  it('clamps a missing diameter to a visible minimum', () => {
    expect(tubeSpecForCurve(curve, 0).radiusMm).toBeGreaterThan(0);
  });
});
