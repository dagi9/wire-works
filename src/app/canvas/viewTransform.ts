import type { Vec2 } from '../../math/vector';
import type { Bounds } from '../sketchGeometry';

/**
 * Canvas view transform: world units are mm with y-up; the SVG canvas has
 * y-down screen px. `scale` is screen px per mm, `center` is the world point
 * shown at the canvas centre.
 */
export interface ViewTransform {
  centerX: number;
  centerY: number;
  /** Screen pixels per millimetre. */
  scale: number;
}

export const MIN_SCALE = 0.02;
export const MAX_SCALE = 400;
export const DEFAULT_VIEW: ViewTransform = { centerX: 0, centerY: 0, scale: 4 };

export interface CanvasSize {
  width: number;
  height: number;
}

export function clampView(view: ViewTransform): ViewTransform {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale));
  return { ...view, scale };
}

export function screenToWorld(view: ViewTransform, canvas: CanvasSize, sx: number, sy: number): Vec2 {
  return {
    x: view.centerX + (sx - canvas.width / 2) / view.scale,
    y: view.centerY - (sy - canvas.height / 2) / view.scale
  };
}

export function worldToScreen(view: ViewTransform, canvas: CanvasSize, p: Vec2): Vec2 {
  return {
    x: (p.x - view.centerX) * view.scale + canvas.width / 2,
    y: canvas.height / 2 - (p.y - view.centerY) * view.scale
  };
}

/** Zoom by `factor` keeping the world point under screen (sx, sy) fixed. */
export function zoomAt(view: ViewTransform, canvas: CanvasSize, sx: number, sy: number, factor: number): ViewTransform {
  const before = screenToWorld(view, canvas, sx, sy);
  const next = clampView({ ...view, scale: view.scale * factor });
  const after = screenToWorld(next, canvas, sx, sy);
  return clampView({ ...next, centerX: next.centerX + (before.x - after.x), centerY: next.centerY + (before.y - after.y) });
}

/** Zoom around the canvas centre (toolbar +/- buttons). */
export function zoomCenter(view: ViewTransform, canvas: CanvasSize, factor: number): ViewTransform {
  return zoomAt(view, canvas, canvas.width / 2, canvas.height / 2, factor);
}

/** Pan by a screen-space pixel delta. */
export function panByPx(view: ViewTransform, canvas: CanvasSize, dxPx: number, dyPx: number): ViewTransform {
  return { ...view, centerX: view.centerX - dxPx / view.scale, centerY: view.centerY + dyPx / view.scale };
}

export function fitView(bounds: Bounds, canvas: CanvasSize, padPx = 48): ViewTransform {
  const w = Math.max(1e-6, bounds.maxX - bounds.minX);
  const h = Math.max(1e-6, bounds.maxY - bounds.minY);
  const scale = Math.min((canvas.width - padPx * 2) / w, (canvas.height - padPx * 2) / h);
  return clampView({
    centerX: (bounds.minX + bounds.maxX) / 2,
    centerY: (bounds.minY + bounds.maxY) / 2,
    scale
  });
}

const NICE_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000];

/** Pick a "nice" grid step in mm so lines land >= minPx apart on screen. */
export function gridStepMm(scale: number, minPx = 22): number {
  for (const step of NICE_STEPS) {
    if (step * scale >= minPx) return step;
  }
  return NICE_STEPS[NICE_STEPS.length - 1];
}

/** World-space rectangle visible through the canvas. */
export function viewBounds(view: ViewTransform, canvas: CanvasSize): Bounds {
  const tl = screenToWorld(view, canvas, 0, 0);
  const br = screenToWorld(view, canvas, canvas.width, canvas.height);
  return { minX: tl.x, maxX: br.x, minY: br.y, maxY: tl.y };
}
