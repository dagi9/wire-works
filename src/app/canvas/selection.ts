import type { ObjectId } from '../../domain/ids';
import type { Project } from '../../domain/project';
import { isEntityLocked, topLevelGroupOf } from '../../domain/groups';
import type { RenderedCurve } from '../sketchGeometry';
import type { RenderedComponent } from '../componentRendering';
import { componentIntersectsRect, curveIntersectsRect, type WorldRect } from './hitTest';

export type Selection = ObjectId[];

/** Plain click: select only this curve (Illustrator behaviour). */
export function applyClick(selection: Selection, id: ObjectId, additive: boolean): Selection {
  if (additive) return selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id];
  return [id];
}

/**
 * E24 — group-aware click.
 *
 * A click inside a group selects the top-level group, the way a layered editor
 * behaves. A locked group is not selectable, but it stays visible.
 */
export function applyClickWithGroups(
  selection: Selection,
  id: ObjectId,
  additive: boolean,
  project: Project
): Selection {
  if (isEntityLocked(project, id)) return selection;
  const group = topLevelGroupOf(project, id);
  const target = group?.id ?? id;
  if (additive) {
    return selection.includes(target) ? selection.filter((s) => s !== target) : [...selection, target];
  }
  return [target];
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

/**
 * E24 — group-aware marquee.
 *
 * Every hit expands to the group it belongs to, so a marquee never selects a
 * single strand of a named wire section. Locked groups are skipped.
 */
export function applyMarqueeWithGroups(
  selection: Selection,
  curves: RenderedCurve[],
  components: RenderedComponent[],
  rect: WorldRect,
  additive: boolean,
  project: Project
): Selection {
  const curveHits = curves.filter((c) => curveIntersectsRect(c, rect)).map((c) => c.id);
  const componentHits = components.filter((c) => c.visible && componentIntersectsRect(c, rect)).map((c) => c.id);
  const targets = [...curveHits, ...componentHits]
    .filter((id) => !isEntityLocked(project, id))
    .map((id) => topLevelGroupOf(project, id)?.id ?? id);
  const hits = [...new Set(targets)];
  if (!additive) return hits;
  return [...new Set([...selection, ...hits])];
}

export function selectAll(curves: RenderedCurve[]): Selection {
  return curves.map((c) => c.id);
}

/** E24 — select all, expanded to the groups. */
export function selectAllWithGroups(
  curves: RenderedCurve[],
  components: RenderedComponent[],
  project: Project
): Selection {
  const ids = [
    ...curves.map((c) => c.id),
    ...components.filter((c) => c.visible).map((c) => c.id)
  ];
  return [
    ...new Set(
      ids
        .filter((id) => !isEntityLocked(project, id))
        .map((id) => topLevelGroupOf(project, id)?.id ?? id)
    )
  ];
}

export const clearSelection = (): Selection => [];
