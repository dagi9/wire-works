import { createOccKernelIfAvailable } from '../geometry/occKernel';
import { logger as defaultLogger } from '../platform/logging';
import { getDesktopBridge } from '../desktop/updateBridge';
import { loadPersistedLibrary } from './libraryStore';
import { loadPersistedAiSettings } from './aiStore';
import { useAppStore } from './store';
import { useAssistantStore } from './assistantStore';

/**
 * koko launch warm-up.
 *
 * The native splash stays up while the renderer does the real work of getting
 * the bench ready: the document is restored before the first render, the
 * maker's library and the assistant settings hydrate, and the 3D kernel warms.
 * Every stage is reported to the desktop shell; no optional failure may hold
 * the launch hostage.
 */

export type StartupStage = 'starting' | 'library' | 'assistant' | 'geometry' | 'ready';

/** The readable text of each stage — the splash shows it. */
export const STARTUP_MESSAGES: Readonly<Record<StartupStage, string>> = {
  starting: 'Restoring your bench',
  library: 'Loading your techniques',
  assistant: 'Preparing the bench assistant',
  geometry: 'Preparing 3D tools',
  ready: 'Your workbench is ready'
};

/** The upper bound of one optional warm-up task, in milliseconds. */
export const STARTUP_TASK_TIMEOUT_MS = 9_000;

export interface ApplicationWarmupOptions {
  /** The logger for failures; defaults to the platform logger. */
  logger?: Pick<typeof defaultLogger, 'error'>;
}

export interface ApplicationWarmup {
  (): Promise<void>;
}

let applicationWarmup: ApplicationWarmup | null = null;
let libraryHydrated = false;

/** Has the maker's library already been restored into the document? */
export function isLibraryHydrated(): boolean {
  return libraryHydrated;
}

/** Test hook: forget the factory's single-flight state. */
export function resetApplicationWarmup(): void {
  applicationWarmup = null;
  libraryHydrated = false;
}

/** A task that must not hold the launch hostage. */
async function withTimeout<T>(task: Promise<T>, fallback: T, timeoutMs = STARTUP_TASK_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function hydrateLibrary(): Promise<void> {
  const state = useAppStore.getState();
  const existing = Object.values(state.doc.project.library ?? {});
  if (existing.length > 0) {
    libraryHydrated = true;
    return;
  }
  const saved = await loadPersistedLibrary();
  for (const entry of saved) {
    const current = useAppStore.getState().doc.project;
    if (current.library?.[entry.id]) continue;
    state.dispatchCommand({
      type: 'library.add',
      projectId: current.id,
      kind: entry.kind,
      name: entry.name,
      tags: entry.tags,
      params: entry.params,
      componentKind: entry.componentKind,
      recipeId: entry.recipeId,
      description: entry.description,
      at: new Date().toISOString()
    } as never);
  }
  libraryHydrated = true;
}

async function hydrateAssistantSettings(): Promise<void> {
  const loaded = await loadPersistedAiSettings();
  useAssistantStore.setState({
    settings: loaded.settings,
    hasKey: loaded.hasKey,
    settingsLoaded: true
  });
}

/**
 * Build the single warm-up runner.
 *
 * Repeated calls return the same promise, so React StrictMode's second mount
 * joins the first instead of doing the work twice.
 */
export function createApplicationWarmup(options: ApplicationWarmupOptions = {}): ApplicationWarmup {
  const logger = options.logger ?? defaultLogger;
  let warmupPromise: Promise<void> | null = null;
  let runnerLibraryHydrated = false;

  const reportProgress = async (stage: StartupStage) => {
    try {
      await getDesktopBridge()?.startup?.reportProgress?.({ stage, message: STARTUP_MESSAGES[stage] });
    } catch (error) {
      logger.error('[koko startup] Progress notification failed', error as Error);
    }
  };

  async function runStage(stage: Exclude<StartupStage, 'starting' | 'ready'>, task: () => Promise<void>): Promise<void> {
    await reportProgress(stage);
    try {
      await task();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('[koko startup] Warm-up stage failed', new Error(`${stage}: ${message}`));
    }
  }

  async function warm(): Promise<void> {
    await reportProgress('starting');
    await runStage('library', async () => {
      if (runnerLibraryHydrated) return;
      await hydrateLibrary();
      runnerLibraryHydrated = true;
    });
    await runStage('assistant', hydrateAssistantSettings);
    await runStage('geometry', async () => {
      const kernel = await withTimeout(createOccKernelIfAvailable(), null);
      defaultLogger.info('OpenCASCADE warm-up', { available: kernel !== null });
    });
    await reportProgress('ready');
    try {
      await getDesktopBridge()?.startup?.reportReady?.();
    } catch (error) {
      logger.error('[koko startup] Ready notification failed', error as Error);
    }
  }

  return () => {
    if (!warmupPromise) warmupPromise = warm();
    return warmupPromise;
  };
}

/** The warm-up runner of this application. */
export function getApplicationWarmup(): ApplicationWarmup {
  if (!applicationWarmup) applicationWarmup = createApplicationWarmup();
  return applicationWarmup;
}

/** Start the launch warm-up once. */
export function startApplicationWarmup(): Promise<void> {
  return getApplicationWarmup()();
}
