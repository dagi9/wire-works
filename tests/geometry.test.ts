import { describe, expect, it } from 'vitest';
import { analyticKernel } from '../src/geometry/analyticKernel';
import { arcLengthMm, curvatureAt, handleFromCurve, pointAt, tangentAt, type Curve } from '../src/geometry/curves';
import { degreesToRadians } from '../src/domain/units';
import { vec2 } from '../src/math/vector';

function line(id: string): Curve {
  return { id, kind: 'line', closed: false, segment: { type: 'line', start: vec2(0, 0), end: vec2(30, 40) } };
}

function fullCircle(id: string, radiusMm: number): Curve {
  return {
    id,
    kind: 'arc',
    closed: true,
    segment: { type: 'arc', center: vec2(0, 0), radiusMm, startAngleRad: 0, sweepAngleRad: 2 * Math.PI }
  };
}

describe('analytic geometry kernel', () => {
  it('computes line length and points analytically', () => {
    const c = line('c_line');
    expect(arcLengthMm(c)).toBeCloseTo(50, 10);
    expect(pointAt(c, 0.5)).toEqual({ x: 15, y: 20 });
  });

  it('computes full circle length and curvature', () => {
    const c = fullCircle('c_circle', 10);
    expect(arcLengthMm(c)).toBeCloseTo(2 * Math.PI * 10, 6);
    expect(curvatureAt(c, 0.25)).toBeCloseTo(0.1, 10);
    const tangent = tangentAt(c, 0);
    expect(tangent.x).toBeCloseTo(0, 12);
    expect(tangent.y).toBeCloseTo(1, 12);
  });

  it('computes a quarter arc length', () => {
    const c: Curve = {
      id: 'c_arc',
      kind: 'arc',
      closed: false,
      segment: { type: 'arc', center: vec2(0, 0), radiusMm: 8, startAngleRad: 0, sweepAngleRad: degreesToRadians(90) }
    };
    expect(arcLengthMm(c)).toBeCloseTo(4 * Math.PI, 6);
  });

  it('computes collinear cubic length', () => {
    const c: Curve = {
      id: 'c_cubic',
      kind: 'cubic',
      closed: false,
      segment: { type: 'cubic', p0: vec2(0, 0), p1: vec2(10 / 3, 0), p2: vec2(20 / 3, 0), p3: vec2(10, 0) }
    };
    expect(arcLengthMm(c)).toBeCloseTo(10, 6);
  });

  it('serves handles through the GeometryKernel interface', async () => {
    const c = fullCircle('c_kernel', 5);
    const handle = analyticKernel.register(c);
    expect(handle).toEqual(handleFromCurve(c));
    await expect(analyticKernel.arcLengthMm(handle)).resolves.toBeCloseTo(2 * Math.PI * 5, 6);
    await expect(analyticKernel.curvatureAt(handle, 0)).resolves.toBeCloseTo(1 / 5, 10);
  });
});
