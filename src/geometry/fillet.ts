import type { ArcSegment, LineSegment } from './curves';
import type { Vec2 } from '../math/vector';

export interface FilletResult {
  lineA: LineSegment;
  lineB: LineSegment;
  arc: ArcSegment;
}

const EPS = 1e-9;
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Fillet two lines that share a corner endpoint. The corner is replaced by an
 * arc of the given radius, tangent to both lines; each line is trimmed to its
 * tangent point. Throws on degenerate or unfilleted input.
 */
export function filletLines(a: LineSegment, b: LineSegment, radius: number): FilletResult {
  if (!(radius > 0)) throw new Error('Fillet radius must be positive');

  const pairs: Array<[Vec2, Vec2, boolean]> = [
    [a.start, b.start, true],
    [a.start, b.end, false],
    [a.end, b.start, false],
    [a.end, b.end, true]
  ];
  // Find the pair sharing the corner; track which side of each line faces away.
  let corner: Vec2 | null = null;
  let aFar: Vec2 | null = null;
  let bFar: Vec2 | null = null;
  for (const [pa, pb] of pairs) {
    if (dist(pa, pb) <= 1e-6) {
      corner = pa;
      aFar = dist(a.start, pa) < 1e-9 ? a.end : a.start;
      bFar = dist(b.start, pa) < 1e-9 ? b.end : b.start;
      break;
    }
  }
  if (!corner || !aFar || !bFar) {
    throw new Error('Fillet requires the two lines to share an endpoint (extend-then-fillet is not supported yet)');
  }

  const ua: Vec2 = { x: (aFar.x - corner.x) / dist(aFar, corner), y: (aFar.y - corner.y) / dist(aFar, corner) };
  const ub: Vec2 = { x: (bFar.x - corner.x) / dist(bFar, corner), y: (bFar.y - corner.y) / dist(bFar, corner) };
  const cosT = Math.max(-1, Math.min(1, ua.x * ub.x + ua.y * ub.y));
  const theta = Math.acos(cosT);
  const sinT = Math.abs(ua.x * ub.y - ua.y * ub.x);
  if (sinT < 1e-6) throw new Error('Lines are collinear or antiparallel at the corner; nothing to fillet');

  const t = radius / Math.tan(theta / 2);
  const lenA = dist(aFar, corner);
  const lenB = dist(bFar, corner);
  if (t >= lenA || t >= lenB) throw new Error('Fillet radius is too large for the segment lengths');

  const pA: Vec2 = { x: corner.x + ua.x * t, y: corner.y + ua.y * t };
  const pB: Vec2 = { x: corner.x + ub.x * t, y: corner.y + ub.y * t };

  const bis = { x: ua.x + ub.x, y: ua.y + ub.y };
  const bisLen = Math.hypot(bis.x, bis.y);
  if (bisLen < EPS) throw new Error('Corner bisector is undefined');
  const centerDist = radius / Math.sin(theta / 2);
  const center: Vec2 = { x: corner.x + (bis.x / bisLen) * centerDist, y: corner.y + (bis.y / bisLen) * centerDist };

  const angOf = (p: Vec2) => Math.atan2(p.y - center.y, p.x - center.x);
  const a0 = angOf(pA);
  const a1 = angOf(pB);
  let sweep = a1 - a0;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep <= -Math.PI) sweep += 2 * Math.PI;

  return {
    lineA: { type: 'line', start: aFar, end: pA },
    lineB: { type: 'line', start: pB, end: bFar },
    arc: { type: 'arc', center, radiusMm: radius, startAngleRad: a0, sweepAngleRad: sweep }
  };
}
