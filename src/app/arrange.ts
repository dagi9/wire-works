import type { RenderedCurve } from './sketchGeometry';
import type { RenderedComponent } from './componentRendering';
import type { Project } from '../domain/project';
import type { GroupObject } from '../domain/objects';
import { groupCurveIds, groupComponentIds } from '../domain/groups';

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

/**
 * E24 — the bounding box of a group.
 *
 * The box is the box of its members (wire paths and parts), so a group can be
 * aligned, distributed or rotated as one unit.
 */
export function groupBBox(
  project: Project,
  group: GroupObject,
  curves: RenderedCurve[],
  components: RenderedComponent[]
): BBox {
  const curveIds = new Set(groupCurveIds(project, group));
  const componentIds = new Set(groupComponentIds(project, group));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const curve of curves) {
    if (!curveIds.has(curve.id)) continue;
    const b = bboxOf(curve);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  for (const component of components) {
    if (!componentIds.has(component.id)) continue;
    minX = Math.min(minX, component.bounds.minX);
    minY = Math.min(minY, component.bounds.minY);
    maxX = Math.max(maxX, component.bounds.maxX);
    maxY = Math.max(maxY, component.bounds.maxY);
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

/** E24 — the translations that align a set of groups. */
export function alignGroupDeltas(
  groups: { groupId: string; box: BBox }[],
  mode: AlignMode
): { groupId: string; dx: number; dy: number }[] {
  if (groups.length === 0) return [];
  const box = groups
    .map((entry) => entry.box)
    .reduce((acc, b) => ({
      minX: Math.min(acc.minX, b.minX),
      minY: Math.min(acc.minY, b.minY),
      maxX: Math.max(acc.maxX, b.maxX),
      maxY: Math.max(acc.maxY, b.maxY)
    }));
  const centerX = (box.minX + box.maxX) / 2;
  const centerY = (box.minY + box.maxY) / 2;
  return groups.map((entry) => {
    const b = entry.box;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    switch (mode) {
      case 'left':
        return { groupId: entry.groupId, dx: box.minX - b.minX, dy: 0 };
      case 'right':
        return { groupId: entry.groupId, dx: box.maxX - b.maxX, dy: 0 };
      case 'hcenter':
        return { groupId: entry.groupId, dx: centerX - cx, dy: 0 };
      case 'top':
        return { groupId: entry.groupId, dx: 0, dy: box.maxY - b.maxY };
      case 'bottom':
        return { groupId: entry.groupId, dx: 0, dy: box.minY - b.minY };
      case 'vcenter':
        return { groupId: entry.groupId, dx: 0, dy: centerY - cy };
    }
  });
}

/** E24 — equal centre spacing of a set of groups along an axis. */
export function distributeGroupDeltas(
  groups: { groupId: string; box: BBox }[],
  axis: 'h' | 'v'
): { groupId: string; dx: number; dy: number }[] {
  if (groups.length < 3) return groups.map((entry) => ({ groupId: entry.groupId, dx: 0, dy: 0 }));
  const withCenter = groups.map((entry) => ({
    groupId: entry.groupId,
    center: axis === 'h' ? (entry.box.minX + entry.box.maxX) / 2 : (entry.box.minY + entry.box.maxY) / 2
  }));
  withCenter.sort((a, b) => a.center - b.center);
  const first = withCenter[0].center;
  const last = withCenter[withCenter.length - 1].center;
  const step = (last - first) / (withCenter.length - 1);
  return withCenter.map((entry, i) => {
    const delta = first + i * step - entry.center;
    return axis === 'h' ? { groupId: entry.groupId, dx: delta, dy: 0 } : { groupId: entry.groupId, dx: 0, dy: delta };
  });
}
