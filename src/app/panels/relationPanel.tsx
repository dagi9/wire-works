import React, { type ReactNode } from 'react';
import { RelationPanel } from '../RelationPanel';
import type { PanelContext, PanelDefinition } from './registry';

/**
 * E23 relation panel.
 *
 * The panel is always in the inspector: the list of relations is useful even
 * when nothing is selected, and the attach actions appear as soon as the
 * selection can carry a relation.
 */

export function renderRelationPanel(ctx: PanelContext): ReactNode {
  return (
    <RelationPanel
      project={ctx.project}
      selectedIds={ctx.selectedIds}
      dispatchCommand={ctx.dispatchCommand}
    />
  );
}

export const relationPanel: PanelDefinition = {
  id: 'relations',
  region: 'inspector',
  order: 30,
  render: renderRelationPanel
};
