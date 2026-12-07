import type { AiSettings } from '../ai/types';
import { isLegacyMiniMaxBaseUrl, normalizeAiSettings } from '../ai/types';
import type { KeyValueStorage } from './config';

/**
 * E29 — the settings of the assistant on disk.
 *
 * The settings live **outside** the document: a project file is shared, the
 * key must not travel with it. The desktop build keeps them in
 * `ai-settings.json` in the user-data folder (the Electron side reads and
 * writes the file, and the key never comes back to the renderer); the browser
 * build falls back to `localStorage`.
 */

/** The key of the settings in the browser storage. */
export const AI_SETTINGS_KEY = 'wireworks.ai.v1';

/** The settings of the browser build: a key-value storage that holds one JSON string. */
export class AiSettingsStorage {
  constructor(
    private storage: KeyValueStorage,
    private key = AI_SETTINGS_KEY
  ) {}

  /** The settings; an unreadable file reads as the default settings. */
  load(): AiSettings {
    const raw = this.storage.getItem(this.key);
    if (!raw) return normalizeAiSettings(undefined);
    try {
      const parsed = JSON.parse(raw);
      const settings = normalizeAiSettings(parsed);
      // A setup that still points at the old provider is written back
      // migrated: the old key is really gone from the storage, not only
      // hidden by the reader.
      const legacy =
        parsed && typeof parsed === 'object' && typeof parsed.baseUrl === 'string'
          ? isLegacyMiniMaxBaseUrl(parsed.baseUrl)
          : false;
      if (legacy) this.save(settings);
      return settings;
    } catch {
      return normalizeAiSettings(undefined);
    }
  }

  /** Write the settings. */
  save(settings: AiSettings): void {
    this.storage.setItem(this.key, JSON.stringify(normalizeAiSettings(settings), null, 2));
  }

  /** Forget the settings (and the key). */
  clear(): void {
    this.storage.removeItem(this.key);
  }
}
