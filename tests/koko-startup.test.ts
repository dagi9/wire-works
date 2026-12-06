import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApplicationWarmup } from '../src/app/startup';
import type { DesktopBridge, DesktopStartupBridge } from '../src/desktop/updateBridge';

const warmupMocks = vi.hoisted(() => ({
  loadPersistedLibrary: vi.fn(),
  loadPersistedAiSettings: vi.fn(),
  createOccKernelIfAvailable: vi.fn()
}));

vi.mock('../src/app/libraryStore', () => ({
  loadPersistedLibrary: warmupMocks.loadPersistedLibrary
}));
vi.mock('../src/app/aiStore', () => ({
  loadPersistedAiSettings: warmupMocks.loadPersistedAiSettings
}));
vi.mock('../src/geometry/occKernel', () => ({
  createOccKernelIfAvailable: warmupMocks.createOccKernelIfAvailable
}));

function installBridge(startup: DesktopStartupBridge): void {
  window.wireworks = { startup } as DesktopBridge;
}

beforeEach(() => {
  warmupMocks.loadPersistedLibrary.mockReset().mockResolvedValue([]);
  warmupMocks.loadPersistedAiSettings.mockReset().mockResolvedValue({ settings: {}, hasKey: false });
  warmupMocks.createOccKernelIfAvailable.mockReset().mockResolvedValue(null);
});

afterEach(() => {
  window.wireworks = undefined;
  vi.restoreAllMocks();
});

describe('koko native startup warmup', () => {
  it('shares one promise and runs every warmup task once under repeated mounts', async () => {
    const reportProgress = vi.fn();
    const reportReady = vi.fn();
    installBridge({ reportProgress, reportReady });
    const warmup = createApplicationWarmup();

    const first = warmup();
    const second = warmup();
    expect(second).toBe(first);
    await first;
    await warmup();

    expect(warmupMocks.loadPersistedLibrary).toHaveBeenCalledTimes(1);
    expect(warmupMocks.loadPersistedAiSettings).toHaveBeenCalledTimes(1);
    expect(warmupMocks.createOccKernelIfAvailable).toHaveBeenCalledTimes(1);
    expect(reportReady).toHaveBeenCalledTimes(1);
    expect(reportProgress.mock.calls.map(([progress]) => progress.stage)).toEqual([
      'starting',
      'library',
      'assistant',
      'geometry',
      'ready'
    ]);
  });

  it('resolves and reports ready after every individual warmup task fails', async () => {
    const reportReady = vi.fn();
    const logger = { error: vi.fn() };
    installBridge({ reportReady });
    warmupMocks.loadPersistedLibrary.mockRejectedValue(new Error('library unavailable'));
    warmupMocks.loadPersistedAiSettings.mockRejectedValue(new Error('settings unavailable'));
    warmupMocks.createOccKernelIfAvailable.mockRejectedValue(new Error('geometry unavailable'));

    const warmup = createApplicationWarmup({ logger });
    await expect(warmup()).resolves.toBeUndefined();

    expect(warmupMocks.loadPersistedAiSettings).toHaveBeenCalledTimes(1);
    expect(warmupMocks.createOccKernelIfAvailable).toHaveBeenCalledTimes(1);
    expect(reportReady).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledTimes(3);
  });

  it('runs safely in a browser or with an older bridge that has no startup methods', async () => {
    window.wireworks = undefined;
    const withoutBridge = createApplicationWarmup();
    await expect(withoutBridge()).resolves.toBeUndefined();

    window.wireworks = {} as DesktopBridge;
    const withOlderBridge = createApplicationWarmup();
    await expect(withOlderBridge()).resolves.toBeUndefined();

    expect(warmupMocks.loadPersistedLibrary).toHaveBeenCalledTimes(2);
    expect(warmupMocks.loadPersistedAiSettings).toHaveBeenCalledTimes(2);
    expect(warmupMocks.createOccKernelIfAvailable).toHaveBeenCalledTimes(2);
  });

  it('contains synchronous bridge errors and asynchronous notification rejections', async () => {
    const logger = { error: vi.fn() };
    const reportReady = vi.fn().mockRejectedValue(new Error('ready IPC rejected'));
    installBridge({
      reportProgress: () => {
        throw new Error('progress IPC unavailable');
      },
      reportReady
    });

    const warmup = createApplicationWarmup({ logger });
    await expect(warmup()).resolves.toBeUndefined();
    await Promise.resolve();

    expect(warmupMocks.createOccKernelIfAvailable).toHaveBeenCalledTimes(1);
    expect(reportReady).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith('[koko startup] Progress notification failed', expect.any(Error));
    expect(logger.error).toHaveBeenCalledWith('[koko startup] Ready notification failed', expect.any(Error));
  });
});

describe('koko splash document', () => {
  it('uses only the supplied local hero artwork and exposes a live status', () => {
    const source = readFileSync(resolve(process.cwd(), 'public/splash.html'), 'utf8');
    expect(source).toContain('src="./brand/koko-main-logo.png"');
    expect(source).toContain('koko <span>wire works</span>');
    expect(source).toContain('aria-live="polite"');
    expect(source).not.toMatch(/<(?:img|script|link)\b[^>]*(?:src|href)=["']https?:/i);
  });
});

describe('koko native splash status', () => {
  const source = readFileSync(resolve(process.cwd(), 'electron/main.cjs'), 'utf8');
  // Comments explain the pitfall; only the code is under test.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('does not gate the status update on webContents.isLoading()', () => {
    // Electron reports `isLoading() === true` even during `did-finish-load`,
    // so gating the write on it drops every status update and the splash
    // keeps its static text for the whole launch.
    expect(code).not.toMatch(/isLoading\(\)/);
  });

  it('tracks splash readiness from the load event', () => {
    expect(code).toMatch(/did-finish-load/);
    expect(code).toMatch(/splashReady\s*=\s*true/);
    expect(code).toMatch(/splashReady\s*=\s*false/);
  });

  it('writes the status text into the splash document', () => {
    expect(code).toContain("document.getElementById('startup-status')");
    expect(code).toMatch(/executeJavaScript\(/);
  });
});
