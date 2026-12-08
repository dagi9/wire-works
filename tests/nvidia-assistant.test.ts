import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_MODELS,
  DEFAULT_AI_SETTINGS,
  LEGACY_MINIMAX_BASE_URL,
  NVIDIA_BASE_URL,
  NVIDIA_MODEL,
  cleanApiKey,
  isLegacyMiniMaxBaseUrl,
  normalizeAiSettings,
  type AiChatRequest
} from '../src/ai/types';
import { apiErrorMessage, chatBodies, chatCompletionBody, createAiTransport, isExtraFieldRejection, localProxyUrl } from '../src/platform/aiTransport';
import { takesReasoningEffort, takesTools } from '../src/ai/providerModels';
import { AiSettingsStorage } from '../src/platform/aiSettingsStorage';
import { loadPersistedAiSettings, savePersistedAiSettings } from '../src/app/aiStore';
import type { KeyValueStorage } from '../src/platform/config';

/**
 * The bench assistant on NVIDIA.
 *
 * The provider of the assistant changed from the MiniMax cloud to NVIDIA's
 * hosted endpoint. The model, the tools, the approvals and the command log did
 * not change — the endpoint did, together with the key that goes with it.
 *
 * Two things matter most here:
 *
 *   - the old setup moves over without dragging the old key along (a MiniMax
 *     key is not an NVIDIA key, and it must never be sent to NVIDIA);
 *   - the key still never travels back to the renderer.
 */

/** A memory storage that behaves like `localStorage`. */
function memoryStorage(): KeyValueStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    }
  };
}

/** A stand-in for the answer of the endpoint (only what the transport reads). */
function fakeResponse(status: number, payload: unknown): Response {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    text: async () => text
  } as unknown as Response;
}

/** A request of one turn. */
function request(overrides: Partial<AiChatRequest> = {}): AiChatRequest {
  return {
    baseUrl: NVIDIA_BASE_URL,
    model: NVIDIA_MODEL,
    apiKey: 'nvidia-secret',
    messages: [{ role: 'user', content: 'hello' }],
    tools: [
      {
        type: 'function',
        function: { name: 'run_command', description: 'run one command', parameters: { type: 'object', properties: {} } }
      }
    ],
    reasoningEffort: 'medium',
    ...overrides
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as unknown as Record<string, unknown>).wireworks;
});

describe('the provider is NVIDIA', () => {
  it('points at the NVIDIA endpoint and at its model', () => {
    expect(DEFAULT_AI_SETTINGS.baseUrl).toBe('https://integrate.api.nvidia.com/v1');
    expect(DEFAULT_AI_SETTINGS.model).toBe('minimaxai/minimax-m3.1-flash');
    expect(AI_MODELS).toEqual(['minimaxai/minimax-m3.1-flash']);
  });

  it('keeps the thinking depth and the approval of the maker', () => {
    expect(DEFAULT_AI_SETTINGS.reasoningEffort).toBe('medium');
    expect(DEFAULT_AI_SETTINGS.confirmActions).toBe(true);
  });
});

