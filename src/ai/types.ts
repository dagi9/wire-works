/**
 * E29 — the types of the bench assistant.
 *
 * The assistant talks to the MiniMax API (OpenAI-compatible chat completions)
 * and works inside the app through a small, fixed set of tools. Everything in
 * this folder is pure: the model call itself lives in `src/platform/`, so the
 * assistant can be tested without a network.
 */

/** The role of a message in the conversation. */
export type AiRole = 'system' | 'user' | 'assistant' | 'tool';

/** A tool call the model asked for. */
export interface AiToolCall {
  id: string;
  name: string;
  /** The arguments as a JSON string, exactly as the API sends them. */
  arguments: string;
}

/** One message of the conversation. */
export interface AiMessage {
  role: AiRole;
  content: string;
  /**
   * The thinking of the model.
   *
   * The MiniMax models think out loud and return that thinking separately. The
   * whole assistant message — the thinking included — has to go back into the
   * history, or the chain of reasoning breaks between the tool calls.
   */
  reasoning?: string;
  /** The tools the model asked for in this turn. */
  toolCalls?: AiToolCall[];
  /** The tool call this message answers. */
  toolCallId?: string;
}

/** The tool definition in the shape the API expects. */
export interface AiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, { type: string; description: string }>;
      required?: string[];
    };
  };
}

/** What the model answers. */
export interface AiAssistantReply {
  /** The text of the answer. */
  content: string;
  /** The thinking, kept for the history. */
  reasoning?: string;
  /** The tool calls the model wants to run. */
  toolCalls: AiToolCall[];
}

/** The request of a turn. */
export interface AiChatRequest {
  baseUrl: string;
  model: string;
  /** The key of the maker. In the desktop build the main process adds it. */
  apiKey?: string;
  messages: AiMessage[];
  tools: AiToolDefinition[];
  /** How deep the model should think. */
  reasoningEffort: AiReasoningEffort;
}

/** How deep the model thinks. `MiniMax-M3.1-Flash` always thinks. */
export type AiReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** The answer of the model. */
export interface AiChatResponse {
  ok: boolean;
  reply?: AiAssistantReply;
  /** The reason when the call failed. */
  message?: string;
}

/** The transport: the one thing that talks to the network. */
export interface AiTransport {
  chat(request: AiChatRequest): Promise<AiChatResponse>;
}

/** The settings of the assistant. */
export interface AiSettings {
  /** The key of the maker. It never enters the document. */
  apiKey: string;
  /** The base URL of the OpenAI-compatible endpoint. */
  baseUrl: string;
  /** The model. */
  model: string;
  /** How deep the model thinks. */
  reasoningEffort: AiReasoningEffort;
  /** Ask the maker before every command. */
  confirmActions: boolean;
}

/** The settings the assistant starts with. */
export const DEFAULT_AI_SETTINGS: AiSettings = {
  apiKey: '',
  baseUrl: 'https://api.minimax.io/v1',
  model: 'MiniMax-M3.1-Flash',
  reasoningEffort: 'medium',
  confirmActions: true
};

/** The models the assistant knows. */
export const AI_MODELS: readonly string[] = [
  'MiniMax-M3.1-Flash',
  'MiniMax-M3',
  'MiniMax-M4'
];

/** The settings without the key — what the renderer may see in the desktop build. */
export interface AiSettingsPublic {
  baseUrl: string;
  model: string;
  reasoningEffort: AiReasoningEffort;
  confirmActions: boolean;
  /** Is a key saved? The key itself stays in the main process. */
  hasKey: boolean;
}

/** The settings the panel shows: the public part and the key in the browser build. */
export function settingsPublic(settings: AiSettings): AiSettingsPublic {
  return {
    baseUrl: settings.baseUrl,
    model: settings.model,
    reasoningEffort: settings.reasoningEffort,
    confirmActions: settings.confirmActions,
    hasKey: settings.apiKey.trim().length > 0
  };
}

/** Repair the settings that come from a file or from the storage. */
export function normalizeAiSettings(raw: unknown): AiSettings {
  const source = (raw ?? {}) as Partial<AiSettings>;
  const effort = source.reasoningEffort;
  return {
    apiKey: typeof source.apiKey === 'string' ? source.apiKey : DEFAULT_AI_SETTINGS.apiKey,
    baseUrl:
      typeof source.baseUrl === 'string' && source.baseUrl.trim()
        ? source.baseUrl.trim().replace(/\/+$/, '')
        : DEFAULT_AI_SETTINGS.baseUrl,
    model:
      typeof source.model === 'string' && source.model.trim() ? source.model.trim() : DEFAULT_AI_SETTINGS.model,
    reasoningEffort:
      effort === 'low' || effort === 'medium' || effort === 'high' || effort === 'xhigh' || effort === 'max'
        ? effort
        : DEFAULT_AI_SETTINGS.reasoningEffort,
    confirmActions:
      typeof source.confirmActions === 'boolean' ? source.confirmActions : DEFAULT_AI_SETTINGS.confirmActions
  };
}
