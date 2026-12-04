import { describe, expect, it, beforeEach } from 'vitest';
import { createDocument, dispatch, serializeDocument, parseDocument, rebuildDocument, baseFromProject } from '../src/document/store';
import { shapePieces } from '../src/geometry/shapes';
import type { CurveSegment } from '../src/geometry/curves';
import type { SketchObject } from '../src/domain/objects';

const at = (n: number) => `2026-12-04T04:00:${String(n).padStart(2, '0')}.000Z`;
let doc = createDocument('E17 shapes');
let cmdSeq = 0;
let sketchId = '';

function run(cmd: Record<string, unknown>) {
  doc = dispatch(doc, { projectId: doc.project.id, at: at(cmdSeq++), ...cmd } as never);
  return doc.project;
}

const sketch = () => doc.project.objects[sketchId] as SketchObject;

beforeEach(() => {
  doc = createDocument('E17 shapes');
  cmdSeq = 0;
  run({ type: 'sketch.add', name: 'S' });
  sketchId = doc.project.objectIds[0];
});

describe('shapePieces generators', () => {
  it('rect emits 4 lines around the centre', () => {
    const pieces = shapePieces('rect', { cx: 10, cy: 5, w: 20, h: 10 });
    expect(pieces).toHaveLength(4);
    expect(pieces.every((p) => p.kind === 'line')).toBe(true);
    const pts = pieces.map((p) => (p.segment as Extract<CurveSegment, { type: 'line' }>).start);
    expect(pts).toContainEqual({ x: 0, y: 0 });
    expect(pts).toContainEqual({ x: 20, y: 0 });
    expect(pts).toContainEqual({ x: 20, y: 10 });
    expect(pts).toContainEqual({ x: 0, y: 10 });
    // closed ring: each end equals the next start
    for (let i = 0; i < 4; i += 1) {
      const a = pieces[i].segment as Extract<CurveSegment, { type: 'line' }>;
      const b = pieces[(i + 1) % 4].segment as Extract<CurveSegment, { type: 'line' }>;
      expect(a.end).toEqual(b.start);
    }
  });

  it('ellipse emits 4 cubics whose endpoints lie on the ellipse', () => {
    const pieces = shapePieces('ellipse', { cx: 0, cy: 0, rx: 12, ry: 6 });
    expect(pieces).toHaveLength(4);
    expect(pieces.every((p) => p.kind === 'cubic')).toBe(true);
    for (const p of pieces) {
      const c = p.segment as Extract<CurveSegment, { type: 'cubic' }>;
      for (const pt of [c.p0, c.p3]) {
        expect((pt.x / 12) ** 2 + (pt.y / 6) ** 2).toBeCloseTo(1, 6);
      }
    }
    // quarter midpoint should approximate the ellipse point at 45°
    const c = pieces[0].segment as Extract<CurveSegment, { type: 'cubic' }>;
    const v = 0.5;
    const mx = v ** 3 * c.p0.x + 3 * v * v * (1 - v) * c.p1.x + 3 * v * (1 - v) ** 2 * c.p2.x + (1 - v) ** 3 * c.p3.x;
    const my = v ** 3 * c.p0.y + 3 * v * v * (1 - v) * c.p1.y + 3 * v * (1 - v) ** 2 * c.p2.y + (1 - v) ** 3 * c.p3.y;
    expect((mx / 12) ** 2 + (my / 6) ** 2).toBeCloseTo(1, 2);
  });

  it('polygon emits a closed ring of n lines with the first vertex at the top', () => {
    const pieces = shapePieces('polygon', { cx: 0, cy: 0, r: 10, sides: 6 });
    expect(pieces).toHaveLength(6);
    const first = pieces[0].segment as Extract<CurveSegment, { type: 'line' }>;
    expect(first.start.x).toBeCloseTo(0, 9);
    expect(first.start.y).toBeCloseTo(-10, 9);
    const last = pieces[5].segment as Extract<CurveSegment, { type: 'line' }>;
    expect(last.end).toEqual(first.start);
  });

  it('star alternates outer and inner radii', () => {
    const pieces = shapePieces('star', { cx: 0, cy: 0, r: 10, rInner: 4, points: 5 });
    expect(pieces).toHaveLength(10);
    const radii = pieces.map((p) => {
      const s = (p.segment as Extract<CurveSegment, { type: 'line' }>).start;
      return Math.hypot(s.x, s.y);
    });
    expect(radii[0]).toBeCloseTo(10, 9);
    expect(radii[1]).toBeCloseTo(4, 9);
    expect(radii[9]).toBeCloseTo(4, 9);
  });

  it('rejects invalid parameters', () => {
    expect(() => shapePieces('rect', { cx: 0, cy: 0, w: -1, h: 5 })).toThrow();
    expect(() => shapePieces('ellipse', { cx: 0, cy: 0, rx: 0, ry: 5 })).toThrow();
    expect(() => shapePieces('polygon', { cx: 0, cy: 0, r: 5, sides: 2 })).toThrow();
    expect(() => shapePieces('star', { cx: 0, cy: 0, r: 5, rInner: 5, points: 5 })).toThrow();
    expect(() => shapePieces('star', { cx: 0, cy: 0, r: 5, rInner: 6, points: 5 })).toThrow();
  });
});

