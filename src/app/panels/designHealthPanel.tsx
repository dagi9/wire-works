import React, { type ReactNode } from 'react';
import { DesignHealth } from '../DesignHealth';
import type { PanelContext, PanelDefinition } from './registry';

/**
 * E22 Design Health panel.
 *
 * The strip lives in the sidebar chrome: it is visible for every project,
 * even when nothing is selected, and a click on a finding selects the entity
 * that causes it (the selection is UI state, never part of the document).
 */

export function renderDesignHealthPanel(ctx: PanelContext): ReactNode {
  return (
    <DesignHealth
      findings={ctx.findings}
      onSelect={(finding) => {
        if (finding.entityId) ctx.selectEntity(finding.entityId);
      }}
    />
  );
}

export const designHealthPanel: PanelDefinition = {
  id: 'design-health',
  region: 'sidebar',
  order: 10,
  render: renderDesignHealthPanel
};
