import { describe, expect, it } from 'vitest';
import { findSnap, collectSnapPoints } from '../src/app/canvas/snap';
import { alignDeltas, distributeDeltas, selectionBBox } from '../src/app/arrange';
import type { RenderedCurve } from '../src/app/sketchGeometry';

const line = (id: string, x1: number, y1: number, x2: number, y2: number): RenderedCurve => ({
  id,
  sketchId: 'sk',
  kind: 'line',
  closed: false,
  points: [{ x: x1, y: y1 }, { x: x2, y: y2 }],
  lengthMm: Math.hypot(x2 - x1, y2 - y1),
  segment: { type: 'line', start: { x: x1, y: y1 }, end: { x: x2, y: y2 } }
});

const curves = [line('a', 0, 0, 40, 0), line('b', 0, 30, 0, 60)];

describe('snap engine', () => {
  const base = { curves, gridStep: 5, guides: [], toleranceMm: 1.5 };

  it('snaps to endpoints first', () => {
    const snap = findSnap({ x: 0.6, y: 0.4 }, base);
    expect(snap?.kind).toBe('endpoint');
    expect(snap?.point).toEqual({ x: 0, y: 0 });
  });

  it('snaps to midpoints', () => {
    const snap = findSnap({ x: 20.8, y: 0.5 }, base);
    expect(snap?.kind).toBe('midpoint');
    expect(snap?.point).toEqual({ x: 20, y: 0 });
  });

  it('snaps to grid when nothing closer', () => {
    const snap = findSnap({ x: 10.3, y: 19.8 }, base);
    expect(snap?.kind).toBe('grid');
    expect(snap?.point).toEqual({ x: 10, y: 20 });
  });

  it('snaps to guides before grid', () => {
    const snap = findSnap({ x: 12, y: 100 }, { ...base, guides: [{ id: 'g1', axis: 'v', pos: 12.4 }], gridStep: 5, grid: true } as never);
    expect(snap?.kind).toBe('guide');
  });

  it('returns null when nothing is in range', () => {
    expect(findSnap({ x: 77.3, y: 91.7 }, base)).toBeNull();
  });

  it('collects endpoints, midpoints and arc centres', () => {
    const arc: RenderedCurve = {
      id: 'arc1', sketchId: 'sk', kind: 'arc', closed: false,
      points: [{ x: 0, y: 0 }], lengthMm: 10,
      segment: { type: 'arc', center: { x: 100, y: 100 }, radiusMm: 8, startAngleRad: 0, sweepAngleRad: Math.PI / 2 }
    };
    const pts = collectSnapPoints([...curves, arc]);
    expect(pts.centers).toContainEqual({ x: 100, y: 100 });
    expect(pts.endpoints.length).toBe(6); // 2 per open curve (lines contribute 2 each)
  });
});

describe('arrange helpers', () => {
  it('aligns left edges', () => {
    const list = [line('a', 0, 0, 10, 5), line('b', 30, 0, 50, 5)];
    const deltas = alignDeltas(list, 'left');
    expect(deltas).toEqual([{ id: 'a', dx: 0, dy: 0 }, { id: 'b', dx: -30, dy: 0 }]);
  });

  it('distributes three curves evenly', () => {
    const list = [line('a', 0, 0, 0, 1), line('b', 3, 0, 3, 1), line('c', 100, 0, 100, 1)];
    const deltas = distributeDeltas(list, 'h');
    const byId = Object.fromEntries(deltas.map((d) => [d.id, d.dx]));
    expect(byId.a).toBeCloseTo(0, 9);
    expect(byId.c).toBeCloseTo(0, 9);
    expect(Math.abs(50 - (3 + byId.b))).toBeLessThan(1e-9);
  });

  it('computes selection bbox', () => {
    const box = selectionBBox(curves);
    expect(box).toEqual({ minX: 0, minY: 0, maxX: 40, maxY: 60 });
  });
});
