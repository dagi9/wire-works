import type { AiChatRequest, AiChatResponse, AiModelsRequest, AiModelsResponse, AiTransport } from '../ai/types';
import { cleanApiKey, isNvidiaBaseUrl } from '../ai/types';
import { chatBodies, chatCompletionBody, isExtraFieldRejection } from '../ai/providerModels';
import { getDesktopBridge } from '../desktop/updateBridge';

export { chatBodies, chatCompletionBody, isExtraFieldRejection };

/**
 * E29 — the transport to the model.
 *
 * The API is OpenAI-compatible: `POST {baseUrl}/chat/completions` with the
 * model, the messages, the tools and `reasoning_effort`. The provider is
 * NVIDIA's hosted endpoint (`https://integrate.api.nvidia.com/v1`).
 *
 * The desktop build proxies the call through the Electron main process: the
 * key stays there (it is added as the `Authorization` header in the main
 * process) and the renderer never sees it. The browser build calls the
 * endpoint directly with the key from `localStorage`.
 */

/** The raw answer of the endpoint. */
interface RawToolCall {
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: string };
}

/** Read the tool calls of a raw message. */
function rawToolCalls(message: Record<string, unknown>): { id: string; name: string; arguments: string }[] {
  const raw = message.tool_calls;
  if (!Array.isArray(raw)) return [];
  const calls: { id: string; name: string; arguments: string }[] = [];
  for (const item of raw as RawToolCall[]) {
    if (!item?.function?.name) continue;
    calls.push({
      id: typeof item.id === 'string' && item.id ? item.id : `call_${calls.length + 1}`,
      name: item.function.name,
      arguments: typeof item.function.arguments === 'string' ? item.function.arguments : ''
    });
  }
  return calls;
}

/**
 * Turn the answer of the endpoint into the reply of the assistant.
 *
 * The reasoning of the model comes back in `reasoning_content`; it is kept,
 * because the whole assistant message — the thinking included — has to go
 * back into the history for the chain of tool calls to continue.
 */
export function parseChatCompletion(payload: unknown): AiChatResponse {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, message: 'The model returned an empty answer.' };
  }
  const body = payload as Record<string, any>;
  if (body.error) {
    const error = body.error;
    const message = typeof error === 'string' ? error : (error?.message ?? 'The model call failed.');
    return { ok: false, message };
  }
  const choice = Array.isArray(body.choices) ? body.choices[0] : undefined;
  const message = choice?.message as Record<string, unknown> | undefined;
  if (!message) {
    return { ok: false, message: 'The model returned no message.' };
  }
  const content = typeof message.content === 'string' ? message.content : '';
  const reasoningRaw = message.reasoning_content ?? message.reasoning;
  const reasoning = typeof reasoningRaw === 'string' ? reasoningRaw : undefined;
  return {
    ok: true,
    reply: {
      content,
      reasoning,
      toolCalls: rawToolCalls(message)
    }
  };
}

