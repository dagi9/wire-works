import { beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import {
  DEFAULT_VIEW,
  DEFAULT_VIEW as VIEW,
  clampView,
  fitView,
  gridStepMm,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type CanvasSize
} from '../src/app/canvas/viewTransform';
import { distanceToSegmentMm, pickCurve, curveIntersectsRect, rectFromDrag } from '../src/app/canvas/hitTest';
import { applyClick, applyMarquee, selectAll, clearSelection } from '../src/app/canvas/selection';
import { boundsOfCurves, type RenderedCurve } from '../src/app/sketchGeometry';
import { useAppStore } from '../src/app/store';
import { SketchView } from '../src/app/SketchView';

const SIZE: CanvasSize = { width: 800, height: 600 };
/** Screen coords using the view the store currently holds (component auto-fits on mount). */
const toScreen = (p: { x: number; y: number }) => worldToScreen(useAppStore.getState().view, SIZE, p);

const curveA: RenderedCurve = {
  id: 'crv_a',
  sketchId: 'sk',
  kind: 'line',
  closed: false,
  points: [{ x: -50, y: 0 }, { x: 0, y: 0 }, { x: 50, y: 0 }],
  lengthMm: 100,
  segment: { type: 'line', start: { x: -50, y: 0 }, end: { x: 50, y: 0 } }
};
const curveB: RenderedCurve = {
  id: 'crv_b',
  sketchId: 'sk',
  kind: 'line',
  closed: false,
  points: [{ x: 0, y: 40 }, { x: 0, y: 80 }],
  lengthMm: 40,
  segment: { type: 'line', start: { x: 0, y: 40 }, end: { x: 0, y: 80 } }
};
const curves = [curveA, curveB];

describe('viewTransform', () => {
  it('round-trips screen<->world coordinates', () => {
    const w = screenToWorld(VIEW, SIZE, 123, 456);
    const s = worldToScreen(VIEW, SIZE, w);
    expect(s.x).toBeCloseTo(123, 9);
    expect(s.y).toBeCloseTo(456, 9);
  });

  it('zoomAt keeps the cursor world point fixed', () => {
    const sx = 200, sy = 150;
    const before = screenToWorld(VIEW, SIZE, sx, sy);
    const zoomed = zoomAt(VIEW, SIZE, sx, sy, 1.5);
    const after = screenToWorld(zoomed, SIZE, sx, sy);
    expect(zoomed.scale).toBeCloseTo(6, 9);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it('clampView bounds the scale', () => {
    expect(clampView({ ...VIEW, scale: 10000 }).scale).toBeLessThanOrEqual(400);
    expect(clampView({ ...VIEW, scale: 0.0001 }).scale).toBeGreaterThanOrEqual(0.02);
  });

  it('fitView fits bounds with padding and centres them', () => {
    const fit = fitView({ minX: -50, minY: -25, maxX: 50, maxY: 25 }, SIZE, 40);
    expect(fit.centerX).toBeCloseTo(0, 9);
    expect(fit.centerY).toBeCloseTo(0, 9);
    expect(fit.scale).toBeLessThan(DEFAULT_VIEW.scale * 4);
    expect(fit.scale).toBeGreaterThan(0);
  });

  it('gridStepMm picks readable steps', () => {
    expect(gridStepMm(1)).toBeGreaterThanOrEqual(10);
    expect(gridStepMm(100)).toBeLessThanOrEqual(1);
    for (const s of [0.05, 0.5, 4, 40]) expect(gridStepMm(s) * s).toBeGreaterThanOrEqual(22);
  });
});

describe('hitTest', () => {
  it('computes point-to-segment distance', () => {
    expect(distanceToSegmentMm({ x: 0, y: 3 }, { x: -10, y: 0 }, { x: 10, y: 0 })).toBe(3);
    expect(distanceToSegmentMm({ x: 20, y: 0 }, { x: -10, y: 0 }, { x: 10, y: 0 })).toBe(10);
  });

  it('picks the nearest curve within tolerance', () => {
    expect(pickCurve(curves, { x: 0, y: 1 }, 2)?.id).toBe('crv_a');
    expect(pickCurve(curves, { x: 0, y: 60 }, 2)?.id).toBe('crv_b');
    expect(pickCurve(curves, { x: 100, y: 100 }, 2)).toBeUndefined();
  });

  it('detects rect intersection for marquee selection', () => {
    expect(curveIntersectsRect(curveA, { minX: -10, minY: -10, maxX: 10, maxY: 10 })).toBe(true);
    expect(curveIntersectsRect(curveA, { minX: 100, minY: 100, maxX: 150, maxY: 150 })).toBe(false);
    expect(curveIntersectsRect(curveB, rectFromDrag({ x: -10, y: 30 }, { x: 10, y: 90 }))).toBe(true);
  });
});

describe('selection', () => {
  it('click selects exclusively, shift-click toggles', () => {
    expect(applyClick([], 'a', false)).toEqual(['a']);
    expect(applyClick(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(applyClick(['a', 'b'], 'a', true)).toEqual(['b']);
    expect(applyClick(['a', 'b'], 'a', false)).toEqual(['a']);
  });

  it('marquee selects intersecting curves, optionally additive', () => {
    const rect = rectFromDrag({ x: -10, y: -10 }, { x: 10, y: 10 });
    expect(applyMarquee([], curves, rect, false)).toEqual(['crv_a']);
    expect(applyMarquee(['crv_b'], curves, rect, true).sort()).toEqual(['crv_a', 'crv_b']);
  });

  it('selectAll and clearSelection', () => {
    expect(selectAll(curves)).toEqual(['crv_a', 'crv_b']);
    expect(clearSelection()).toEqual([]);
  });
});

function resetStore() {
  act(() => {
    useAppStore.setState({
      tool: 'select',
      view: { ...DEFAULT_VIEW },
      selectedCurveIds: [],
      canvasSize: { ...SIZE }
    });
  });
}

const pointerDown = (el: Element, props: Record<string, unknown>) =>
  fireEvent.pointerDown(el, { pointerId: 1, isPrimary: true, ...props });
const pointerMove = (el: Element, props: Record<string, unknown>) =>
  fireEvent.pointerMove(el, { pointerId: 1, isPrimary: true, ...props });
const pointerUp = (el: Element, props: Record<string, unknown>) =>
  fireEvent.pointerUp(el, { pointerId: 1, isPrimary: true, ...props });

describe('SketchView interaction', () => {
  beforeEach(() => {
    cleanup();
    resetStore();
  });

  it('renders curves and selects one on click', () => {
    const { container } = render(<SketchView curves={curves} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    expect(svg.querySelectorAll('polyline')).toHaveLength(2);
    const p = toScreen({ x: 10, y: 0 });
    pointerDown(svg, { clientX: p.x, clientY: p.y });
    pointerUp(svg, { clientX: p.x, clientY: p.y });
    expect(useAppStore.getState().selectedCurveIds).toEqual(['crv_a']);
  });

  it('shift-click toggles multi-selection', () => {
    const { container } = render(<SketchView curves={curves} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const a = toScreen({ x: 0, y: 0 });
    const b = toScreen({ x: 0, y: 60 });
    pointerDown(svg, { clientX: a.x, clientY: a.y });
    pointerUp(svg, { clientX: a.x, clientY: a.y });
    pointerDown(svg, { clientX: b.x, clientY: b.y, shiftKey: true });
    pointerUp(svg, { clientX: b.x, clientY: b.y, shiftKey: true });
    expect(useAppStore.getState().selectedCurveIds.sort()).toEqual(['crv_a', 'crv_b']);
  });

  it('drag marquee selects intersecting curves only', () => {
    const { container } = render(<SketchView curves={curves} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const start = toScreen({ x: -10, y: 30 });
    const end = toScreen({ x: 10, y: 90 });
    pointerDown(svg, { clientX: start.x, clientY: start.y });
    pointerMove(svg, { clientX: end.x, clientY: end.y });
    pointerUp(svg, { clientX: end.x, clientY: end.y });
    expect(useAppStore.getState().selectedCurveIds).toEqual(['crv_b']);
  });

  it('empty-space click clears the selection', () => {
    act(() => useAppStore.setState({ selectedCurveIds: ['crv_a'] }));
    const { container } = render(<SketchView curves={curves} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const p = toScreen({ x: 120, y: -120 });
    pointerDown(svg, { clientX: p.x, clientY: p.y });
    pointerUp(svg, { clientX: p.x, clientY: p.y });
    expect(useAppStore.getState().selectedCurveIds).toEqual([]);
  });

  it('wheel zooms in and out around the cursor', () => {
    const { container } = render(<SketchView curves={curves} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const before = useAppStore.getState().view.scale;
    fireEvent.wheel(svg, { deltaY: -120, clientX: 400, clientY: 300 });
    const zoomed = useAppStore.getState().view.scale;
    expect(zoomed).toBeGreaterThan(before);
    fireEvent.wheel(svg, { deltaY: 240, clientX: 400, clientY: 300 });
    expect(useAppStore.getState().view.scale).toBeLessThan(zoomed);
  });

  it('space-drag pans the view', () => {
    const { container } = render(<SketchView curves={curves} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    const before = useAppStore.getState().view;
    pointerDown(svg, { clientX: 400, clientY: 300, button: 0 });
    pointerMove(svg, { clientX: 440, clientY: 320 });
    pointerUp(svg, { clientX: 440, clientY: 320 });
    const after = useAppStore.getState().view;
    expect(after.centerX).not.toBe(before.centerX);
    expect(after.centerX).toBeCloseTo(before.centerX - 40 / before.scale, 6);
    expect(after.centerY).toBeCloseTo(before.centerY + 20 / before.scale, 6);
    fireEvent.keyUp(window, { key: ' ', code: 'Space' });
  });

  it('keyboard shortcuts switch tools and clear/select-all', () => {
    render(<SketchView curves={curves} canvasSize={SIZE} />);
    fireEvent.keyDown(window, { key: 'h' });
    expect(useAppStore.getState().tool).toBe('pan');
    fireEvent.keyDown(window, { key: 'v' });
    expect(useAppStore.getState().tool).toBe('select');
    fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
    expect(useAppStore.getState().selectedCurveIds.sort()).toEqual(['crv_a', 'crv_b']);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useAppStore.getState().selectedCurveIds).toEqual([]);
  });

  it('boundsOfCurves drives fit', () => {
    const bounds = boundsOfCurves(curves)!;
    expect(bounds.minX).toBe(-50);
    expect(bounds.maxY).toBe(80);
  });
});
