import { describe, expect, it } from 'vitest';
import { parseSvg, parsePathData } from '../src/app/svgImport';
import type { CurveSegment } from '../src/geometry/curves';

const line = (s: { segment: CurveSegment }) => s.segment as Extract<CurveSegment, { type: 'line' }>;
const cubic = (s: { segment: CurveSegment }) => s.segment as Extract<CurveSegment, { type: 'cubic' }>;
const arc = (s: { segment: CurveSegment }) => s.segment as Extract<CurveSegment, { type: 'arc' }>;

describe('SVG path parsing', () => {
  it('handles M/L/Z with absolute commands and closes the subpath', () => {
    const out = parsePathData('M 0 0 L 10 0 L 10 10 Z');
    expect(out).toHaveLength(3);
    expect(out.every((p) => p.kind === 'line')).toBe(true);
    expect(line(out[2]).end).toEqual({ x: 0, y: 0 });
  });

  it('handles relative commands and implicit lineto after M', () => {
    const out = parsePathData('m 5 5 l 10 0 l 0 10');
    expect(out).toHaveLength(2);
    expect(line(out[0]).start).toEqual({ x: 5, y: 5 });
    expect(line(out[1]).start).toEqual({ x: 15, y: 5 });
    expect(line(out[1]).end).toEqual({ x: 15, y: 15 });
  });

  it('handles H/V shorthand', () => {
    const out = parsePathData('M 0 0 H 30 V 40 h -10 v -10');
    expect(out).toHaveLength(4);
    expect(line(out[1]).end).toEqual({ x: 30, y: 40 });
    expect(line(out[3]).end).toEqual({ x: 20, y: 30 });
  });

  it('elevates Q to a cubic with the correct control points', () => {
    const out = parsePathData('M 0 0 Q 6 12 12 0');
    expect(out).toHaveLength(1);
    const c = cubic(out[0]);
    expect(c.p1).toEqual({ x: 4, y: 8 });
    expect(c.p2).toEqual({ x: 8, y: 8 });
    expect(c.p0).toEqual({ x: 0, y: 0 });
    expect(c.p3).toEqual({ x: 12, y: 0 });
  });

  it('reflects the previous control point for T', () => {
    const out = parsePathData('M 0 0 Q 6 12 12 0 T 24 0');
    expect(out).toHaveLength(2);
    const c = cubic(out[1]);
    // reflected control: 2*(12,0) - (8,8) = (16,-8)
    expect(c.p1).toEqual({ x: 16, y: -8 });
  });

  it('reflects the previous control point for S', () => {
    const out = parsePathData('M 0 0 C 2 4 4 4 6 0 S 10 -4 12 0');
    const c = cubic(out[1]);
    expect(c.p1).toEqual({ x: 8, y: -4 });
  });

  it('parses a circular arc into an ArcSegment (endpoint parameterization)', () => {
    const out = parsePathData('M 10 0 A 10 10 0 0 1 0 10');
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe('arc');
    const a = arc(out[0]);
    expect(a.center.x).toBeCloseTo(0, 6);
    expect(a.center.y).toBeCloseTo(0, 6);
    expect(a.radiusMm).toBeCloseTo(10, 6);
  });

  it('flattens elliptical arcs to cubics', () => {
    const out = parsePathData('M 20 0 A 20 10 0 0 1 0 10');
    expect(out.length).toBeGreaterThanOrEqual(1);
    expect(out.every((p) => p.kind === 'cubic')).toBe(true);
  });

  it('scales up radii when the endpoint distance demands it (scale-correct)', () => {
    // endpoints 300 apart, radius 10 → radii must be scaled up to reach
    const out = parsePathData('M 0 0 A 10 10 0 0 1 300 0');
    expect(out[0].kind).toBe('arc');
    const a = arc(out[0]);
    expect(a.radiusMm).toBeCloseTo(150, 3);
  });
});

describe('SVG document parsing', () => {
  it('flips y so SVG y-down becomes document y-up', () => {
    const result = parseSvg('<svg xmlns="http://www.w3.org/2000/svg"><line x1="0" y1="10" x2="0" y2="40"/></svg>');
    expect(result.curves).toHaveLength(1);
    const s = line(result.curves[0]);
    expect(s.start).toEqual({ x: 0, y: -10 });
    expect(s.end).toEqual({ x: 0, y: -40 });
  });

  it('imports rect, circle, ellipse, polyline, polygon, and path', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="20" height="10"/>
      <circle cx="50" cy="0" r="5"/>
      <ellipse cx="0" cy="50" rx="8" ry="4"/>
      <polyline points="0,0 10,0 10,10"/>
      <polygon points="100,0 110,0 110,10"/>
      <path d="M 200 0 L 210 0"/>
    </svg>`;
    const result = parseSvg(svg);
    const arcs = result.curves.filter((c) => c.kind === 'arc');
    const cubics = result.curves.filter((c) => c.kind === 'cubic');
    const lines = result.curves.filter((c) => c.kind === 'line');
    expect(arcs).toHaveLength(1); // circle (full 2π arc keeps kind 'arc')
    expect(cubics).toHaveLength(4); // ellipse → 4 cubics
    expect(lines.length).toBe(4 + 2 + 3 + 1); // rect 4 + polyline 2 + polygon 3 + path 1
    expect(result.curves.find((c) => c.kind === 'arc')?.closed).toBe(true);
  });

  it('applies nested transforms (translate * scale)', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><g transform="translate(100, 50)"><g transform="scale(2)"><line x1="1" y1="1" x2="3" y2="1"/></g></g></svg>`;
    const result = parseSvg(svg);
    const s = line(result.curves[0]);
    expect(s.start).toEqual({ x: 102, y: -52 });
    expect(s.end).toEqual({ x: 106, y: -52 });
  });

  it('flattens arcs under non-uniform scale into cubics instead of corrupting them', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><g transform="scale(2 1)"><circle cx="0" cy="0" r="10"/></g></svg>`;
    const result = parseSvg(svg);
    expect(result.curves.every((c) => c.kind === 'cubic')).toBe(true);
    expect(result.curves.length).toBeGreaterThanOrEqual(4);
  });

  it('ignores defs/style content and unsupported elements without crashing', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><defs><path d="M 0 0 L 999 999"/></defs><style>.x{}</style><text x="0" y="0">hi</text><line x1="0" y1="0" x2="5" y2="5"/></svg>`;
    const result = parseSvg(svg);
    expect(result.curves).toHaveLength(1);
  });

  it('throws on malformed XML and non-SVG roots', () => {
    expect(() => parseSvg('<svg><path d="M 0 0 L') ).toThrow();
    expect(() => parseSvg('<html></html>')).toThrow();
  });

  it('uses the file title or fallback name', () => {
    expect(parseSvg('<svg xmlns="http://www.w3.org/2000/svg"><title>Bracket</title><line x1="0" y1="0" x2="1" y2="1"/></svg>', 'fallback').name).toBe('Bracket');
    expect(parseSvg('<svg xmlns="http://www.w3.org/2000/svg"><line x1="0" y1="0" x2="1" y2="1"/></svg>', 'fallback').name).toBe('fallback');
  });
});
