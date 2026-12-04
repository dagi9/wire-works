import type { CurveSegment } from './curves';
import type { Vec2 } from '../math/vector';

export type ShapeKind = 'rect' | 'ellipse' | 'polygon' | 'star';

export interface ShapeParams {
  cx: number;
  cy: number;
  /** rect: width/height; ellipse: rx/ry; polygon/star: r = outer radius. */
  w?: number;
  h?: number;
  rx?: number;
  ry?: number;
  r?: number;
  rInner?: number;
  sides?: number;
  points?: number;
}

export interface ShapePiece {
  kind: 'line' | 'arc' | 'cubic';
  segment: CurveSegment;
}

const KAPPA = 0.5522847498307936;

function finite(...values: (number | undefined)[]): boolean {
  return values.every((v) => v === undefined || Number.isFinite(v));
}

function polar(cx: number, cy: number, r: number, angleRad: number): Vec2 {
  return { x: cx + r * Math.cos(angleRad), y: cy + r * Math.sin(angleRad) };
}

function ellipsePoint(cx: number, cy: number, rx: number, ry: number, a: number): Vec2 {
  return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
}

/** Ellipse quarter from angle a0 to a1 as one cubic (axis-aligned ellipse). */
function ellipseQuarter(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): CurveSegment {
  const d = a1 - a0;
  const k = (4 / 3) * Math.tan(d / 4);
  const p0 = ellipsePoint(cx, cy, rx, ry, a0);
  const p3 = ellipsePoint(cx, cy, rx, ry, a1);
  // Tangent direction at angle a on the ellipse is (-rx sin a, ry cos a).
  const t0 = { x: -rx * Math.sin(a0), y: ry * Math.cos(a0) };
  const t1 = { x: -rx * Math.sin(a1), y: ry * Math.cos(a1) };
  return {
    type: 'cubic',
    p0,
    p1: { x: p0.x + k * t0.x, y: p0.y + k * t0.y },
    p2: { x: p3.x - k * t1.x, y: p3.y - k * t1.y },
    p3
  };
}

export function ellipseSegments(cx: number, cy: number, rx: number, ry: number): ShapePiece[] {
  const quarters: ShapePiece[] = [];
  for (let i = 0; i < 4; i += 1) {
    quarters.push({ kind: 'cubic', segment: ellipseQuarter(cx, cy, rx, ry, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2) });
  }
  return quarters;
}

export function rectSegments(cx: number, cy: number, w: number, h: number): ShapePiece[] {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y0 = cy - h / 2;
  const y1 = cy + h / 2;
  const corners: Vec2[] = [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 }
  ];
  return corners.map((p, i) => {
    const q = corners[(i + 1) % 4];
    return { kind: 'line' as const, segment: { type: 'line', start: p, end: q } };
  });
}

export function polygonSegments(cx: number, cy: number, r: number, sides: number): ShapePiece[] {
  const pts = Array.from({ length: sides }, (_, i) => polar(cx, cy, r, -Math.PI / 2 + (i * 2 * Math.PI) / sides));
  return pts.map((p, i) => {
    const q = pts[(i + 1) % sides];
    return { kind: 'line' as const, segment: { type: 'line', start: p, end: q } };
  });
}

export function starSegments(cx: number, cy: number, rOuter: number, rInner: number, points: number): ShapePiece[] {
  const n = points * 2;
  const pts = Array.from({ length: n }, (_, i) => {
    const r = i % 2 === 0 ? rOuter : rInner;
    return polar(cx, cy, r, -Math.PI / 2 + (i * Math.PI) / points);
  });
  return pts.map((p, i) => {
    const q = pts[(i + 1) % n];
    return { kind: 'line' as const, segment: { type: 'line', start: p, end: q } };
  });
}

/** Generate the edges of a shape. Throws on invalid parameters. */
export function shapePieces(shape: ShapeKind, params: ShapeParams): ShapePiece[] {
  const { cx, cy } = params;
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) throw new Error('Shape centre must be finite');
  switch (shape) {
    case 'rect': {
      const w = params.w ?? 0;
      const h = params.h ?? 0;
      if (!finite(w, h) || w <= 0 || h <= 0) throw new Error('rect requires positive width and height');
      return rectSegments(cx, cy, w, h);
    }
    case 'ellipse': {
      const rx = params.rx ?? 0;
      const ry = params.ry ?? 0;
      if (!finite(rx, ry) || rx <= 0 || ry <= 0) throw new Error('ellipse requires positive rx and ry');
      return ellipseSegments(cx, cy, rx, ry);
    }
    case 'polygon': {
      const r = params.r ?? 0;
      const sides = params.sides ?? 6;
      if (!finite(r, sides) || r <= 0) throw new Error('polygon requires a positive radius');
      if (!Number.isInteger(sides) || sides < 3 || sides > 256) throw new Error('polygon sides must be an integer in [3, 256]');
      return polygonSegments(cx, cy, r, sides);
    }
    case 'star': {
      const rOuter = params.r ?? 0;
      const rInner = params.rInner ?? 0;
      const points = params.points ?? 5;
      if (!finite(rOuter, rInner, points) || rOuter <= 0 || rInner <= 0) throw new Error('star requires positive outer and inner radii');
      if (rInner >= rOuter) throw new Error('star inner radius must be smaller than the outer radius');
      if (!Number.isInteger(points) || points < 3 || points > 128) throw new Error('star points must be an integer in [3, 128]');
      return starSegments(cx, cy, rOuter, rInner, points);
    }
    default:
      throw new Error(`Unknown shape: ${String(shape)}`);
  }
}
