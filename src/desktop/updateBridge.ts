export interface DesktopUpdateState {
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error' | 'development';
  version?: string;
  percent?: number;
  message?: string;
}

export interface DesktopAppInfo {
  name: string;
  version: string;
  isPackaged: boolean;
  updateState: DesktopUpdateState;
}

export interface DesktopStartupProgress {
  stage: 'starting' | 'library' | 'assistant' | 'geometry' | 'ready';
  message: string;
}

/** Optional so a browser, an older preload, or a test double needs no startup API. */
export interface DesktopStartupBridge {
  reportProgress?(progress: DesktopStartupProgress): void | Promise<void>;
  reportReady?(): void | Promise<void>;
}

export interface DesktopBridge {
  getAppInfo(): Promise<DesktopAppInfo>;
  checkForUpdates(): Promise<{ ok: boolean; message?: string }>;
  installUpdate(): Promise<{ ok: boolean; message?: string }>;
  onUpdateState(listener: (state: DesktopUpdateState) => void): () => void;
  /** Native launch progress and the renderer's warmed-and-ready signal. */
  startup?: DesktopStartupBridge;
  /** E26: the library of the maker, kept in the user-data folder. */
  library?: DesktopLibraryBridge;
  /** E29: the bench assistant (NVIDIA). The key stays in the main process. */
  ai?: DesktopAiBridge;
}

/** The desktop side of the library. */
export interface DesktopLibraryBridge {
  load(): Promise<{ version?: number; entries?: unknown[] }>;
  save(payload: { version?: number; entries: unknown[] }): Promise<{ version?: number; entries?: unknown[] }>;
}

/** The settings of the assistant as they travel over the bridge. */
export interface DesktopAiSettingsPayload {
  /** The key - only on the way to the main process. */
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  reasoningEffort?: string;
  confirmActions?: boolean;
  /** Is a key saved? The key itself never comes back to the renderer. */
  hasKey?: boolean;
}

/** The call to the model as it travels over the bridge (no key: it is added in the main process). */
export interface DesktopAiChatPayload {
  baseUrl: string;
  model: string;
  messages: unknown[];
  tools: unknown[];
  reasoningEffort: string;
}

/** The desktop side of the assistant. */
export interface DesktopAiBridge {
  loadSettings(): Promise<DesktopAiSettingsPayload>;
  saveSettings(payload: DesktopAiSettingsPayload): Promise<DesktopAiSettingsPayload>;
  chat(payload: DesktopAiChatPayload): Promise<{ ok: boolean; data?: unknown; message?: string }>;
  /** The catalogue of the provider (the models it serves). */
  models?(payload: { baseUrl: string }): Promise<{ ok: boolean; data?: unknown; message?: string }>;
}

declare global {
  interface Window {
    wireworks?: DesktopBridge;
  }
}

export function getDesktopBridge(): DesktopBridge | undefined {
  return typeof window === 'undefined' ? undefined : window.wireworks;
}
