import { create } from 'zustand';
import { runAssistantTurn, type AgentCommandRecord } from '../ai/agent';
import { documentContext } from '../ai/context';
import { knowledgeText } from '../ai/knowledge';
import { initialMessages } from '../ai/prompt';
import { DEFAULT_AI_SETTINGS, normalizeAiSettings, type AiMessage, type AiSettings, type AiTransport } from '../ai/types';
import type { AssistantEnvironment } from '../ai/tools';
import { createId } from '../domain/ids';
import { runMakeability } from '../domain/makeability';
import { createAiTransport } from '../platform/aiTransport';
import { loadPersistedAiSettings, savePersistedAiSettings } from './aiStore';
import { useAppStore } from './store';

/**
 * E29 — the bench assistant inside the app.
 *
 * The store holds the conversation, the settings and the approval that is
 * waiting for the maker. The assistant itself lives in `src/ai/`; this is the
 * part that is bound to the app: it reads the live document and it runs the
 * commands through the app's own command line.
 */

/** How many tool steps one turn may take. */
const MAX_STEPS = 8;

/** One message of the conversation in the panel. */
export interface AssistantChatMessage {
  id: string;
  role: 'maker' | 'assistant';
  text: string;
  /** The commands the assistant ran with this message. */
  commands: AgentCommandRecord[];
}

/** An action that waits for the maker. */
export interface PendingApproval {
  id: string;
  title: string;
  detail: string;
  resolve: (approved: boolean) => void;
}

/** The world the tools work in: the live app. */
export function assistantEnvironment(
  requestApproval?: (action: { title: string; detail: string }) => Promise<boolean>
): AssistantEnvironment {
  return {
    runCommand: (commandLine: string) => {
      const ok = useAppStore.getState().runCommandLine(commandLine);
      const status = useAppStore.getState().status;
      return { ok, message: ok ? status : status.replace(/^Error:\s*/, '') };
    },
    context: () => {
      const state = useAppStore.getState();
      const findings = runMakeability(state.doc.project);
      return documentContext({
        project: state.doc.project,
        findings,
        selectedIds: state.selectedCurveIds,
        activeSketchId: state.activeSketchId,
        recentCommands: state.doc.commands
          .slice(-8)
          .map((envelope) => ({ type: envelope.command.type, at: envelope.command.at }))
      });
    },
    requestApproval
  };
}

export interface AssistantState {
  /** The conversation as the panel shows it. */
  messages: AssistantChatMessage[];
  /** The conversation as the model sees it. */
  history: AiMessage[];
  /** The action that waits for the maker. */
  approval: PendingApproval | null;
  /** Is the assistant working? */
  busy: boolean;
  /** Is the chat open in the wide overlay? */
  wide: boolean;
  /** The settings of the assistant. */
  settings: AiSettings;
  /** Is a key saved? */
  hasKey: boolean;
  /** Were the settings read? */
  settingsLoaded: boolean;
  /** The last failure. */
  error: string | null;
  /** The transport to the model (the tests replace it). */
  transport?: AiTransport;
  /** Replace the transport to the model. */
  setTransport: (transport?: AiTransport) => void;
  /** Ask the assistant something. */
  send: (text: string) => Promise<void>;
  /** Run the action that waits. */
  approve: () => void;
  /** Dismiss the action that waits. */
  dismiss: () => void;
  /** Read the settings from the disk. */
  loadSettings: () => Promise<void>;
  /** Write the settings to the disk. */
  saveSettings: (next: AiSettings) => Promise<void>;
  /** Empty the conversation. */
  clear: () => void;
  /** Open or close the wide overlay. */
  toggleWide: () => void;
}

export const useAssistantStore = create<AssistantState>((set, get) => ({
  messages: [],
  history: [],
  approval: null,
  busy: false,
  wide: false,
  settings: { ...DEFAULT_AI_SETTINGS },
  hasKey: false,
  settingsLoaded: false,
  error: null,

  send: async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (get().busy) return;

    const makerMessage: AssistantChatMessage = { id: createId('msg'), role: 'maker', text: trimmed, commands: [] };
    set({ messages: [...get().messages, makerMessage], busy: true, error: null });

    const settings = get().settings;
    const broker =
      settings.confirmActions === false
        ? undefined
        : (action: { title: string; detail: string }) =>
            new Promise<boolean>((resolve) => {
              set({ approval: { id: createId('act'), title: action.title, detail: action.detail, resolve } });
            });

    const environment = assistantEnvironment(broker);
    // The system message is rebuilt every turn: the live state of the document
    // is part of what the assistant knows.
    const system = initialMessages(knowledgeText(8), environment.context());
    const history = [...system, ...get().history.filter((message) => message.role !== 'system')];

    try {
      const result = await runAssistantTurn({
        transport: get().transport ?? createAiTransport(),
        environment,
        settings,
        history,
        userMessage: trimmed,
        maxSteps: MAX_STEPS
      });
      const answer: AssistantChatMessage = {
        id: createId('msg'),
        role: 'assistant',
        text: result.ok ? result.content : (result.message ?? 'The assistant could not answer.'),
        commands: result.commands
      };
      set({
        messages: [...get().messages, answer],
        history: result.history,
        busy: false,
        error: result.ok ? null : (result.message ?? null)
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      set({ busy: false, error: message });
    }
  },

  approve: () => {
    const approval = get().approval;
    if (!approval) return;
    set({ approval: null });
    approval.resolve(true);
  },

  dismiss: () => {
    const approval = get().approval;
    if (!approval) return;
    set({ approval: null });
    approval.resolve(false);
  },

  loadSettings: async () => {
    const loaded = await loadPersistedAiSettings();
    set({ settings: loaded.settings, hasKey: loaded.hasKey, settingsLoaded: true });
  },

  saveSettings: async (next: AiSettings) => {
    const normalized = normalizeAiSettings(next);
    const saved = await savePersistedAiSettings(normalized);
    set({ settings: saved.settings, hasKey: saved.hasKey, settingsLoaded: true });
  },

  clear: () => set({ messages: [], history: [], error: null, approval: null }),

  setTransport: (transport?: AiTransport) => set({ transport }),

  toggleWide: () => set({ wide: !get().wide })
}));
