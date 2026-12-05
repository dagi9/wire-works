import type { ReactNode } from 'react';
import { AssistantPanel } from '../AssistantPanel';
import type { PanelContext, PanelDefinition } from './registry';

/**
 * E29 — the panel of the bench assistant.
 *
 * The panel lives in the inspector (roadmap invariant I13): a new panel
 * registers itself here instead of growing the shell of `App.tsx`.
 */

export function renderAssistantPanel(_ctx: PanelContext): ReactNode {
  return <AssistantPanel />;
}

export const assistantPanel: PanelDefinition = {
  id: 'assistant',
  region: 'inspector',
  order: 40,
  render: renderAssistantPanel
};