describe('the migration from the old provider', () => {
  it('moves a MiniMax setup over to NVIDIA', () => {
    const settings = normalizeAiSettings({
      baseUrl: LEGACY_MINIMAX_BASE_URL,
      model: 'MiniMax-M3.1-Flash',
      apiKey: 'minimax-secret',
      reasoningEffort: 'high',
      confirmActions: false
    });
    expect(settings.baseUrl).toBe(NVIDIA_BASE_URL);
    expect(settings.model).toBe(NVIDIA_MODEL);
    // The old key is not an NVIDIA key: it is dropped, never sent over.
    expect(settings.apiKey).toBe('');
    // The choices of the maker survive the move.
    expect(settings.reasoningEffort).toBe('high');
    expect(settings.confirmActions).toBe(false);
  });

  it('knows the old endpoint in every spelling', () => {
    expect(isLegacyMiniMaxBaseUrl('https://api.minimax.io/v1')).toBe(true);
    expect(isLegacyMiniMaxBaseUrl('https://api.minimax.io')).toBe(true);
    expect(isLegacyMiniMaxBaseUrl('https://API.MINIMAX.IO/v1/')).toBe(true);
    expect(isLegacyMiniMaxBaseUrl(NVIDIA_BASE_URL)).toBe(false);
    expect(isLegacyMiniMaxBaseUrl('not an url')).toBe(false);
  });

  it('leaves another endpoint exactly as the maker set it', () => {
    const settings = normalizeAiSettings({
      baseUrl: 'https://my-own-server.example/v1',
      model: 'my-own-model',
      apiKey: 'secret'
    });
    expect(settings.baseUrl).toBe('https://my-own-server.example/v1');
    expect(settings.model).toBe('my-own-model');
    expect(settings.apiKey).toBe('secret');
  });

  it('repairs a half-moved setup: NVIDIA with an old model name', () => {
    // The maker pointed the endpoint at NVIDIA but kept the old model and the
    // old key: the model is repaired and the old key is dropped.
    const settings = normalizeAiSettings({
      baseUrl: NVIDIA_BASE_URL,
      model: 'MiniMax-M3.1-Flash',
      apiKey: 'minimax-secret'
    });
    expect(settings.baseUrl).toBe(NVIDIA_BASE_URL);
    expect(settings.model).toBe(NVIDIA_MODEL);
    expect(settings.apiKey).toBe('');
  });

  it('keeps a model that is not an old one', () => {
    const settings = normalizeAiSettings({
      baseUrl: NVIDIA_BASE_URL,
      model: 'nvidia/other-model',
      apiKey: 'nvidia-secret'
    });
    expect(settings.model).toBe('nvidia/other-model');
    expect(settings.apiKey).toBe('nvidia-secret');
  });

  it('purges the old key from the browser storage', () => {
    const storage = memoryStorage();
    storage.setItem(
      'wireworks.ai.v1',
      JSON.stringify({ baseUrl: LEGACY_MINIMAX_BASE_URL, model: 'MiniMax-M3.1-Flash', apiKey: 'minimax-secret' })
    );
    const settings = new AiSettingsStorage(storage).load();
    expect(settings.apiKey).toBe('');
    expect(settings.baseUrl).toBe(NVIDIA_BASE_URL);
    // The key is really gone from the storage, not only hidden by the reader.
    const written = JSON.parse(storage.values.get('wireworks.ai.v1') ?? '{}');
    expect(written.apiKey).toBe('');
    expect(written.baseUrl).toBe(NVIDIA_BASE_URL);
  });

  it('migrates the settings file of the desktop build too', () => {
    const source = readFileSync(resolve(process.cwd(), 'electron/main.cjs'), 'utf8');
    expect(source).toContain('api.minimax.io');
    expect(source).toContain('integrate.api.nvidia.com/v1');
    expect(source).toContain('minimaxai/minimax-m3.1-flash');
    // The old key is dropped on the way, not kept in the file.
    expect(source).toMatch(/apiKey:\s*''/);
    // The flag that the panel shows follows the key that is really saved.
    expect(source).toMatch(/next\.hasKey\s*=/);
  });
});

