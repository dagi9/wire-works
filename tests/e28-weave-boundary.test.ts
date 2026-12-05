import { afterEach, describe, expect, it } from 'vitest';
import {
  coreWeaveProvider,
  listWeaveProviders,
  registerWeaveProvider,
  resetWeaveProviders,
  resolveWeaveProvider,
  unregisterWeaveProvider,
  weaveForkRequiredProvider,
  WEAVE_FORK_REQUIRED_MESSAGE,
  type WeaveProvider,
  type WeaveProviderRequest,
  type WeaveRebuildRequest
} from '../src/features/weave';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import type { WeaveObject } from '../src/domain/objects';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const AT = '2026-12-05T00:00:00.000Z';

afterEach(() => {
  // The registry is process state: every test puts the core provider back.
  resetWeaveProviders();
  registerWeaveProvider(coreWeaveProvider);
});

function weaveCommand(projectId: string) {
  return {
    type: 'weave.generate',
    projectId,
    weaveId: 'weave_1',
    featureId: 'feat_weave_1',
    name: 'Panel',
    version: 2,
    technique: 'weave',
    widthMm: 40,
    heightMm: 30,
    warpCount: 8,
    weftCount: 6,
    wireDiameterMm: 0.8,
    pattern: 'twill2',
    at: AT
  } as never;
}

describe('E28 — the weave provider boundary', () => {
  it('ships the built-in engine as a provider', () => {
    expect(listWeaveProviders().some((provider) => provider.id === 'core')).toBe(true);
    expect(resolveWeaveProvider().id).toBe('core');
  });

  it('answers with the stub when no engine is registered', () => {
    resetWeaveProviders();
    expect(resolveWeaveProvider().id).toBe('stub');
    expect(() => resolveWeaveProvider().generate({} as WeaveProviderRequest)).toThrow(/weave fork/i);
    expect(WEAVE_FORK_REQUIRED_MESSAGE).toMatch(/weave fork/i);
  });

  it('lets a fork take the weaving over', () => {
    const calls: WeaveProviderRequest[] = [];
    const fork: WeaveProvider = {
      id: 'weave-fork',
      label: 'The fork',
      techniques: ['weave', 'cord', 'whip'],
      generate(request) {
        calls.push(request);
        return {
          name: 'From the fork',
          object: {
            type: 'weave',
            id: request.weaveId,
            name: 'From the fork',
            widthMm: request.params?.widthMm ?? 0,
            heightMm: request.params?.heightMm ?? 0,
            warpCount: request.params?.endCount ?? 0,
            weftCount: request.params?.pickCount ?? 0,
            wireDiameterMm: request.params?.weaveWireMm ?? 0.8,
            pattern: 'plain',
            crossingIds: [],
            crossings: {},
            confidence: 'Preview'
          }
        };
      },
      rebuild(request: WeaveRebuildRequest) {
        return { object: request.object, name: request.object.name };
      }
    };
    registerWeaveProvider(fork);
    expect(resolveWeaveProvider().id).toBe('weave-fork');
    const state = createDocument('E28 fork');
    const next = dispatch(state, weaveCommand(state.project.id));
    const weave = next.project.objects['weave_1'] as WeaveObject;
    expect(weave.name).toBe('From the fork');
    expect(calls).toHaveLength(1);
    expect(calls[0].version).toBe(2);
  });

  it('answers with the core engine when the fork is gone', () => {
    const state = createDocument('E28 core');
    const next = dispatch(state, weaveCommand(state.project.id));
    const weave = next.project.objects['weave_1'] as WeaveObject;
    expect(weave.name).toBe('Panel');
    expect(weave.version).toBe(2);
    expect(weave.strands?.length ?? 0).toBeGreaterThan(0);
  });

  it('keeps the woven object in the document model for the interchange', () => {
    const state = createDocument('E28 interchange');
    const next = dispatch(state, weaveCommand(state.project.id));
    const replayed = parseDocument(serializeDocument(next));
    const weave = replayed.project.objects['weave_1'] as WeaveObject;
    expect(weave.type).toBe('weave');
    expect(weave.recipe).toBeTruthy();
    expect(JSON.stringify(replayed.project)).toBe(JSON.stringify(next.project));
  });

  it('can take the core engine away again', () => {
    expect(unregisterWeaveProvider('core')).toBe(true);
    expect(resolveWeaveProvider().id).toBe('stub');
    expect(weaveForkRequiredProvider.id).toBe('stub');
  });

  it('keeps the contract free of the engine at run time', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(resolve(here, '../src/features/weave/provider.ts'), 'utf8');
    const runtimeImports = source
      .split('\n')
      .filter((line) => line.includes("from './engine/") && !line.trimStart().startsWith('import type'));
    expect(runtimeImports).toEqual([]);
  });
});
