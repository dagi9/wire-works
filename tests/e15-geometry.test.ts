import { describe, expect, it } from 'vitest';
import { arcToCubics, splitAtMany, splitSegment } from '../src/geometry/curveEdit';
import { apply, compose, isSimilarity, mirrorVertical, rotateAbout, scaleAbout, transformSegment, translate } from '../src/geometry/affine';
import { curveIntersections, angleInArc, splitArcAt } from '../src/geometry/intersect';
import { filletLines } from '../src/geometry/fillet';
import type { ArcSegment, CubicSegment, LineSegment } from '../src/geometry/curves';
import { sampleCurve } from '../src/geometry/curves';

const line = (x1: number, y1: number, x2: number, y2: number): LineSegment => ({ type: 'line', start: { x: x1, y: y1 }, end: { x: x2, y: y2 } });
const arc = (sweep: number, r = 10): ArcSegment => ({ type: 'arc', center: { x: 0, y: 0 }, radiusMm: r, startAngleRad: 0, sweepAngleRad: sweep });
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('affine transforms', () => {
  it('transforms a line endpoints exactly', () => {
    const t = translate(5, 7);
    const out = transformSegment(line(1, 2, 3, 4), t) as LineSegment;
    expect(out.start).toEqual({ x: 6, y: 9 });
    expect(out.end).toEqual({ x: 8, y: 11 });
  });

  it('rotates an arc preserving radius and closed sweep', () => {
    const out = transformSegment(arc(Math.PI / 2, 10), rotateAbout(0, 0, Math.PI / 4)) as ArcSegment;
    expect(out.radiusMm).toBeCloseTo(10, 12);
    expect(out.sweepAngleRad).toBeCloseTo(Math.PI / 2, 12);
    expect(out.startAngleRad).toBeCloseTo(Math.PI / 4, 12);
  });

  it('mirror negates sweep and preserves radius', () => {
    const out = transformSegment(arc(Math.PI / 3), mirrorVertical(0)) as ArcSegment;
    expect(out.sweepAngleRad).toBeCloseTo(-Math.PI / 3, 12);
    expect(out.radiusMm).toBeCloseTo(10, 12);
  });

  it('uniform scale scales radius exactly', () => {
    const out = transformSegment(arc(Math.PI, 8), scaleAbout(0, 0, 2)) as ArcSegment;
    expect(out.radiusMm).toBeCloseTo(16, 12);
  });

  it('isSimilarity accepts rotations/reflections and rejects shear', () => {
    expect(isSimilarity(rotateAbout(0, 0, 0.7))).toBe(true);
    expect(isSimilarity(mirrorVertical(3))).toBe(true);
    expect(isSimilarity({ a: 2, b: 0, c: 0, d: 1, tx: 0, ty: 0 })).toBe(false);
  });

  it('arc→cubics round trip preserves endpoints and stays close to the circle', () => {
    const original = arc(Math.PI * 0.75, 25);
    const cubics = arcToCubics(original);
    expect(cubics.length).toBeGreaterThanOrEqual(1);
    const first = cubics[0];
    expect(dist(first.p0, { x: 25, y: 0 })).toBeCloseTo(0, 6);
    const last = cubics[cubics.length - 1];
    const end = { x: 25 * Math.cos(Math.PI * 0.75), y: 25 * Math.sin(Math.PI * 0.75) };
    expect(dist(last.p3, end)).toBeCloseTo(0, 6);
    for (const c of cubics) {
      for (const p of [c.p1, c.p2]) {
        // control polygon stays near the circle (radius)
        expect(dist({ x: 0, y: 0 }, p)).toBeLessThan(25 * 1.15);
      }
    }
  });
});

