import type { ObjectId } from '../domain/ids';
import { add2, length2, scale2, sub2, vec2, type Vec2 } from '../math/vector';
import type { CurveKind, CurveHandle } from './kernel';

export interface LineSegment {
  type: 'line';
  start: Vec2;
  end: Vec2;
}

export interface ArcSegment {
  type: 'arc';
  center: Vec2;
  radiusMm: number;
  startAngleRad: number;
  /** Signed sweep in radians; positive is counter-clockwise. */
  sweepAngleRad: number;
}

export interface CubicSegment {
  type: 'cubic';
  p0: Vec2;
  p1: Vec2;
  p2: Vec2;
  p3: Vec2;
}

export type CurveSegment = LineSegment | ArcSegment | CubicSegment;

export interface Curve {
  id: ObjectId;
  kind: CurveKind;
  closed: boolean;
  segment: CurveSegment;
}

export function handleFromCurve(curve: Curve): CurveHandle {
  return { id: curve.id, kind: curve.kind, data: curve };
}

export function curveFromHandle(handle: CurveHandle): Curve {
  if (!handle.data) throw new Error(`Curve data missing for ${handle.id}`);
  return handle.data as Curve;
}

export function pointAt(curve: Curve, u: number): Vec2 {
  const t = clamp01(u);
  const s = curve.segment;
  switch (s.type) {
    case 'line':
      return add2(s.start, scale2(sub2(s.end, s.start), t));
    case 'arc': {
      const angle = s.startAngleRad + s.sweepAngleRad * t;
      return add2(s.center, vec2(Math.cos(angle) * s.radiusMm, Math.sin(angle) * s.radiusMm));
    }
    case 'cubic': {
      const v = 1 - t;
      return add2(
        add2(scale2(s.p0, v * v * v), scale2(s.p1, 3 * v * v * t)),
        add2(scale2(s.p2, 3 * v * t * t), scale2(s.p3, t * t * t))
      );
    }
  }
}

export function derivativeAt(curve: Curve, u: number): Vec2 {
  const t = clamp01(u);
  const s = curve.segment;
  switch (s.type) {
    case 'line':
      return sub2(s.end, s.start);
    case 'arc': {
      const angle = s.startAngleRad + s.sweepAngleRad * t;
      const k = s.radiusMm * s.sweepAngleRad;
      return vec2(-Math.sin(angle) * k, Math.cos(angle) * k);
    }
    case 'cubic': {
      const v = 1 - t;
      return add2(
        add2(scale2(sub2(s.p1, s.p0), 3 * v * v), scale2(sub2(s.p2, s.p1), 6 * v * t)),
        scale2(sub2(s.p3, s.p2), 3 * t * t)
      );
    }
  }
}

export function secondDerivativeAt(curve: Curve, u: number): Vec2 {
  const t = clamp01(u);
  const s = curve.segment;
  switch (s.type) {
    case 'line':
      return vec2(0, 0);
    case 'arc': {
      const angle = s.startAngleRad + s.sweepAngleRad * t;
      const k = s.radiusMm * s.sweepAngleRad * s.sweepAngleRad;
      return vec2(-Math.cos(angle) * k, -Math.sin(angle) * k);
    }
    case 'cubic': {
      const v = 1 - t;
      return add2(
        add2(scale2(sub2(sub2(s.p2, s.p1), sub2(s.p1, s.p0)), 6 * v), scale2(sub2(sub2(s.p3, s.p2), sub2(s.p2, s.p1)), 6 * t)),
        vec2(0, 0)
      );
    }
  }
}

export function tangentAt(curve: Curve, u: number): Vec2 {
  const d = derivativeAt(curve, u);
  const len = length2(d);
  if (len === 0) return vec2(0, 0);
  return scale2(d, 1 / len);
}

export function curvatureAt(curve: Curve, u: number): number {
  const s = curve.segment;
  if (s.type === 'arc') return Math.sign(s.sweepAngleRad || 1) / s.radiusMm;
  const d1 = derivativeAt(curve, u);
  const d2 = secondDerivativeAt(curve, u);
  const cross = d1.x * d2.y - d1.y * d2.x;
  const speed = length2(d1);
  if (speed === 0) return 0;
  return cross / (speed * speed * speed);
}

export function arcLengthMm(curve: Curve): number {
  const s = curve.segment;
  if (s.type === 'line') return length2(sub2(s.end, s.start));
  if (s.type === 'arc') return s.radiusMm * Math.abs(s.sweepAngleRad);
  return adaptiveArcLength(curve, 64);
}

function adaptiveArcLength(curve: Curve, initialSamples: number): number {
  const f = (u: number) => length2(derivativeAt(curve, u));
  return simpson(f, 0, 1, initialSamples);
}

function simpson(f: (u: number) => number, a: number, b: number, n: number): number {
  if (n % 2 === 1) n += 1;
  const h = (b - a) / n;
  let sum = f(a) + f(b);
  for (let i = 1; i < n; i++) sum += f(a + i * h) * (i % 2 === 0 ? 2 : 4);
  return (sum * h) / 3;
}

export function mirrorSegmentX(segment: CurveSegment): CurveSegment {
  if (segment.type === 'line') {
    return { type: 'line', start: { x: -segment.start.x, y: segment.start.y }, end: { x: -segment.end.x, y: segment.end.y } };
  }
  if (segment.type === 'arc') {
    return {
      type: 'arc',
      center: { x: -segment.center.x, y: segment.center.y },
      radiusMm: segment.radiusMm,
      startAngleRad: Math.PI - segment.startAngleRad,
      sweepAngleRad: -segment.sweepAngleRad
    };
  }
  return {
    type: 'cubic',
    p0: { x: -segment.p0.x, y: segment.p0.y },
    p1: { x: -segment.p1.x, y: segment.p1.y },
    p2: { x: -segment.p2.x, y: segment.p2.y },
    p3: { x: -segment.p3.x, y: segment.p3.y }
  };
}

export function sampleCurve(curve: Curve, count: number): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i <= count; i++) points.push(pointAt(curve, i / count));
  return points;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