describe('shape.add command', () => {
  it('adds all edges atomically with deterministic ids', () => {
    run({ type: 'shape.add', sketchId, shape: 'rect', params: { cx: 0, cy: 0, w: 8, h: 4 }, idSeed: 'shp_test' });
    expect(sketch().curveIds).toEqual(['shp_test_0', 'shp_test_1', 'shp_test_2', 'shp_test_3']);
    expect(Object.keys(sketch().curves)).toHaveLength(4);
    expect(sketch().curves['shp_test_0'].kind).toBe('line');
  });

  it('rejects invalid shape params through the command pipeline', () => {
    expect(() => run({ type: 'shape.add', sketchId, shape: 'polygon', params: { cx: 0, cy: 0, r: 5, sides: 2 }, idSeed: 'x' })).toThrow();
  });

  it('round-trips through serialize/parse replay', () => {
    run({ type: 'shape.add', sketchId, shape: 'star', params: { cx: 3, cy: -2, r: 9, rInner: 3.5, points: 5 }, idSeed: 'shp_r' });
    run({ type: 'shape.add', sketchId, shape: 'ellipse', params: { cx: 0, cy: 0, rx: 7, ry: 3 }, idSeed: 'shp_e' });
    const roundTrip = parseDocument(serializeDocument(doc));
    expect(roundTrip.project).toEqual(doc.project);
    expect(sketch().curveIds).toHaveLength(14);
  });

  it('is a single command: removing it from the log removes the whole shape', () => {
    run({ type: 'shape.add', sketchId, shape: 'polygon', params: { cx: 0, cy: 0, r: 6, sides: 5 }, idSeed: 'shp_p' });
    const withShape = serializeDocument(doc);
    const parsed = parseDocument(withShape);
    // drop the last command and rebuild
    const trimmed = { ...parsed, commands: parsed.commands.slice(0, -1) };
    const rebuilt = rebuildDocument(baseFromProject(parsed.project), trimmed.commands);
    const sk = rebuilt.project.objects[sketchId] as SketchObject;
    expect(sk.curveIds).toHaveLength(0);
  });
});

describe('svg.import command', () => {
  it('creates one new sketch with all curves atomically', () => {
    const curves = [
      { kind: 'line' as const, segment: { type: 'line' as const, start: { x: 0, y: 0 }, end: { x: 10, y: 0 } } },
      { kind: 'arc' as const, closed: true, segment: { type: 'arc' as const, center: { x: 5, y: 5 }, radiusMm: 3, startAngleRad: 0, sweepAngleRad: 2 * Math.PI } }
    ];
    run({ type: 'svg.import', name: 'Logo', curves, idSeed: 'svg_t' });
    const newSketchId = doc.project.objectIds[doc.project.objectIds.length - 1];
    const sk = doc.project.objects[newSketchId] as SketchObject;
    expect(sk.type).toBe('sketch');
    expect(sk.name).toBe('Logo');
    expect(sk.curveIds).toEqual(['svg_t_0', 'svg_t_1']);
    expect(sk.curves['svg_t_1'].closed).toBe(true);
    // feature created alongside
    const feats = Object.values(doc.project.features).filter((f) => f.objectId === newSketchId);
    expect(feats).toHaveLength(1);
    expect(feats[0].confidence).toBe('Preview');
  });

  it('rejects empty imports and round-trips through replay', () => {
    expect(() => run({ type: 'svg.import', name: 'Empty', curves: [], idSeed: 'svg_e' })).toThrow();
    run({
      type: 'svg.import',
      name: 'A',
      curves: [{ kind: 'line', segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } } }],
      idSeed: 'svg_a'
    });
    const roundTrip = parseDocument(serializeDocument(doc));
    expect(roundTrip.project).toEqual(doc.project);
  });
});
