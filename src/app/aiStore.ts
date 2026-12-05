import type { AiSettings } from '../ai/types';
import { normalizeAiSettings } from '../ai/types';
import { getDesktopBridge } from '../desktop/updateBridge';
import { AiSettingsStorage } from '../platform/aiSettingsStorage';

/**
 * E29 — the settings of the bench assistant, outside the document.
 *
 * The desktop build keeps them in `ai-settings.json` in the user-data folder
 * and never gives the key back to the renderer; the browser build falls back
 * to `localStorage`. In both cases the key stays out of the project file.
 */

/** The settings as the panel sees them. */
export interface PersistedAiSettings {
  /** The settings (without the key in the desktop build). */
  settings: AiSettings;
  /** Is a key saved? */
  hasKey: boolean;
}

/** The browser build: the settings in `localStorage`. */
function browserSettings(): AiSettingsStorage {
  return new AiSettingsStorage(window.localStorage);
}

/** Read the settings of the assistant. */
export async function loadPersistedAiSettings(): Promise<PersistedAiSettings> {
  const bridge = getDesktopBridge();
  if (bridge?.ai) {
    try {
      const payload = await bridge.ai.loadSettings();
      const settings = normalizeAiSettings({ ...payload, apiKey: '' });
      return { settings, hasKey: payload?.hasKey === true };
    } catch {
      return { settings: normalizeAiSettings(undefined), hasKey: false };
    }
  }
  try {
    const settings = browserSettings().load();
    return { settings, hasKey: settings.apiKey.trim().length > 0 };
  } catch {
    return { settings: normalizeAiSettings(undefined), hasKey: false };
  }
}

/** Write the settings of the assistant. */
export async function savePersistedAiSettings(settings: AiSettings): Promise<PersistedAiSettings> {
  const normalized = normalizeAiSettings(settings);
  const bridge = getDesktopBridge();
  if (bridge?.ai) {
    try {
      const payload = await bridge.ai.saveSettings({
        apiKey: normalized.apiKey,
        baseUrl: normalized.baseUrl,
        model: normalized.model,
        reasoningEffort: normalized.reasoningEffort,
        confirmActions: normalized.confirmActions
      });
      const publicSettings = normalizeAiSettings({ ...payload, apiKey: '' });
      return { settings: publicSettings, hasKey: payload?.hasKey === true };
    } catch {
      return { settings: normalized, hasKey: normalized.apiKey.trim().length > 0 };
    }
  }
  try {
    browserSettings().save(normalized);
  } catch {
    /* the settings must never break the app */
  }
  return { settings: normalized, hasKey: normalized.apiKey.trim().length > 0 };
}
