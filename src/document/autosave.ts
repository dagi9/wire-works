import { parseDocument, serializeDocument, type DocumentState } from './store';
import type { KeyValueStorage } from '../platform/config';

export const AUTOSAVE_KEY = 'wireworks.autosave.v1';

export class AutosaveController {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private storage: KeyValueStorage,
    private delayMs = 2000,
    private key = AUTOSAVE_KEY
  ) {}

  schedule(state: DocumentState): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(state), this.delayMs);
  }

  flush(state: DocumentState): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.storage.setItem(this.key, serializeDocument(state));
  }

  load(): DocumentState | null {
    const raw = this.storage.getItem(this.key);
    if (!raw) return null;
    try {
      return parseDocument(raw);
    } catch {
      return null;
    }
  }

  clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.storage.removeItem(this.key);
  }
}
