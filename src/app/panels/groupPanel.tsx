import React, { type ReactNode } from 'react';
import { GroupPanel } from '../GroupPanel';
import type { PanelContext, PanelDefinition } from './registry';

/**
 * E24 group panel.
 *
 * The panel lives in the sidebar: the groups of the piece are part of the
 * navigation, next to the design-health strip.
 */

export function renderGroupPanel(ctx: PanelContext): ReactNode {
  return (
    <GroupPanel
      project={ctx.project}
      selectedIds={ctx.selectedIds}
      dispatchCommand={ctx.dispatchCommand}
      setSelection={ctx.setSelection}
    />
  );
}

export const groupPanel: PanelDefinition = {
  id: 'groups',
  region: 'sidebar',
  order: 20,
  render: renderGroupPanel
};
