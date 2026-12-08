import type { AiChatRequest, AiReasoningEffort } from './types';
import { isNvidiaBaseUrl } from './types';

/**
 * What the endpoint takes in the body of a call.
 *
 * NVIDIA checks the body against the schema of the model, and most of those
 * schemas say `additionalProperties: false` — a field the model does not know
 * is refused. The models are not alike:
 *
 * - `minimaxai/minimax-m3.1-flash` takes `messages`, `model`, `tools`,
 *   `max_tokens`, `seed`, `stream`, `stream_options`, `temperature` and
 *   `top_p` — and no `reasoning_effort`, no `tool_choice`.
 * - `moonshotai/kimi-k3.1-pro` takes the same, but with `reasoning_effort`
 *   (`low`, `medium`, `high`, `max`) in place of `top_p`, and no
 *   `tool_choice`.
 * - `nvidia/nemotron-3.5-lightning-30b-a3b` takes no `tools` at all — the
 *   model talks, but it cannot run the commands of the app.
 *
 * The schemas were read from the reference of NVIDIA:
 * `docs.api.nvidia.com/nim/reference/<model>-infer.md`. A model that is not
 * in the table gets the whole body, and the transport tries again with the
 * plain body when the endpoint refuses a field (`isExtraFieldRejection`) —
 * so a new model of NVIDIA works even before the table knows it.
 */
export interface RequestShape {
  /** Does the endpoint take the tools of the maker? */
  tools?: boolean;
  /** Does the endpoint take `tool_choice`? */
  toolChoice?: boolean;
  /** Does the endpoint take `top_p`? */
  topP?: boolean;
  /** The thinking depths the model takes. */
  reasoningEffort?: AiReasoningEffort[];
}

/** The thinking depths, from the shallowest to the deepest. */
const EFFORT_ORDER: AiReasoningEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

/**
 * The shape of the models of NVIDIA whose schema was read.
 *
 * The thinking depths are the ones of the app: a model that takes only
 * `none` and `high` is given `high` — never `none`, because "no thinking" is
 * not what the maker asked for.
 */
const MODEL_SHAPES: Record<string, RequestShape> = {
  'minimaxai/minimax-m3.1-flash': { tools: true, toolChoice: false, topP: true },
  'mistralai/mistral-large-4-1t-a52b': {
    tools: true,
    toolChoice: true,
    topP: true,
    reasoningEffort: ['high']
  },
  'moonshotai/kimi-k3.1-pro': {
    tools: true,
    toolChoice: false,
    topP: false,
    reasoningEffort: ['low', 'medium', 'high', 'max']
  },
  // The gemma family: no tools, no tool_choice.
  'google/gemma-3-12b-it': { tools: false, toolChoice: false, topP: true },
  'google/gemma-3-4b-it': { tools: false, toolChoice: false, topP: true },
  'google/gemma-3-27b-it': { tools: false, toolChoice: false, topP: true },
  // The nemotron family.
  'nvidia/nemotron-3-ultra-550b-a55b': {
    tools: false,
    toolChoice: false,
    topP: true,
    reasoningEffort: ['medium', 'high']
  },
  'nvidia/nemotron-3.5-bolt-e4b': { tools: true, toolChoice: true, topP: true },
  'nvidia/nemotron-3.5-lightning-30b-a3b': { tools: false, toolChoice: false, topP: true },
  'nvidia/nemotron-3.5-super-vl-120b-a12b': {
    tools: true,
    toolChoice: true,
    topP: true,
    reasoningEffort: ['low', 'high']
  },
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning': { tools: false, toolChoice: false, topP: true },
  'nvidia/nemotron-3.5-content-safety': { tools: false, toolChoice: false, topP: true },
  // The guard models talk, but they never run a command.
  'nvidia/llama-3.1-nemoguard-8b-topic-control': { tools: false, toolChoice: false, topP: true },
  'nvidia/llama-3.1-nemotron-safety-guard-8b-v3': { tools: false, toolChoice: false, topP: false },
  // The other models of the catalogue.
  'nvidia/riva-translate-4b-instruct-v2': { tools: false, toolChoice: false, topP: true },
  'poolside/laguna-xs-2.1': { tools: false, toolChoice: false, topP: true },
  'stepfun-ai/step-5-preview': { tools: true, toolChoice: true, topP: true },
  'thinkingmachines/inkling-2-small': { tools: false, toolChoice: false, topP: true },
  'z-ai/glm-5.3-flash': { tools: false, toolChoice: false, topP: true }
};

/**
 * The shape of a model.
 *
 * The schemas above are the ones of NVIDIA, so they only count when the call
 * goes to NVIDIA. Every other endpoint gets the whole body — the endpoint
 * refuses what it does not know, and the transport then tries again with the
 * plain body (`isExtraFieldRejection`).
 */