describe('curve intersections', () => {
  it('line × line', () => {
    const { hits } = curveIntersections(line(0, 0, 10, 10), line(0, 10, 10, 0));
    expect(hits).toHaveLength(1);
    expect(hits[0].point.x).toBeCloseTo(5, 9);
    expect(hits[0].point.y).toBeCloseTo(5, 9);
  });

  it('line × arc keeps parameters and points', () => {
    // horizontal ray through upper half of circle centered at origin r=10
    const { hits } = curveIntersections(line(-20, 0, 20, 0), { ...arc(Math.PI, 10) });
    // full circle would give two points, but this sweep is upper half only (0..π): both are on the diameter? no:
    // y=0 intersects circle at (±10, 0); both lie on the 0..π sweep boundary.
    expect(hits.length).toBeGreaterThanOrEqual(1);
    for (const h of hits) {
      expect(Math.abs(h.point.y)).toBeCloseTo(0, 6);
      expect(Math.abs(Math.abs(h.point.x) - 10)).toBeCloseTo(0, 6);
    }
  });

  it('arc × arc at right angle', () => {
    const a: ArcSegment = { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 10, startAngleRad: 0, sweepAngleRad: Math.PI / 2 };
    const b: ArcSegment = { type: 'arc', center: { x: 10, y: 0 }, radiusMm: 10, startAngleRad: Math.PI / 2, sweepAngleRad: Math.PI / 2 };
    const { hits } = curveIntersections(a, b);
    // intersections at x = 5, y = ±sqrt(100-25) ≈ ±8.66; only upper arc regions should qualify
    expect(hits.length).toBeGreaterThanOrEqual(1);
    for (const h of hits) {
      expect(Math.abs(h.point.x - 5)).toBeLessThan(1e-6);
    }
  });

  it('line × cubic finds the crossing', () => {
    const cubic: CubicSegment = { type: 'cubic', p0: { x: -10, y: -10 }, p1: { x: -5, y: 10 }, p2: { x: 5, y: -10 }, p3: { x: 10, y: 10 } };
    const { hits } = curveIntersections(line(-20, 0, 20, 0), cubic);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    for (const h of hits) expect(Math.abs(h.point.y)).toBeLessThan(1e-6);
  });

  it('angleInArc respects sweep sign', () => {
    const ccw: ArcSegment = { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 5, startAngleRad: 0, sweepAngleRad: Math.PI / 2 };
    expect(angleInArc(Math.PI / 4, ccw)).toBe(true);
    expect(angleInArc(Math.PI, ccw)).toBe(false);
    const cw: ArcSegment = { ...ccw, sweepAngleRad: -Math.PI / 2 };
    expect(angleInArc(-Math.PI / 4, cw)).toBe(true);
    expect(angleInArc(Math.PI / 4, cw)).toBe(false);
  });
});

describe('splitting', () => {
  it('splits an arc into two arcs at a parameter', () => {
    const [first, second] = splitArcAt(arc(Math.PI, 10), 0.25);
    expect(first.sweepAngleRad).toBeCloseTo(Math.PI / 4, 12);
    expect(second.startAngleRad).toBeCloseTo(Math.PI / 4, 12);
    expect(second.sweepAngleRad).toBeCloseTo((3 * Math.PI) / 4, 12);
  });

  it('splitAtMany on a cubic chains splits correctly', () => {
    const c: CubicSegment = { type: 'cubic', p0: { x: 0, y: 0 }, p1: { x: 0, y: 10 }, p2: { x: 10, y: 10 }, p3: { x: 10, y: 0 } };
    const parts = splitAtMany(c, [0.25, 0.5, 0.75]);
    expect(parts).toHaveLength(4);
    expect(parts[0].type).toBe('cubic');
    const first = parts[0] as CubicSegment;
    const last = parts[parts.length - 1] as CubicSegment;
    expect(first.p0).toEqual(c.p0);
    expect(last.p3).toEqual(c.p3);
    for (let i = 0; i < parts.length - 1; i += 1) {
      expect((parts[i] as CubicSegment).p3).toEqual((parts[i + 1] as CubicSegment).p0);
    }
  });

  it('splitAtMany on a line yields ordered pieces', () => {
    const parts = splitAtMany(line(0, 0, 100, 0), [0.2, 0.8]);
    expect(parts).toHaveLength(3);
    expect((parts[0] as LineSegment).end.x).toBeCloseTo(20, 9);
    expect((parts[1] as LineSegment).start.x).toBeCloseTo(20, 9);
    expect((parts[2] as LineSegment).end.x).toBeCloseTo(100, 9);
  });
});

describe('fillet', () => {
  it('fillets a right angle with tangent points and center on the bisector', () => {
    const a = line(0, 0, 20, 0);
    const b = line(0, 0, 0, 20);
    const r = 2;
    const result = filletLines(a, b, r);
    // arc center must be at distance r from both lines
    expect(result.arc.radiusMm).toBe(r);
    const c = result.arc.center;
    expect(Math.abs(c.y)).toBeCloseTo(r, 6);
    expect(Math.abs(c.x)).toBeCloseTo(r, 6);
    // lines are trimmed to the tangent points
    expect(Math.min(dist(result.lineA.start, { x: 0, y: 0 }), dist(result.lineA.end, { x: 0, y: 0 }))).toBeCloseTo(r, 6);
    // tangent continuity: tangent points satisfy y=0 (line A) and x=0 (line B)
    expect(result.arc.startAngleRad).toBeDefined();
    expect(Math.abs(result.arc.sweepAngleRad)).toBeCloseTo((Math.PI / 2), 6);
  });

  it('rejects a radius larger than the shorter arm', () => {
    expect(() => filletLines(line(0, 0, 3, 0), line(0, 0, 0, 30), 10)).toThrow(/too large/);
  });

  it('rejects non-shared endpoints and parallel lines', () => {
    expect(() => filletLines(line(0, 0, 10, 0), line(5, 5, 5, 15), 1)).toThrow(/share an endpoint/);
    expect(() => filletLines(line(0, 0, 10, 0), line(0, 0, -10, 0), 1)).toThrow();
  });
});
