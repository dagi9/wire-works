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

export interface DesktopBridge {
  getAppInfo(): Promise<DesktopAppInfo>;
  checkForUpdates(): Promise<{ ok: boolean; message?: string }>;
  installUpdate(): Promise<{ ok: boolean; message?: string }>;
  onUpdateState(listener: (state: DesktopUpdateState) => void): () => void;
  /** E26: the library of the maker, kept in the user-data folder. */
  library?: DesktopLibraryBridge;
}

/** The desktop side of the library. */
export interface DesktopLibraryBridge {
  load(): Promise<{ version?: number; entries?: unknown[] }>;
  save(payload: { version?: number; entries: unknown[] }): Promise<{ version?: number; entries?: unknown[] }>;
}

declare global {
  interface Window {
    wireworks?: DesktopBridge;
  }
}

export function getDesktopBridge(): DesktopBridge | undefined {
  return window.wireworks;
}
