import type { ArcSegment, CurveSegment } from './curves';
import { add2, sub2, scale2, type Vec2 } from '../math/vector';

/**
 * 2x3 affine matrix, column-major:
 *   x' = a*x + c*y + tx
 *   y' = b*x + d*y + ty
 */
export interface Affine {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
}

export const identity: Affine = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

export function apply(m: Affine, p: Vec2): Vec2 {
  return { x: m.a * p.x + m.c * p.y + m.tx, y: m.b * p.x + m.d * p.y + m.ty };
}

/** Linear determinant; sign gives orientation. */
export function det(m: Affine): number {
  return m.a * m.d - m.b * m.c;
}

export function compose(m: Affine, n: Affine): Affine {
  // m ∘ n
  return {
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    tx: m.a * n.tx + m.c * n.ty + m.tx,
    ty: m.b * n.tx + m.d * n.ty + m.ty
  };
}

export function translate(dx: number, dy: number): Affine {
  return { a: 1, b: 0, c: 0, d: 1, tx: dx, ty: dy };
}

export function rotateAbout(centerX: number, centerY: number, rad: number): Affine {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const t1 = translate(-centerX, -centerY);
  const r: Affine = { a: cos, b: sin, c: -sin, d: cos, tx: 0, ty: 0 };
  const t2 = translate(centerX, centerY);
  return compose(t2, compose(r, t1));
}

export function scaleAbout(centerX: number, centerY: number, sx: number, sy = sx): Affine {
  const t1 = translate(-centerX, -centerY);
  const s: Affine = { a: sx, b: 0, c: 0, d: sy, tx: 0, ty: 0 };
  const t2 = translate(centerX, centerY);
  return compose(t2, compose(s, t1));
}

/** Mirror across the vertical line x = axisX. */
export function mirrorVertical(axisX: number): Affine {
  return { a: -1, b: 0, c: 0, d: 1, tx: 2 * axisX, ty: 0 };
}

/** Mirror across the horizontal line y = axisY. */
export function mirrorHorizontal(axisY: number): Affine {
  return { a: 1, b: 0, c: 0, d: -1, tx: 0, ty: 2 * axisY };
}

/** True when the linear part maps circles to circles (rotation, uniform scale, reflection). */
export function isSimilarity(m: Affine, eps = 1e-9): boolean {
  const u = m.a * m.a + m.b * m.b;
  const v = m.c * m.c + m.d * m.d;
  if (Math.abs(u - v) > eps * Math.max(1, u)) return false;
  const dot = m.a * m.c + m.b * m.d;
  return Math.abs(dot) <= eps * Math.max(1, Math.sqrt(Math.max(u, 1e-30)));
}

/**
 * Transform a segment. Arcs are preserved as arcs when the matrix is a similarity
 * (rotation/uniform scale/reflection); otherwise an Error is thrown so callers can
 * surface a clear message instead of silently corrupting geometry.
 */
export function transformSegment(segment: CurveSegment, m: Affine): CurveSegment {
  switch (segment.type) {
    case 'line':
      return { type: 'line', start: apply(m, segment.start), end: apply(m, segment.end) };
    case 'cubic':
      return {
        type: 'cubic',
        p0: apply(m, segment.p0),
        p1: apply(m, segment.p1),
        p2: apply(m, segment.p2),
        p3: apply(m, segment.p3)
      };
    case 'arc': {
      if (!isSimilarity(m)) {
        throw new Error('Arcs cannot be transformed by non-uniform scale; convert to cubics first');
      }
      const detM = det(m);
      const scale = Math.sqrt(Math.abs(detM));
      const phi = Math.atan2(m.b, m.a);
      const center = apply(m, segment.center);
      const sign = detM >= 0 ? 1 : -1;
      return {
        type: 'arc',
        center,
        radiusMm: segment.radiusMm * scale,
        startAngleRad: detM >= 0 ? segment.startAngleRad + phi : phi - segment.startAngleRad,
        sweepAngleRad: sign * segment.sweepAngleRad
      } as ArcSegment;
    }
  }
}

/** Points on a segment (used for bbox/hit tests). Cubic uses sampling. */
export function sampleSegment(segment: CurveSegment, cubicSamples = 32): Vec2[] {
  if (segment.type === 'line') return [segment.start, segment.end];
  if (segment.type === 'arc') {
    const pts: Vec2[] = [];
    const n = Math.max(8, Math.ceil(Math.abs(segment.sweepAngleRad) / (Math.PI / 24)));
    for (let i = 0; i <= n; i += 1) {
      const a = segment.startAngleRad + (segment.sweepAngleRad * i) / n;
      pts.push({ x: segment.center.x + segment.radiusMm * Math.cos(a), y: segment.center.y + segment.radiusMm * Math.sin(a) });
    }
    return pts;
  }
  const pts: Vec2[] = [];
  for (let i = 0; i <= cubicSamples; i += 1) {
    const t = i / cubicSamples;
    const v = 1 - t;
    pts.push({
      x: v * v * v * segment.p0.x + 3 * v * v * t * segment.p1.x + 3 * v * t * t * segment.p2.x + t * t * t * segment.p3.x,
      y: v * v * v * segment.p0.y + 3 * v * v * t * segment.p1.y + 3 * v * t * t * segment.p2.y + t * t * t * segment.p3.y
    });
  }
  return pts;
}

export function translateSegment(segment: CurveSegment, dx: number, dy: number): CurveSegment {
  return transformSegment(segment, translate(dx, dy));
}

export { add2, sub2, scale2 };