export function requestShape(baseUrl: string, model: string): RequestShape {
  const known = isNvidiaBaseUrl(baseUrl) ? MODEL_SHAPES[model.trim()] : undefined;
  if (known) return known;
  return { tools: true, toolChoice: true, topP: true, reasoningEffort: EFFORT_ORDER };
}

/**
 * The thinking depth the model takes.
 *
 * A model that takes no depth gets none — the field would be refused. A
 * model that takes fewer depths than the app knows gets the nearest one.
 */
export function clampReasoningEffort(
  shape: RequestShape,
  effort: AiReasoningEffort
): AiReasoningEffort | undefined {
  const allowed = shape.reasoningEffort;
  if (!allowed || allowed.length === 0) return undefined;
  if (allowed.includes(effort)) return effort;
  const wanted = EFFORT_ORDER.indexOf(effort);
  let best = allowed[0] as AiReasoningEffort;
  let bestDistance = Math.abs(EFFORT_ORDER.indexOf(best) - wanted);
  for (const candidate of allowed) {
    const distance = Math.abs(EFFORT_ORDER.indexOf(candidate) - wanted);
    // On a tie the deeper one wins — the maker asked for deep thinking.
    if (
      distance < bestDistance ||
      (distance === bestDistance && EFFORT_ORDER.indexOf(candidate) > EFFORT_ORDER.indexOf(best))
    ) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

/** The messages of the body, in the shape of the endpoint. */
function bodyMessages(request: AiChatRequest): Array<Record<string, unknown>> {
  return request.messages.map((message) => {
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
  });
}

/** The plain body — the fields every OpenAI-compatible endpoint takes. */
export function minimalChatBody(request: AiChatRequest): Record<string, unknown> {
  return {
    model: request.model,
    messages: bodyMessages(request),
    temperature: 1,
    stream: false
  };
}

/** The plain body and the tools, when the model takes them. */
function bodyWithTools(request: AiChatRequest, shape: RequestShape): Record<string, unknown> {
  const body = minimalChatBody(request);
  if (shape.tools !== false) body.tools = request.tools;
  return body;
}

/** The body of the request of the endpoint, in the shape of the model. */
export function chatCompletionBody(request: AiChatRequest): Record<string, unknown> {
  const shape = requestShape(request.baseUrl, request.model);
  const body = bodyWithTools(request, shape);
  if (shape.toolChoice) body.tool_choice = 'auto';
  if (shape.topP) body.top_p = 0.95;
  const effort = clampReasoningEffort(shape, request.reasoningEffort);
  if (effort) body.reasoning_effort = effort;
  return body;
}

/** Are the two bodies the same? */
function sameBody(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The bodies to try, in order.
 *
 * The first is the body in the shape of the model. When the endpoint refuses
 * a field, the next one is plainer — and the last one is the plainest of all
 * (no tools, no optional fields). A model that NVIDIA serves but the table
 * does not know yet therefore still works.
 */
export function chatBodies(request: AiChatRequest): Array<Record<string, unknown>> {
  const shape = requestShape(request.baseUrl, request.model);
  const bodies: Array<Record<string, unknown>> = [chatCompletionBody(request)];
  const withTools = bodyWithTools(request, shape);
  if (!sameBody(bodies[0], withTools)) bodies.push(withTools);
  const minimal = minimalChatBody(request);
  if (!sameBody(bodies[bodies.length - 1], minimal)) bodies.push(minimal);
  return bodies;
}

/**
 * Does the answer say that a field of the body is not allowed?
 *
 * NVIDIA answers a body with an unknown field with a 400 and a list of the
 * fields it does not take: `extra_forbidden` / "Extra inputs are not
 * permitted".
 */
export function isExtraFieldRejection(payload: unknown): boolean {
  const text = JSON.stringify(payload ?? '').toLowerCase();
  if (!text || text === '""') return false;
  return (
    text.includes('extra_forbidden') ||
    text.includes('extra inputs are not permitted') ||
    text.includes('additional properties') ||
    text.includes('unrecognized request argument') ||
    text.includes('unexpected keyword argument') ||
    text.includes('unknown field') ||
    text.includes('input should be') ||
    text.includes('value_error') ||
    text.includes('is not permitted')
  );
}

/**
 * Does the model take a thinking depth?
 *
 * The settings drawer tells the maker when the depth they chose has no
 * effect: the model thinks by itself and the answer carries the thinking.
 */
export function takesReasoningEffort(baseUrl: string, model: string): boolean {
  return clampReasoningEffort(requestShape(baseUrl, model), 'medium') !== undefined;
}

/**
 * Does the model take the tools of the maker?
 *
 * A model that takes no tools can talk, but it cannot run the commands of
 * the app — the settings drawer says so.
 */
export function takesTools(baseUrl: string, model: string): boolean {
  return requestShape(baseUrl, model).tools !== false;
}