/** The raw reason in the answer of the endpoint, if there is one. */
function errorDetail(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const body = payload as Record<string, any>;
  const error = body.error;
  if (typeof error === 'string' && error.trim()) return error.trim();
  if (error && typeof error === 'object') {
    const message = (error as Record<string, unknown>).message;
    if (typeof message === 'string' && message.trim()) return message.trim();
  }
  for (const field of ['message', 'detail', 'title']) {
    const value = body[field];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

/**
 * The reason of a failed call, read out of the answer of the endpoint.
 *
 * The endpoint answers with several shapes: `error.message`, a plain `error`
 * string, `message`, `detail` or `title`. When there is nothing to read, the
 * status speaks: 401/403 mean the key, 429 means the rate limit.
 */
export function apiErrorMessage(payload: unknown, status: number): string {
  const detail = errorDetail(payload);
  if (status === 401 || status === 403) {
    const reason = detail ? `: ${detail}` : '';
    return `The endpoint refused the key (${status})${reason}. Check the NVIDIA API key.`;
  }
  if (status === 429) {
    const reason = detail ? `: ${detail}` : '';
    return `The endpoint is rate-limiting the calls (429)${reason}. Wait a moment and try again.`;
  }
  return detail ?? `The endpoint answered ${status}.`;
}

/** The body of the request of the endpoint lives in `src/ai/providerModels.ts`. */

/** The path of the local development proxy; the Vite server forwards it to NVIDIA. */
export const LOCAL_PROXY_PATH = '/api/nvidia';

/** Is the page served from this machine? */
function isLocalPage(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

/**
 * The URL of the local development proxy for an endpoint of the provider.
 *
 * NVIDIA sends no CORS headers, so a browser page cannot call it directly.
 * The development server (and the preview server) forwards `/api/nvidia` to
 * NVIDIA from the machine, which is the same path the desktop build takes
 * through the main process.
 */
export function localProxyUrl(baseUrl: string, path = '/chat/completions'): string | undefined {
  if (typeof window === 'undefined') return undefined;
  if (!isNvidiaBaseUrl(baseUrl)) return undefined;
  if (!isLocalPage()) return undefined;
  const suffix = baseUrl.replace(/^https?:\/\/integrate\.api\.nvidia\.com/i, '').replace(/\/+$/, '');
  return `${LOCAL_PROXY_PATH}${suffix}${path}`;
}

/** The URL of the catalogue through the local development proxy. */
export function localProxyModelsUrl(baseUrl: string): string | undefined {
  return localProxyUrl(baseUrl, '/models');
}

/** The call itself; a network failure answers nothing. */
async function postJson(url: string, init: RequestInit): Promise<Response | undefined> {
  try {
    return await fetch(url, init);
  } catch {
    return undefined;
  }
}

/** Is this the answer of the endpoint (and not the index of a static server or an error page)? */
function isJsonAnswer(response: Response): boolean {
  const contentType = response.headers.get('content-type') ?? '';
  return contentType.includes('json');
}

/**
 * One call to the endpoint.
 *
 * The answer is the raw body of the endpoint (parsed) and the status — the
 * caller decides what to do with a refused body.
 */
async function callChat(
  url: string,
  viaProxy: string | undefined,
  headers: Record<string, string>,
  body: Record<string, unknown>
): Promise<{ response?: Response; payload?: unknown; failure?: string }> {
  const init: RequestInit = { method: 'POST', headers, body: JSON.stringify(body) };
  let response = viaProxy ? await postJson(viaProxy, init) : undefined;
  let proxyReturnedNonJson = false;
  if (response && !isJsonAnswer(response)) {
    proxyReturnedNonJson = true;
    response = undefined;
  }
  if (!response) response = await postJson(url, init);
  if (!response) {
    return {
      failure: viaProxy
        ? (proxyReturnedNonJson
            ? 'The local development proxy returned an unexpected response (not JSON). ' +
              'Is the preview server running on the same port?'
            : 'The network call failed: the answer never arrived. Check the connection and try again.')
        : 'NVIDIA does not answer a browser page. ' +
          'Use the desktop build of koko wire works - it proxies the call and keeps the key in the main process.'
    };
  }
  const text = await response.text();
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = { error: text.slice(0, 400) };
  }
  return { response, payload };
}

/** The transport of the browser build: a direct call to the endpoint. */
function browserTransport(): AiTransport {
  return {
    async chat(request: AiChatRequest): Promise<AiChatResponse> {
      if (!request.apiKey) return { ok: false, message: 'No API key. Save the NVIDIA key in the assistant settings.' };
      const url = `${request.baseUrl.replace(/\/+$/, '')}/chat/completions`;
      // NVIDIA sends no CORS headers, so a browser page cannot call it
      // directly. The local development server (and the preview server)
      // forwards `/api/nvidia` to NVIDIA from the machine - the same way the
      // desktop build proxies the call through the main process.
      const viaProxy = localProxyUrl(request.baseUrl);
      const headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${cleanApiKey(request.apiKey)}`
      };
      // The bodies to try: the one in the shape of the model, and — when the
      // endpoint refuses a field — the plainer ones.
      const bodies = chatBodies(request);
      let attempt: Awaited<ReturnType<typeof callChat>> = { failure: 'The call failed.' };
      for (const body of bodies) {
        attempt = await callChat(url, viaProxy, headers, body);
        if (!attempt.response) break;
        if (attempt.response.ok || !isExtraFieldRejection(attempt.payload)) break;
      }
      if (!attempt.response) return { ok: false, message: attempt.failure ?? 'The call failed.' };
      if (!attempt.response.ok) {
        return { ok: false, message: apiErrorMessage(attempt.payload, attempt.response.status) };
      }
      return parseChatCompletion(attempt.payload);
    },

    async models(request: AiModelsRequest): Promise<AiModelsResponse> {
      const url = `${request.baseUrl.replace(/\/+$/, '')}/models`;
      const init: RequestInit = {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(request.apiKey ? { Authorization: `Bearer ${request.apiKey.trim()}` } : {})
        }
      };
      const viaProxy = localProxyModelsUrl(request.baseUrl);
      let response = viaProxy ? await postJson(viaProxy, init) : undefined;
      if (response && !isJsonAnswer(response)) response = undefined;
      if (!response) response = await postJson(url, init);
      if (!response) {
        return {
          ok: false,
          message:
            'The catalogue of NVIDIA could not be reached. Check the connection and try again.'
        };
      }
      const text = await response.text();
      let payload: unknown;
      try {
        payload = JSON.parse(text);
      } catch {
        payload = { error: text.slice(0, 400) };
      }
      if (!response.ok) {
        return { ok: false, message: apiErrorMessage(payload, response.status) };
      }
      const list = (payload as { data?: Array<{ id?: unknown }> })?.data;
      if (!Array.isArray(list)) {
        return { ok: false, message: 'NVIDIA answered with a catalogue the app does not understand.' };
      }
      const models = list.map((entry) => (typeof entry?.id === 'string' ? entry.id : '')).filter(Boolean);
      return { ok: true, models };
    }
  };
}

/** The transport of the desktop build: the call goes through the main process. */
function desktopTransport(): AiTransport {
  return {
    async chat(request: AiChatRequest): Promise<AiChatResponse> {
      const bridge = getDesktopBridge();
      if (!bridge?.ai) return { ok: false, message: 'The desktop bridge has no assistant channel.' };
      const ai = bridge.ai;
      // The body is built here, in the shape of the model; the main process
      // only adds the key and sends it on.
      const ask = async (body: Record<string, unknown>) => {
        try {
          return await ai.chat({ body });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          return { ok: false, message: `The desktop assistant channel failed: ${message}` };
        }
      };
      // The bodies to try: the one in the shape of the model, and — when the
      // endpoint refuses a field — the plainer ones.
      const bodies = chatBodies(request);
      let result = await ask(bodies[0]);
      for (const body of bodies.slice(1)) {
        if (result.ok || !isExtraFieldRejection(result.data)) break;
        result = await ask(body);
      }
      if (!result?.ok) return { ok: false, message: result?.message ?? 'The desktop assistant channel failed.' };
      return parseChatCompletion(result.data);
    },

    async models(request: AiModelsRequest): Promise<AiModelsResponse> {
      const bridge = getDesktopBridge();
      if (!bridge?.ai?.models) return { ok: false, message: 'The desktop bridge has no catalogue channel.' };
      let result: { ok: boolean; data?: unknown; message?: string };
      try {
        result = await bridge.ai.models({ baseUrl: request.baseUrl });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { ok: false, message: `The desktop assistant channel failed: ${message}` };
      }
      if (!result?.ok) return { ok: false, message: result?.message ?? 'The desktop assistant channel failed.' };
      const list = (result.data as { data?: Array<{ id?: unknown }> })?.data;
      if (!Array.isArray(list)) {
        return { ok: false, message: 'NVIDIA answered with a catalogue the app does not understand.' };
      }
      const models = list.map((entry) => (typeof entry?.id === 'string' ? entry.id : '')).filter(Boolean);
      return { ok: true, models };
    }
  };
}

/** The transport of this build. */
export function createAiTransport(): AiTransport {
  if (getDesktopBridge()?.ai) return desktopTransport();
  return browserTransport();
}