describe('the transport to NVIDIA', () => {
  it('asks the endpoint for JSON and sends the model in the shape it takes', async () => {
    const calls: Array<[string, RequestInit]> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return fakeResponse(200, { choices: [{ message: { content: 'Hello.' } }] });
    });
    const answer = await createAiTransport().chat(request({ reasoningEffort: 'high' }));
    expect(answer.ok).toBe(true);
    expect(answer.reply?.content).toBe('Hello.');
    expect(calls).toHaveLength(1);
    const [, init] = calls[0];
    const headers = init.headers as Record<string, string>;
    expect(headers.Accept).toBe('application/json');
    expect(headers.Authorization).toBe('Bearer nvidia-secret');
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('minimaxai/minimax-m3.1-flash');
    // NVIDIA checks the body against the schema of the model, and that
    // schema says `additionalProperties: false`.
    expect(body.reasoning_effort).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
    expect(body.top_p).toBe(0.95);
    expect(body.stream).toBe(false);
    expect(body.tools).toHaveLength(1);
  });

  it('never calls the endpoint without a key', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const answer = await createAiTransport().chat(request({ apiKey: '' }));
    expect(answer.ok).toBe(false);
    expect(answer.message).toMatch(/NVIDIA key/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('the body of the call', () => {
  it('sends the model of NVIDIA only the fields it takes', () => {
    // The schema of minimaxai/minimax-m3.1-flash (NVIDIA's reference):
    // messages, model, tools, max_tokens, seed, stream, stream_options,
    // temperature, top_p - and `additionalProperties: false`.
    const body = chatCompletionBody(request({ reasoningEffort: 'high' }));
    expect(Object.keys(body).sort()).toEqual(['messages', 'model', 'stream', 'temperature', 'tools', 'top_p']);
  });

  it('gives the thinking depth to a model that takes one', () => {
    // The schema of moonshotai/kimi-k3.1-pro takes `reasoning_effort`
    // (low, medium, high, max) in place of `top_p`.
    const body = chatCompletionBody(request({ model: 'moonshotai/kimi-k3.1-pro', reasoningEffort: 'high' }));
    expect(body.reasoning_effort).toBe('high');
    expect(body.top_p).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
  });

  it('takes the nearest thinking depth the model knows', () => {
    const body = chatCompletionBody(request({ model: 'moonshotai/kimi-k3.1-pro', reasoningEffort: 'xhigh' }));
    expect(body.reasoning_effort).toBe('max');
  });

  it('never gives a model a depth it does not know', () => {
    // The schema of nvidia/nemotron-3-ultra-550b-a55b knows none, medium
    // and high - never "low", and never "none".
    const body = chatCompletionBody(request({ model: 'nvidia/nemotron-3-ultra-550b-a55b', reasoningEffort: 'low' }));
    expect(body.reasoning_effort).toBe('medium');
    const other = chatCompletionBody(
      request({ model: 'nvidia/nemotron-3-ultra-550b-a55b', reasoningEffort: 'xhigh' })
    );
    expect(other.reasoning_effort).toBe('high');
  });

  it('leaves the tools away from a model that takes none', () => {
    // The schema of nvidia/nemotron-3.5-lightning-30b-a3b has no `tools`.
    const body = chatCompletionBody(request({ model: 'nvidia/nemotron-3.5-lightning-30b-a3b' }));
    expect(body.tools).toBeUndefined();
    expect(body.top_p).toBe(0.95);
    expect(takesTools(NVIDIA_BASE_URL, 'nvidia/nemotron-3.5-lightning-30b-a3b')).toBe(false);
    expect(takesTools(NVIDIA_BASE_URL, 'minimaxai/minimax-m3.1-flash')).toBe(true);
  });

  it('keeps the whole body for another endpoint', () => {
    const body = chatCompletionBody(
      request({ baseUrl: 'https://my-own-server.example/v1', reasoningEffort: 'xhigh' })
    );
    expect(body.reasoning_effort).toBe('xhigh');
    expect(body.tool_choice).toBe('auto');
    expect(body.top_p).toBe(0.95);
  });

  it('tells when a model takes no thinking depth', () => {
    expect(takesReasoningEffort(NVIDIA_BASE_URL, 'minimaxai/minimax-m3.1-flash')).toBe(false);
    expect(takesReasoningEffort(NVIDIA_BASE_URL, 'moonshotai/kimi-k3.1-pro')).toBe(true);
  });

  it('has a plainer body to fall back on', () => {
    const bodies = chatBodies(request({ model: 'minimaxai/minimax-m3.1-flash' }));
    expect(bodies).toHaveLength(3);
    expect(Object.keys(bodies[1]).sort()).toEqual(['messages', 'model', 'stream', 'temperature', 'tools']);
    expect(Object.keys(bodies[2]).sort()).toEqual(['messages', 'model', 'stream', 'temperature']);
  });
});

describe('the endpoint refuses a field of the body', () => {
  const refusal = {
    detail: [
      {
        type: 'extra_forbidden',
        loc: ['body', 'reasoning_effort'],
        msg: 'Extra inputs are not permitted'
      }
    ]
  };

  it('is read out of the answer of the endpoint', () => {
    expect(isExtraFieldRejection(refusal)).toBe(true);
    expect(isExtraFieldRejection({ detail: 'Authorization failed' })).toBe(false);
    expect(isExtraFieldRejection({ status: 403, title: 'Forbidden' })).toBe(false);
  });

  it('tries again with a plainer body', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      if (bodies.length < 3) return fakeResponse(400, refusal);
      return fakeResponse(200, { choices: [{ message: { content: 'Hello.' } }] });
    });
    const answer = await createAiTransport().chat(request({ model: 'some/unknown-model' }));
    expect(answer.ok).toBe(true);
    expect(answer.reply?.content).toBe('Hello.');
    expect(bodies).toHaveLength(3);
    expect(bodies[0].reasoning_effort).toBe('medium');
    expect(bodies[1].reasoning_effort).toBeUndefined();
    expect(bodies[1].tool_choice).toBeUndefined();
    expect(bodies[1].top_p).toBeUndefined();
    expect(bodies[2].tools).toBeUndefined();
    expect(bodies[2].model).toBe('some/unknown-model');
  });

  it('keeps the reason when every body is refused', async () => {
    vi.stubGlobal('fetch', async () => fakeResponse(400, refusal));
    const answer = await createAiTransport().chat(request({ model: 'some/unknown-model' }));
    expect(answer.ok).toBe(false);
    expect(answer.message).toBeTruthy();
  });
});

