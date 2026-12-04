import type { RenderedCurve } from './sketchGeometry';

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function bboxOf(curve: RenderedCurve): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of curve.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (curve.segment.type === 'arc') {
    // Include arc extremes that may not be sampled at the cardinal angles.
    const { center, radiusMm, startAngleRad, sweepAngleRad } = curve.segment;
    for (const a of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
      const rel = ((a - startAngleRad) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
      const within = sweepAngleRad >= 0 ? rel <= sweepAngleRad : rel >= 2 * Math.PI + sweepAngleRad;
      if (within) {
        minX = Math.min(minX, center.x + radiusMm * Math.cos(a));
        maxX = Math.max(maxX, center.x + radiusMm * Math.cos(a));
        minY = Math.min(minY, center.y + radiusMm * Math.sin(a));
        maxY = Math.max(maxY, center.y + radiusMm * Math.sin(a));
      }
    }
  }
  return { minX, minY, maxX, maxY };
}

export function selectionBBox(curves: RenderedCurve[]): BBox {
  const b = curves.map(bboxOf);
  return {
    minX: Math.min(...b.map((b) => b.minX)),
    minY: Math.min(...b.map((b) => b.minY)),
    maxX: Math.max(...b.map((b) => b.maxX)),
    maxY: Math.max(...b.map((b) => b.maxY))
  };
}

export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

/** Per-curve translations that align the selection bounding box. */
export function alignDeltas(curves: RenderedCurve[], mode: AlignMode): { id: string; dx: number; dy: number }[] {
  const box = selectionBBox(curves);
  const centerX = (box.minX + box.maxX) / 2;
  const centerY = (box.minY + box.maxY) / 2;
  return curves.map((curve) => {
    const b = bboxOf(curve);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    switch (mode) {
      case 'left':
        return { id: curve.id, dx: box.minX - b.minX, dy: 0 };
      case 'right':
        return { id: curve.id, dx: box.maxX - b.maxX, dy: 0 };
      case 'hcenter':
        return { id: curve.id, dx: centerX - cx, dy: 0 };
      case 'top':
        return { id: curve.id, dx: 0, dy: box.maxY - b.maxY };
      case 'bottom':
        return { id: curve.id, dx: 0, dy: box.minY - b.minY };
      case 'vcenter':
        return { id: curve.id, dx: 0, dy: centerY - cy };
    }
  });
}

/** Equal centre spacing along an axis; extremes stay fixed. */
export function distributeDeltas(curves: RenderedCurve[], axis: 'h' | 'v'): { id: string; dx: number; dy: number }[] {
  if (curves.length < 3) return curves.map((c) => ({ id: c.id, dx: 0, dy: 0 }));
  const withCenter = curves.map((c) => {
    const b = bboxOf(c);
    return { id: c.id, center: axis === 'h' ? (b.minX + b.maxX) / 2 : (b.minY + b.maxY) / 2 };
  });
  withCenter.sort((a, b) => a.center - b.center);
  const first = withCenter[0].center;
  const last = withCenter[withCenter.length - 1].center;
  const step = (last - first) / (withCenter.length - 1);
  return withCenter.map((entry, i) => {
    const target = first + i * step;
    const delta = target - entry.center;
    return axis === 'h' ? { id: entry.id, dx: delta, dy: 0 } : { id: entry.id, dx: 0, dy: delta };
  });
}
