import { describe, expect, it, vi } from 'vitest';
import { JobManager } from '../src/platform/jobs';
import { Logger } from '../src/platform/logging';
import { DEFAULT_CONFIG, loadConfig, saveConfig, type KeyValueStorage } from '../src/platform/config';

class MemoryStorage implements KeyValueStorage {
  private map = new Map<string, string>();
  getItem(key: string) { return this.map.get(key) ?? null; }
  setItem(key: string, value: string) { this.map.set(key, value); }
  removeItem(key: string) { this.map.delete(key); }
}

describe('job manager', () => {
  it('runs a job and reports completion', async () => {
    const manager = new JobManager();
    const result = await manager.run('test', async (ctx) => {
      ctx.reportProgress(50, 'halfway');
      return 42;
    });
    expect(result).toBe(42);
    expect(manager.list()[0].status).toBe('done');
    expect(manager.list()[0].progress).toBe(100);
  });

  it('cancels a running job through its abort signal', async () => {
    const manager = new JobManager();
    const promise = manager.run('cancellable', ({ signal }) =>
      new Promise<number>((_, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('cancelled', 'AbortError')));
      })
    );
    const id = manager.list()[0].id;
    manager.cancel(id);
    await expect(promise).rejects.toThrow('cancelled');
    expect(manager.get(id)?.status).toBe('cancelled');
  });
});

describe('logger', () => {
  it('keeps a bounded ring buffer and notifies listeners', () => {
    const logger = new Logger(3);
    const seen: string[] = [];
    logger.subscribe((e) => seen.push(e.message));
    logger.info('a');
    logger.warn('b');
    logger.error('c');
    logger.debug('d');
    expect(logger.list().map((e) => e.message)).toEqual(['b', 'c', 'd']);
    expect(seen).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('config', () => {
  it('loads defaults and merges saved feature flags', () => {
    const storage = new MemoryStorage();
    expect(loadConfig(storage)).toEqual(DEFAULT_CONFIG);
    saveConfig(storage, { ...DEFAULT_CONFIG, autosaveMs: 500, featureFlags: { weaveGenerator: true } });
    const loaded = loadConfig(storage);
    expect(loaded.autosaveMs).toBe(500);
    expect(loaded.featureFlags.weaveGenerator).toBe(true);
    expect(loaded.featureFlags.autosave).toBe(true);
  });

  it('falls back to defaults on corrupt config', () => {
    const storage = new MemoryStorage();
    storage.setItem('wireworks.config.v1', '{oops');
    expect(loadConfig(storage)).toEqual(DEFAULT_CONFIG);
  });
});
