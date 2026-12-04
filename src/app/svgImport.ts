import { arcToCubics } from '../geometry/curveEdit';
import { compose, identity, isSimilarity, transformSegment, type Affine } from '../geometry/affine';
import type { ArcSegment, CurveSegment } from '../geometry/curves';
import type { Vec2 } from '../math/vector';

export interface ImportedCurve {
  kind: 'line' | 'arc' | 'cubic';
  closed?: boolean;
  segment: CurveSegment;
  wireDiameterMm?: number;
}

export interface SvgImportResult {
  name: string;
  curves: ImportedCurve[];
}

/** SVG user units are y-down; the document is y-up mm, so imported y is flipped. 1 unit = 1 mm. */
const SVG_TO_WORLD = (): Affine => ({ a: 1, b: 0, c: 0, d: -1, tx: 0, ty: 0 });

const SKIP_TAGS = new Set(['defs', 'style', 'metadata', 'title', 'desc', 'text', 'tspan', 'image', 'use', 'script', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'pattern']);

function parseTransform(attr: string | null): Affine {
  let m = identity;
  if (!attr) return m;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(attr))) {
    const args = match[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (args.some((v) => !Number.isFinite(v))) continue;
    let t = identity;
    switch (match[1]) {
      case 'matrix':
        if (args.length === 6) t = { a: args[0], b: args[1], c: args[2], d: args[3], tx: args[4], ty: args[5] };
        break;
      case 'translate':
        t = { a: 1, b: 0, c: 0, d: 1, tx: args[0] ?? 0, ty: args[1] ?? 0 };
        break;
      case 'scale': {
        const sx = args[0] ?? 1;
        const sy = args[1] ?? sx;
        t = { a: sx, b: 0, c: 0, d: sy, tx: 0, ty: 0 };
        break;
      }
      case 'rotate': {
        const rad = ((args[0] ?? 0) * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const r: Affine = { a: cos, b: sin, c: -sin, d: cos, tx: 0, ty: 0 };
        if (args.length >= 3) {
          const cx = args[1];
          const cy = args[2];
          t = compose({ a: 1, b: 0, c: 0, d: 1, tx: cx, ty: cy }, compose(r, { a: 1, b: 0, c: 0, d: 1, tx: -cx, ty: -cy }));
        } else {
          t = r;
        }
        break;
      }
      case 'skewX': {
        const k = Math.tan(((args[0] ?? 0) * Math.PI) / 180);
        t = { a: 1, b: 0, c: k, d: 1, tx: 0, ty: 0 };
        break;
      }
      case 'skewY': {
        const k = Math.tan(((args[0] ?? 0) * Math.PI) / 180);
        t = { a: 1, b: k, c: 0, d: 1, tx: 0, ty: 0 };
        break;
      }
    }
    m = compose(m, t);
  }
  return m;
}

// ---------- path `d` parsing ----------

interface PathState {
  cur: Vec2;
  start: Vec2;
  lastCubicCtrl: Vec2 | null;
  lastQuadCtrl: Vec2 | null;
  pieces: { kind: 'line' | 'arc' | 'cubic'; segment: CurveSegment }[];
}

function quadToCubic(p0: Vec2, q: Vec2, p1: Vec2): CurveSegment {
  return {
    type: 'cubic',
    p0,
    p1: { x: p0.x + (2 / 3) * (q.x - p0.x), y: p0.y + (2 / 3) * (q.y - p0.y) },
    p2: { x: p1.x + (2 / 3) * (q.x - p1.x), y: p1.y + (2 / 3) * (q.y - p1.y) },
    p3: p1
  };
}

const angleBetween = (ux: number, uy: number, vx: number, vy: number): number => {
  const dot = ux * vx + uy * vy;
  const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  const c = Math.max(-1, Math.min(1, dot / (len || 1)));
  const sign = ux * vy - uy * vx < 0 ? -1 : 1;
  return sign * Math.acos(c);
};

/** SVG arc (endpoint parameterization) → segments in SVG coords. Circular arcs stay arcs; elliptical arcs become cubics. */
function arcCommand(x1: number, y1: number, rx: number, ry: number, phiDeg: number, largeArc: boolean, sweep: boolean, x2: number, y2: number): { kind: 'line' | 'arc' | 'cubic'; segment: CurveSegment }[] {
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) {
    return [{ kind: 'line', segment: { type: 'line', start: { x: x1, y: y1 }, end: { x: x2, y: y2 } } }];
  }
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (phiDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cosPhi * dx + sinPhi * dy;
  const y1p = -sinPhi * dx + cosPhi * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let coef = Math.sqrt(Math.max(0, num / den));
  if (largeArc === sweep) coef = -coef;
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;
  const theta1 = angleBetween(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = angleBetween((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweep && dTheta < 0) dTheta += 2 * Math.PI;

  if (Math.abs(rx - ry) < 1e-9 * Math.max(rx, ry)) {
    const arc: ArcSegment = { type: 'arc', center: { x: cx, y: cy }, radiusMm: rx, startAngleRad: theta1, sweepAngleRad: dTheta };
    return [{ kind: 'arc', segment: arc }];
  }
  // Elliptical arc: flatten to cubics (max 4, split at quadrant boundaries).
  const KAPPA = 0.5522847498307936;
  const pieces: { kind: 'cubic'; segment: CurveSegment }[] = [];
  const total = dTheta;
  const nSeg = Math.max(1, Math.ceil(Math.abs(total) / (Math.PI / 2)));
  let a0 = theta1;
  for (let i = 0; i < nSeg; i += 1) {
    const a1 = theta1 + (total * (i + 1)) / nSeg;
    const d = a1 - a0;
    const k = (4 / 3) * Math.tan(d / 4);
    const p0 = { x: cx + rx * Math.cos(a0) * cosPhi - ry * Math.sin(a0) * sinPhi, y: cy + rx * Math.cos(a0) * sinPhi + ry * Math.sin(a0) * cosPhi };
    const p3 = { x: cx + rx * Math.cos(a1) * cosPhi - ry * Math.sin(a1) * sinPhi, y: cy + rx * Math.cos(a1) * sinPhi + ry * Math.sin(a1) * cosPhi };
    const t0 = { x: -rx * Math.sin(a0) * cosPhi - ry * Math.cos(a0) * sinPhi, y: -rx * Math.sin(a0) * sinPhi + ry * Math.cos(a0) * cosPhi };
    const t1 = { x: -rx * Math.sin(a1) * cosPhi - ry * Math.cos(a1) * sinPhi, y: -rx * Math.sin(a1) * sinPhi + ry * Math.cos(a1) * cosPhi };
    pieces.push({
      kind: 'cubic',
      segment: {
        type: 'cubic',
        p0,
        p1: { x: p0.x + k * t0.x, y: p0.y + k * t0.y },
        p2: { x: p3.x - k * t1.x, y: p3.y - k * t1.y },
        p3
      }
    });
    a0 = a1;
  }
  void KAPPA;
  return pieces;
}

export function parsePathData(d: string): { kind: 'line' | 'arc' | 'cubic'; segment: CurveSegment }[] {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
  const state: PathState = { cur: { x: 0, y: 0 }, start: { x: 0, y: 0 }, lastCubicCtrl: null, lastQuadCtrl: null, pieces: [] };
  let i = 0;
  const num = () => Number(tokens[i++]);
  const push = (piece: { kind: 'line' | 'arc' | 'cubic'; segment: CurveSegment }) => state.pieces.push(piece);

  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (!cmd) break;
    const rel = cmd === cmd.toLowerCase() && cmd !== cmd.toUpperCase();
    const c = cmd.toUpperCase();
    const P = (x: number, y: number): Vec2 => (rel ? { x: state.cur.x + x, y: state.cur.y + y } : { x, y });
    switch (c) {
      case 'M': {
        const p = P(num(), num());
        state.cur = p;
        state.start = p;
        state.lastCubicCtrl = null;
        state.lastQuadCtrl = null;
        // Implicit lineto for subsequent coordinate pairs.
        while (i < tokens.length && !/[a-z]/i.test(tokens[i])) {
          const q = P(num(), num());
          push({ kind: 'line', segment: { type: 'line', start: state.cur, end: q } });
          state.cur = q;
        }
        break;
      }
      case 'L': {
        while (i < tokens.length && !/[a-z]/i.test(tokens[i])) {
          const q = P(num(), num());
          push({ kind: 'line', segment: { type: 'line', start: state.cur, end: q } });
          state.cur = q;
        }
        state.lastCubicCtrl = null;
        state.lastQuadCtrl = null;
        break;
      }
      case 'H': {
        while (i < tokens.length && !/[a-z]/i.test(tokens[i])) {
          const x = num();
          const q = { x: rel ? state.cur.x + x : x, y: state.cur.y };
          push({ kind: 'line', segment: { type: 'line', start: state.cur, end: q } });
          state.cur = q;
        }
        state.lastCubicCtrl = null;
        state.lastQuadCtrl = null;
        break;
      }
      case 'V': {
        while (i < tokens.length && !/[a-z]/i.test(tokens[i])) {
          const y = num();
          const q = { x: state.cur.x, y: rel ? state.cur.y + y : y };
          push({ kind: 'line', segment: { type: 'line', start: state.cur, end: q } });
          state.cur = q;
        }
        state.lastCubicCtrl = null;
        state.lastQuadCtrl = null;
        break;
      }
      case 'C': {
        while (i < tokens.length && !/[a-z]/i.test(tokens[i])) {
          const p1 = P(num(), num());
          const p2 = P(num(), num());
          const p3 = P(num(), num());
          push({ kind: 'cubic', segment: { type: 'cubic', p0: state.cur, p1, p2, p3 } });
          state.lastCubicCtrl = p2;
          state.cur = p3;
        }
        state.lastQuadCtrl = null;
        break;
      }
      case 'S': {
        while (i < tokens.length && !/[a-z]/i.test(tokens[i])) {
          const p2 = P(num(), num());
          const p3 = P(num(), num());
          const p1 = state.lastCubicCtrl ? { x: 2 * state.cur.x - state.lastCubicCtrl.x, y: 2 * state.cur.y - state.lastCubicCtrl.y } : state.cur;
          push({ kind: 'cubic', segment: { type: 'cubic', p0: state.cur, p1, p2, p3 } });
          state.lastCubicCtrl = p2;
          state.cur = p3;
        }
        state.lastQuadCtrl = null;
        break;
      }
      case 'Q': {
        while (i < tokens.length && !/[a-z]/i.test(tokens[i])) {
          const q = P(num(), num());
          const p3 = P(num(), num());
          push({ kind: 'cubic', segment: quadToCubic(state.cur, q, p3) });
          state.lastQuadCtrl = q;
          state.cur = p3;
        }
        state.lastCubicCtrl = null;
        break;
      }
      case 'T': {
        while (i < tokens.length && !/[a-z]/i.test(tokens[i])) {
          const p3 = P(num(), num());
          const q = state.lastQuadCtrl ? { x: 2 * state.cur.x - state.lastQuadCtrl.x, y: 2 * state.cur.y - state.lastQuadCtrl.y } : state.cur;
          push({ kind: 'cubic', segment: quadToCubic(state.cur, q, p3) });
          state.lastQuadCtrl = q;
          state.cur = p3;
        }
        state.lastCubicCtrl = null;
        break;
      }
      case 'A': {
        while (i < tokens.length && !/[a-z]/i.test(tokens[i])) {
          const rx = num();
          const ry = num();
          const phi = num();
          const large = num() !== 0;
          const sweep = num() !== 0;
          const q = P(num(), num());
          for (const piece of arcCommand(state.cur.x, state.cur.y, rx, ry, phi, large, sweep, q.x, q.y)) push(piece);
          state.cur = q;
        }
        state.lastCubicCtrl = null;
        state.lastQuadCtrl = null;
        break;
      }
      case 'Z': {
        if (state.cur.x !== state.start.x || state.cur.y !== state.start.y) {
          push({ kind: 'line', segment: { type: 'line', start: state.cur, end: state.start } });
        }
        state.cur = state.start;
        state.lastCubicCtrl = null;
        state.lastQuadCtrl = null;
        break;
      }
      default:
        i = tokens.length; // unknown token: stop
    }
  }
  return state.pieces;
}

// ---------- element walking ----------

function numAttr(el: Element, name: string): number {
  const v = el.getAttribute(name);
  const n = v === null ? NaN : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function pointsAttr(el: Element): Vec2[] {
  const raw = el.getAttribute('points') ?? '';
  const nums = raw.trim().split(/[\s,]+/).filter(Boolean).map(Number);
  const pts: Vec2[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    if (Number.isFinite(nums[i]) && Number.isFinite(nums[i + 1])) pts.push({ x: nums[i], y: nums[i + 1] });
  }
  return pts;
}

function collect(el: Element, m: Affine, out: ImportedCurve[]): void {
  const tag = el.tagName.toLowerCase();
  if (SKIP_TAGS.has(tag)) return;
  const local = compose(m, parseTransform(el.getAttribute('transform')));
  const push = (piece: { kind: 'line' | 'arc' | 'cubic'; segment: CurveSegment }) => {
    let segment = piece.segment;
    if (segment.type === 'arc' && !isSimilarity(local)) {
      // Non-uniform transform (or skew): arcs cannot survive — flatten to cubics first.
      for (const cubic of arcToCubics(segment)) out.push({ kind: 'cubic', segment: transformSegment(cubic, local) });
      return;
    }
    segment = transformSegment(segment, local);
    const closed = segment.type === 'arc' && Math.abs(Math.abs(segment.sweepAngleRad) - 2 * Math.PI) < 1e-9;
    out.push({ kind: segment.type, segment, closed });
  };

  switch (tag) {
    case 'path': {
      const d = el.getAttribute('d');
      if (d) for (const piece of parsePathData(d)) push(piece);
      break;
    }
    case 'line':
      push({ kind: 'line', segment: { type: 'line', start: { x: numAttr(el, 'x1'), y: numAttr(el, 'y1') }, end: { x: numAttr(el, 'x2'), y: numAttr(el, 'y2') } } });
      break;
    case 'rect': {
      const x = numAttr(el, 'x');
      const y = numAttr(el, 'y');
      const w = numAttr(el, 'width');
      const h = numAttr(el, 'height');
      if (w > 0 && h > 0) {
        const pts = [
          { x, y },
          { x: x + w, y },
          { x: x + w, y: y + h },
          { x, y: y + h }
        ];
        for (let i = 0; i < 4; i += 1) push({ kind: 'line', segment: { type: 'line', start: pts[i], end: pts[(i + 1) % 4] } });
      }
      break;
    }
    case 'circle': {
      const cx = numAttr(el, 'cx');
      const cy = numAttr(el, 'cy');
      const r = numAttr(el, 'r');
      if (r > 0) push({ kind: 'arc', segment: { type: 'arc', center: { x: cx, y: cy }, radiusMm: r, startAngleRad: 0, sweepAngleRad: 2 * Math.PI } });
      break;
    }
    case 'ellipse': {
      const cx = numAttr(el, 'cx');
      const cy = numAttr(el, 'cy');
      const rx = numAttr(el, 'rx');
      const ry = numAttr(el, 'ry');
      if (rx > 0 && ry > 0) {
        // Ellipse as four cubics (kappa approximation), via arc→cubic conversion of a full circle then non-uniform scale is avoided;
        // build quarters directly:
        const K = 0.5522847498307936;
        for (let i = 0; i < 4; i += 1) {
          const a0 = (i * Math.PI) / 2;
          const a1 = ((i + 1) * Math.PI) / 2;
          const p0 = { x: cx + rx * Math.cos(a0), y: cy + ry * Math.sin(a0) };
          const p3 = { x: cx + rx * Math.cos(a1), y: cy + ry * Math.sin(a1) };
          const t0 = { x: -rx * Math.sin(a0), y: ry * Math.cos(a0) };
          const t1 = { x: -rx * Math.sin(a1), y: ry * Math.cos(a1) };
          push({
            kind: 'cubic',
            segment: {
              type: 'cubic',
              p0,
              p1: { x: p0.x + K * t0.x, y: p0.y + K * t0.y },
              p2: { x: p3.x - K * t1.x, y: p3.y - K * t1.y },
              p3
            }
          });
        }
      }
      break;
    }
    case 'polyline':
    case 'polygon': {
      const pts = pointsAttr(el);
      for (let i = 0; i + 1 < pts.length; i += 1) push({ kind: 'line', segment: { type: 'line', start: pts[i], end: pts[i + 1] } });
      if (tag === 'polygon' && pts.length > 2) push({ kind: 'line', segment: { type: 'line', start: pts[pts.length - 1], end: pts[0] } });
      break;
    }
    default:
      break;
  }

  for (const child of Array.from(el.children)) collect(child, local, out);
}

/**
 * Parse an SVG document string into document curves.
 * 1 SVG unit = 1 mm; SVG y-down is flipped to the document's y-up; viewBox is ignored (pass-through).
 */
export function parseSvg(svgText: string, fallbackName = 'Imported SVG'): SvgImportResult {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const err = doc.querySelector('parsererror');
  if (err) throw new Error('Invalid SVG: ' + (err.textContent ?? 'parse error').trim().slice(0, 200));
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'svg') throw new Error('Not an SVG document (missing <svg> root)');
  const out: ImportedCurve[] = [];
  collect(root, SVG_TO_WORLD(), out);
  const title = root.querySelector('title')?.textContent?.trim();
  return { name: title || fallbackName, curves: out };
}
