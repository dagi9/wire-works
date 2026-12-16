import type { ReactNode } from 'react';
import type { Command } from '../../document/commands';
import type { CheckFinding } from '../../domain/makeability';
import type { ObjectId } from '../../domain/ids';
import type { Project } from '../../domain/project';
import type { RenderedComponent } from '../componentRendering';
import type { RenderedCurve } from '../sketchGeometry';
import type { UnderlayRecord } from '../../domain/objects';
import type { DialogRequest } from '../dialogs/types';

/**
 * E21 panel registry (roadmap invariant I13).
 *
 * `App.tsx` used to grow with every new panel. New panels register here instead,
 * so the shell stays small and panels can be reordered or hidden in one place.
 */

export type PanelRegion = 'sidebar' | 'inspector';

export interface PanelContext {
  project: Project;
  curves: RenderedCurve[];
  components: RenderedComponent[];
  /** Currently selected object ids (curves and components share the selection). */
  selectedIds: ObjectId[];
  /** Returns false when the command was rejected (the reason lands in the status bar). */
  dispatchCommand: (command: Command) => boolean;
  /** E22: makeability findings of the current project (advisory by default). */
  findings: CheckFinding[];
  /** Selects the entity a finding points at (curve, component, sketch or jig). */
  selectEntity: (id: ObjectId) => void;
  /** E24: sets the selection (a group panel selects a whole group). */
  setSelection: (ids: ObjectId[]) => void;
  /** E27: the reference image under the active sketch. */
  underlay?: UnderlayRecord;
  /** Opens a focused creation/configuration form when the shell provides one. */
  openDialog?: (request: DialogRequest) => void;
}

export interface PanelDefinition {
  id: string;
  region: PanelRegion;
  /** Lower numbers render first inside a region. */
  order: number;
  /** Panels can hide themselves when they have nothing to show. */
  isVisible?: (ctx: PanelContext) => boolean;
  render: (ctx: PanelContext) => ReactNode;
}

const registry = new Map<string, PanelDefinition>();

/** Register (or replace) a panel. */
export function registerPanel(definition: PanelDefinition): PanelDefinition {
  registry.set(definition.id, definition);
  return definition;
}

/** Panels of one region in render order. */
export function panelsFor(region: PanelRegion): PanelDefinition[] {
  return [...registry.values()].filter((panel) => panel.region === region).sort((a, b) => a.order - b.order);
}

/** Remove every registered panel (tests only). */
export function clearPanels(): void {
  registry.clear();
}
