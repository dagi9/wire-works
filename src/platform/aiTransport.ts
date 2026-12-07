import type { AiChatRequest, AiChatResponse, AiTransport } from '../ai/types';
import { getDesktopBridge } from '../desktop/updateBridge';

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

/** The body of the request of the endpoint. */
export function chatCompletionBody(request: AiChatRequest): Record<string, unknown> {
  return {
    model: request.model,
    messages: request.messages.map((message) => {
      const out: Record<string, unknown> = { role: message.role, content: message.content };
      if (message.reasoning) out.reasoning_content = message.reasoning;
      if (message.toolCalls?.length) {
        out.tool_calls = message.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: call.arguments }
        }));
      }
      if (message.toolCallId) out.tool_call_id = message.toolCallId;
      return out;
    }),
    tools: request.tools,
    tool_choice: 'auto',
    reasoning_effort: request.reasoningEffort,
    temperature: 1,
    top_p: 0.95,
    stream: false
  };
}

/** The transport of the browser build: a direct call to the endpoint. */
function browserTransport(): AiTransport {
  return {
    async chat(request: AiChatRequest): Promise<AiChatResponse> {
      if (!request.apiKey) return { ok: false, message: 'No API key. Save the NVIDIA key in the assistant settings.' };
      const url = `${request.baseUrl.replace(/\/+$/, '')}/chat/completions`;
      let response: Response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${request.apiKey}`
          },
          body: JSON.stringify(chatCompletionBody(request))
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { ok: false, message: `The network call failed: ${message}` };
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
      return parseChatCompletion(payload);
    }
  };
}

/** The transport of the desktop build: the call goes through the main process. */
function desktopTransport(): AiTransport {
  return {
    async chat(request: AiChatRequest): Promise<AiChatResponse> {
      const bridge = getDesktopBridge();
      if (!bridge?.ai) return { ok: false, message: 'The desktop bridge has no assistant channel.' };
      let result: { ok: boolean; data?: unknown; message?: string };
      try {
        result = await bridge.ai.chat({
          baseUrl: request.baseUrl,
          model: request.model,
          messages: request.messages,
          tools: request.tools,
          reasoningEffort: request.reasoningEffort
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { ok: false, message: `The desktop assistant channel failed: ${message}` };
      }
      if (!result?.ok) return { ok: false, message: result?.message ?? 'The desktop assistant channel failed.' };
      return parseChatCompletion(result.data);
    }
  };
}

/** The transport of this build. */
export function createAiTransport(): AiTransport {
  if (getDesktopBridge()?.ai) return desktopTransport();
  return browserTransport();
}
