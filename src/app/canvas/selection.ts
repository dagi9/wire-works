import type { ObjectId } from '../../domain/ids';
import type { RenderedCurve } from '../sketchGeometry';
import type { RenderedComponent } from '../componentRendering';
import { componentIntersectsRect, curveIntersectsRect, type WorldRect } from './hitTest';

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

/**
 * Marquee over a world rect that can also pick up jewellery components.
 * Curves win over components when both are inside the rectangle (components draw
 * under the wire), but every hit is added to the selection.
 */
export function applyMarqueeWithComponents(
  selection: Selection,
  curves: RenderedCurve[],
  components: RenderedComponent[],
  rect: WorldRect,
  additive: boolean
): Selection {
  const curveHits = curves.filter((c) => curveIntersectsRect(c, rect)).map((c) => c.id);
  const componentHits = components.filter((c) => c.visible && componentIntersectsRect(c, rect)).map((c) => c.id);
  const hits = [...curveHits, ...componentHits];
  if (!additive) return hits;
  return [...new Set([...selection, ...hits])];
}

export function selectAll(curves: RenderedCurve[]): Selection {
  return curves.map((c) => c.id);
}

export const clearSelection = (): Selection => [];
