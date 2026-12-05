import { DEFAULT_CONFIG, loadConfig, saveConfig, type AppConfig, type KeyValueStorage } from './config';

/**
 * Feature flags.
 *
 * The flags live in the app configuration, which is persisted in local
 * storage. They are read through this module so every part of the app sees
 * the same state.
 */

let config: AppConfig = structuredClone(DEFAULT_CONFIG);
let storage: KeyValueStorage | null = null;

/** Read the configuration from storage (called once at start-up). */
export function initFeatures(target?: KeyValueStorage): AppConfig {
  storage = target ?? null;
  config = storage ? loadConfig(storage) : structuredClone(DEFAULT_CONFIG);
  return config;
}

export function currentConfig(): AppConfig {
  return config;
}

/** True when a feature flag is on. Unknown flags are off. */
export function featureEnabled(name: string): boolean {
  return config.featureFlags[name] === true;
}

/** Turn a feature flag on or off and persist it. */
export function setFeatureEnabled(name: string, enabled: boolean): void {
  config = { ...config, featureFlags: { ...config.featureFlags, [name]: enabled } };
  if (storage) saveConfig(storage, config);
}
