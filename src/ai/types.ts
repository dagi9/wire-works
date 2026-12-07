/**
 * E29 — the types of the bench assistant.
 *
 * The assistant talks to the **NVIDIA API** (an OpenAI-compatible chat
 * completions endpoint) and works inside the app through a small, fixed set of
 * tools. Everything in this folder is pure: the model call itself lives in
 * `src/platform/`, so the assistant can be tested without a network.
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
   * The model thinks out loud and returns that thinking separately (in
   * `reasoning_content`). The whole assistant message — the thinking
   * included — has to go back into the history, or the chain of reasoning
   * breaks between the tool calls.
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

/** How deep the model thinks. The model always thinks; this sets how much. */
export type AiReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** The answer of the model. */
export interface AiChatResponse {
  ok: boolean;
  reply?: AiAssistantReply;
  /** The reason when the call failed. */
  message?: string;
}

/** The request for the catalogue of the provider. */
export interface AiModelsRequest {
  baseUrl: string;
  /** The key of the maker. In the desktop build the main process adds it. */
  apiKey?: string;
}

/** The catalogue of the provider: the models it serves. */
export interface AiModelsResponse {
  ok: boolean;
  /** The model ids. */
  models?: string[];
  /** The reason when the call failed. */
  message?: string;
}

/** The transport: the one thing that talks to the network. */
export interface AiTransport {
  chat(request: AiChatRequest): Promise<AiChatResponse>;
  /** The catalogue of the provider — used by the key test in the settings. */
  models?(request: AiModelsRequest): Promise<AiModelsResponse>;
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

/** The provider of the assistant: NVIDIA's hosted, OpenAI-compatible API. */
export const AI_PROVIDER = 'NVIDIA';

/** The endpoint of the provider. */
export const NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';

/** The model of the provider (the same weights MiniMax publishes, served by NVIDIA). */
export const NVIDIA_MODEL = 'minimaxai/minimax-m3.1-flash';

/** The endpoint of the old provider. Settings that still point at it are migrated. */
export const LEGACY_MINIMAX_BASE_URL = 'https://api.minimax.io/v1';

/** The model names of the old provider. */
export const LEGACY_MINIMAX_MODELS: readonly string[] = ['MiniMax-M3.1-Flash', 'MiniMax-M3', 'MiniMax-M4'];

/** The settings the assistant starts with. */
export const DEFAULT_AI_SETTINGS: AiSettings = {
  apiKey: '',
  baseUrl: NVIDIA_BASE_URL,
  model: NVIDIA_MODEL,
  reasoningEffort: 'medium',
  confirmActions: true
};

/** The models the assistant knows. */
export const AI_MODELS: readonly string[] = [NVIDIA_MODEL];

/** Does this endpoint point at the old MiniMax cloud? */
export function isLegacyMiniMaxBaseUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.toLowerCase() === 'api.minimax.io';
  } catch {
    return false;
  }
}

/** Does this endpoint point at NVIDIA? */
export function isNvidiaBaseUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.toLowerCase() === 'integrate.api.nvidia.com';
  } catch {
    return false;
  }
}

/**
 * Clean a key that was pasted.
 *
 * A key that comes from a file, a mail or a terminal often carries a space
 * or a newline at the end — and NVIDIA answers such a key with the same
 * "Authorization failed" as a wrong one. A pasted `Bearer ` in front is
 * removed too, so the maker cannot shoot themselves in the foot.
 */
export function cleanApiKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^Bearer\s+/i, '').trim();
}

/**
 * Does this setup still belong to the old provider?
 *
 * Either it points at the old cloud, or it points at NVIDIA but still carries
 * an old model name — a half-moved setup, whose key is a MiniMax key.
 */
export function isLegacyAiSetup(baseUrl: string, model: string): boolean {
  if (isLegacyMiniMaxBaseUrl(baseUrl)) return true;
  return isNvidiaBaseUrl(baseUrl) && LEGACY_MINIMAX_MODELS.includes(model);
}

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
  const baseUrl =
    typeof source.baseUrl === 'string' && source.baseUrl.trim()
      ? source.baseUrl.trim().replace(/\/+$/, '')
      : DEFAULT_AI_SETTINGS.baseUrl;
  const model =
    typeof source.model === 'string' && source.model.trim() ? source.model.trim() : DEFAULT_AI_SETTINGS.model;
  // A setup that still belongs to the old provider moves to NVIDIA: the
  // endpoint, the model and the key all change. A MiniMax key is not an NVIDIA
  // key, so the old one is dropped here instead of being sent to NVIDIA.
  const legacy = isLegacyAiSetup(baseUrl, model);
  return {
    apiKey: legacy
      ? ''
      : typeof source.apiKey === 'string'
        ? cleanApiKey(source.apiKey)
        : DEFAULT_AI_SETTINGS.apiKey,
    baseUrl: legacy && isLegacyMiniMaxBaseUrl(baseUrl) ? DEFAULT_AI_SETTINGS.baseUrl : baseUrl,
    model: legacy ? DEFAULT_AI_SETTINGS.model : model,
    reasoningEffort:
      effort === 'low' || effort === 'medium' || effort === 'high' || effort === 'xhigh' || effort === 'max'
        ? effort
        : DEFAULT_AI_SETTINGS.reasoningEffort,
    confirmActions:
      typeof source.confirmActions === 'boolean' ? source.confirmActions : DEFAULT_AI_SETTINGS.confirmActions
  };
}
