import React, { type ReactNode } from 'react';
import { LibraryPanel } from '../LibraryPanel';
import type { PanelContext, PanelDefinition } from './registry';

/**
 * E26 library panel.
 *
 * The panel lives in the sidebar, next to the sections: the toolbox belongs to
 * the navigation, because it is where a new piece starts.
 */

export function renderLibraryPanel(ctx: PanelContext): ReactNode {
  return (
    <LibraryPanel
      project={ctx.project}
      selectedIds={ctx.selectedIds}
      dispatchCommand={ctx.dispatchCommand}
      onConfigure={ctx.openDialog ? (entry) => ctx.openDialog!({ kind: 'library-insert', entry }) : undefined}
      onNewEntry={ctx.openDialog ? (kind) => ctx.openDialog!({ kind: 'library-custom', entryKind: kind }) : undefined}
    />
  );
}

export const libraryPanel: PanelDefinition = {
  id: 'library',
  region: 'sidebar',
  order: 25,
  render: renderLibraryPanel
};
