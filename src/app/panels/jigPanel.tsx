import React, { type ReactNode } from 'react';
import { JigPanel } from '../JigPanel';
import type { JigBoard } from '../../domain/objects';
import type { PanelContext, PanelDefinition } from './registry';

/**
 * E25 jig panel.
 *
 * The panel lives in the sidebar, next to the sections: the peg board of the
 * piece belongs to the navigation, because it is what the maker works from.
 */

/** The jig the panel shows: the one the selection points at, or the first one. */
export function selectedJig(ctx: PanelContext): JigBoard | undefined {
  const jigs = Object.values(ctx.project.jigs);
  if (jigs.length === 0) return undefined;
  for (const id of ctx.selectedIds) {
    const feature = Object.values(ctx.project.features).find((entry) => entry.objectId === id && entry.kind === 'jig');
    if (!feature) continue;
    const jig = ctx.project.jigs[feature.objectId];
    if (jig) return jig;
  }
  return jigs[0];
}

export function renderJigPanel(ctx: PanelContext): ReactNode {
  const jig = selectedJig(ctx);
  if (!jig) return null;
  return <JigPanel jig={jig} />;
}

export const jigPanel: PanelDefinition = {
  id: 'jig',
  region: 'sidebar',
  order: 30,
  render: renderJigPanel
};
