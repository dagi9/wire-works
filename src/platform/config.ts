export interface AppConfig {
  autosaveMs: number;
  maxLogEntries: number;
  featureFlags: Record<string, boolean>;
}

export const DEFAULT_CONFIG: AppConfig = {
  autosaveMs: 2000,
  maxLogEntries: 500,
  featureFlags: {
    expertCommandLine: true,
    autosave: true,
    geometryKernel: false,
    weaveGenerator: false,
    jigGenerator: false
  }
};

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const CONFIG_KEY = 'wireworks.config.v1';

export function loadConfig(storage: KeyValueStorage): AppConfig {
  const raw = storage.getItem(CONFIG_KEY);
  if (!raw) return structuredClone(DEFAULT_CONFIG);
  try {
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    return {
      ...structuredClone(DEFAULT_CONFIG),
      ...parsed,
      featureFlags: { ...DEFAULT_CONFIG.featureFlags, ...(parsed.featureFlags ?? {}) }
    };
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export function saveConfig(storage: KeyValueStorage, config: AppConfig): void {
  storage.setItem(CONFIG_KEY, JSON.stringify(config));
}
