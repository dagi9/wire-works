import React, { type ReactNode } from 'react';
import { ComponentInspector } from '../ComponentInspector';
import { isComponentObject, type ComponentObject } from '../../domain/components';
import type { PanelContext, PanelDefinition } from './registry';

/**
 * Inspector panel for jewellery components (stones, beads, resin regions, findings).
 * It shows the last selected component; components and curves share one selection.
 */
export function renderComponentPanel(ctx: PanelContext): ReactNode {
  const selected = ctx.selectedIds
    .map((id) => ctx.project.objects[id])
    .filter((object): object is ComponentObject => isComponentObject(object));
  if (selected.length === 0) return null;
  const component = selected[selected.length - 1];
  return (
    <ComponentInspector
      component={component}
      projectId={ctx.project.id}
      dispatchCommand={ctx.dispatchCommand}
    />
  );
}

export const componentPanel: PanelDefinition = {
  id: 'components',
  region: 'inspector',
  order: 20,
  render: renderComponentPanel
};