describe('the browser build and the local proxy', () => {
  it('builds the proxy path for the endpoint of the provider', () => {
    expect(localProxyUrl(NVIDIA_BASE_URL)).toBe('/api/nvidia/v1/chat/completions');
    expect(localProxyUrl('https://integrate.api.nvidia.com')).toBe('/api/nvidia/chat/completions');
    // Another endpoint has no proxy: it is called directly.
    expect(localProxyUrl('https://my-own-server.example/v1')).toBeUndefined();
  });

  it('goes through the local proxy, because NVIDIA does not answer a browser', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      return fakeResponse(200, { choices: [{ message: { content: 'Hello.' } }] });
    });
    const answer = await createAiTransport().chat(request());
    expect(answer.ok).toBe(true);
    expect(answer.reply?.content).toBe('Hello.');
    // The proxy first: the browser never talks to NVIDIA directly.
    expect(calls).toEqual(['/api/nvidia/v1/chat/completions']);
  });

  it('falls back to the direct call when the proxy is not there', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      if (url.startsWith('/api/nvidia')) throw new TypeError('Failed to fetch');
      return fakeResponse(200, { choices: [{ message: { content: 'Direct.' } }] });
    });
    const answer = await createAiTransport().chat(request());
    expect(answer.ok).toBe(true);
    expect(calls).toEqual(['/api/nvidia/v1/chat/completions', 'https://integrate.api.nvidia.com/v1/chat/completions']);
  });

  it('does not mistake the index of a static server for the answer of the endpoint', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      if (url.startsWith('/api/nvidia')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'text/html' }),
          text: async () => '<!doctype html><title>koko</title>'
        } as unknown as Response;
      }
      return fakeResponse(200, { choices: [{ message: { content: 'Direct.' } }] });
    });
    const answer = await createAiTransport().chat(request());
    expect(answer.ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it('reports the real reason of NVIDIA, not the CORS wall', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.startsWith('/api/nvidia')) {
        return fakeResponse(403, { status: 403, title: 'Forbidden', detail: 'Authorization failed' });
      }
      throw new TypeError('Failed to fetch');
    });
    const answer = await createAiTransport().chat(request());
    expect(answer.ok).toBe(false);
    expect(answer.message).toBe(
      'The endpoint refused the key (403): Authorization failed. Check the NVIDIA API key.'
    );
  });
});

describe('the reason of a failed call', () => {
  it('reads the shapes the endpoint answers with', () => {
    expect(apiErrorMessage({ error: { message: 'Invalid API key' } }, 400)).toBe('Invalid API key');
    expect(apiErrorMessage({ error: 'model not found' }, 404)).toBe('model not found');
    expect(apiErrorMessage({ detail: 'quota exceeded' }, 400)).toBe('quota exceeded');
    expect(apiErrorMessage({ message: 'slow down' }, 400)).toBe('slow down');
  });

  it('names the key when the endpoint refuses it', () => {
    expect(apiErrorMessage({}, 401)).toBe('The endpoint refused the key (401). Check the NVIDIA API key.');
    expect(apiErrorMessage({}, 403)).toBe('The endpoint refused the key (403). Check the NVIDIA API key.');
  });

  it('carries the reason of the endpoint along', () => {
    // The shape NVIDIA really answers with.
    expect(apiErrorMessage({ status: 403, title: 'Forbidden', detail: 'Authorization failed' }, 403)).toBe(
      'The endpoint refused the key (403): Authorization failed. Check the NVIDIA API key.'
    );
  });

  it('names the rate limit', () => {
    expect(apiErrorMessage({}, 429)).toMatch(/rate-limiting/);
  });

  it('falls back to the status of the answer', () => {
    expect(apiErrorMessage({}, 500)).toBe('The endpoint answered 500.');
  });
});

