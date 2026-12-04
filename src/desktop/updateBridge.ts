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
}

declare global {
  interface Window {
    wireworks?: DesktopBridge;
  }
}

export function getDesktopBridge(): DesktopBridge | undefined {
  return window.wireworks;
}
