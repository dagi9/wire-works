import type { ObjectId } from '../../domain/ids';
import type { RenderedCurve } from '../sketchGeometry';
import { curveIntersectsRect, type WorldRect } from './hitTest';

export type Selection = ObjectId[];

/** Plain click: select only this curve (Illustrator behaviour). */
export function applyClick(selection: Selection, id: ObjectId, additive: boolean): Selection {
  if (additive) return selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id];
  return [id];
}

/** Marquee over a world rect; additive keeps the current selection and adds hits. */
export function applyMarquee(selection: Selection, curves: RenderedCurve[], rect: WorldRect, additive: boolean): Selection {
  const hits = curves.filter((c) => curveIntersectsRect(c, rect)).map((c) => c.id);
  if (!additive) return hits;
  return [...new Set([...selection, ...hits])];
}

export function selectAll(curves: RenderedCurve[]): Selection {
  return curves.map((c) => c.id);
}

export const clearSelection = (): Selection => [];