describe('the key that was pasted', () => {
  it('is cleaned: no space, no newline, no pasted Bearer', () => {
    expect(cleanApiKey('  nvapi-abc \n')).toBe('nvapi-abc');
    expect(cleanApiKey('Bearer nvapi-abc')).toBe('nvapi-abc');
    expect(cleanApiKey('bearer   nvapi-abc  ')).toBe('nvapi-abc');
    expect(cleanApiKey(undefined)).toBe('');
  });

  it('is cleaned when the settings are repaired', () => {
    const settings = normalizeAiSettings({ apiKey: '  nvapi-abc \n' });
    expect(settings.apiKey).toBe('nvapi-abc');
  });

  it('is cleaned before it is sent', async () => {
    const calls: Array<[string, RequestInit]> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return fakeResponse(200, { choices: [{ message: { content: 'Hello.' } }] });
    });
    await createAiTransport().chat(request({ apiKey: '  nvapi-abc \n' }));
    const headers = calls[0][1].headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer nvapi-abc');
  });
});

describe('the catalogue of the provider', () => {
  it('reads the models NVIDIA serves', async () => {
    vi.stubGlobal('fetch', async () =>
      fakeResponse(200, { data: [{ id: 'minimaxai/minimax-m3.1-flash' }, { id: 'nvidia/nemotron-3.5-lightning-30b-a3b' }] })
    );
    const answer = await createAiTransport().models?.({ baseUrl: NVIDIA_BASE_URL });
    expect(answer?.ok).toBe(true);
    expect(answer?.models).toEqual(['minimaxai/minimax-m3.1-flash', 'nvidia/nemotron-3.5-lightning-30b-a3b']);
  });

  it('is read through the local proxy in the browser build', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      return fakeResponse(200, { data: [{ id: 'minimaxai/minimax-m3.1-flash' }] });
    });
    await createAiTransport().models?.({ baseUrl: NVIDIA_BASE_URL });
    expect(calls).toEqual(['/api/nvidia/v1/models']);
  });

  it('reports the reason when the catalogue is not there', async () => {
    vi.stubGlobal('fetch', async () => fakeResponse(500, { message: 'boom' }));
    const answer = await createAiTransport().models?.({ baseUrl: NVIDIA_BASE_URL });
    expect(answer?.ok).toBe(false);
    expect(answer?.message).toBe('boom');
  });
});

describe('the key stays in the main process', () => {
  it('never comes back to the renderer', async () => {
    (window as unknown as Record<string, unknown>).wireworks = {
      ai: {
        loadSettings: async () => ({
          baseUrl: NVIDIA_BASE_URL,
          model: NVIDIA_MODEL,
          reasoningEffort: 'medium',
          confirmActions: true,
          hasKey: true
        }),
        saveSettings: async () => ({}),
        chat: async () => ({ ok: true })
      }
    };
    const loaded = await loadPersistedAiSettings();
    expect(loaded.hasKey).toBe(true);
    expect(loaded.settings.apiKey).toBe('');
  });

  it('is not carried over the bridge of the model call', async () => {
    let seen: unknown = null;
    (window as unknown as Record<string, unknown>).wireworks = {
      ai: {
        loadSettings: async () => ({}),
        saveSettings: async () => ({}),
        chat: async (payload: unknown) => {
          seen = payload;
          return { ok: true, data: { choices: [{ message: { content: 'ok' } }] } };
        }
      }
    };
    const answer = await createAiTransport().chat(request({ apiKey: 'nvidia-secret' }));
    expect(answer.ok).toBe(true);
    expect(JSON.stringify(seen)).not.toContain('nvidia-secret');
  });

  it('travels to the main process when the maker saves it, and is reported as saved', async () => {
    let sent: unknown = null;
    (window as unknown as Record<string, unknown>).wireworks = {
      ai: {
        loadSettings: async () => ({}),
        saveSettings: async (payload: Record<string, unknown>) => {
          sent = payload;
          return { ...payload, hasKey: true };
        },
        chat: async () => ({ ok: true })
      }
    };
    const saved = await savePersistedAiSettings({ ...DEFAULT_AI_SETTINGS, apiKey: 'nvidia-secret' });
    expect((sent as Record<string, unknown>).apiKey).toBe('nvidia-secret');
    expect(saved.hasKey).toBe(true);
  });

  it('never leaves the key in the settings that come back', async () => {
    (window as unknown as Record<string, unknown>).wireworks = {
      ai: {
        loadSettings: async () => ({
          baseUrl: NVIDIA_BASE_URL,
          model: NVIDIA_MODEL,
          reasoningEffort: 'medium',
          confirmActions: true,
          hasKey: true,
          apiKey: 'nvidia-secret'
        }),
        saveSettings: async () => ({}),
        chat: async () => ({ ok: true })
      }
    };
    const loaded = await loadPersistedAiSettings();
    expect(loaded.settings.apiKey).toBe('');
  });
});
