import { describe, expect, it } from 'vitest';
import { AutosaveController } from '../src/document/autosave';
import { createDocument, dispatch } from '../src/document/store';
import type { KeyValueStorage } from '../src/platform/config';

class MemoryStorage implements KeyValueStorage {
  private map = new Map<string, string>();
  getItem(key: string) { return this.map.get(key) ?? null; }
  setItem(key: string, value: string) { this.map.set(key, value); }
  removeItem(key: string) { this.map.delete(key); }
}

describe('autosave controller', () => {
  it('flushes, loads and clears a serialized document', () => {
    const storage = new MemoryStorage();
    const autosave = new AutosaveController(storage, 10);
    let state = createDocument('Autosave test');
    state = dispatch(state, { type: 'project.setName', projectId: state.project.id, name: 'Saved name', at: '2026-12-03T00:00:00.000Z' });

    autosave.flush(state);
    const loaded = autosave.load();
    expect(loaded?.project.name).toBe('Saved name');
    expect(loaded?.commands).toHaveLength(1);

    autosave.clear();
    expect(autosave.load()).toBeNull();
  });

  it('returns null for corrupt autosave data', () => {
    const storage = new MemoryStorage();
    storage.setItem('wireworks.autosave.v1', '{bad json');
    const autosave = new AutosaveController(storage);
    expect(autosave.load()).toBeNull();
  });
});
