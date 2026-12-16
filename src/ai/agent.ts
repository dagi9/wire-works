import type { AiMessage, AiSettings, AiTransport } from './types';
import { ASSISTANT_TOOLS, runAssistantTool, type AssistantEnvironment } from './tools';
import { presentCommandLine } from '../app/actionPresentation';

/**
 * E29 — the agent loop.
 *
 * The loop is the whole of the "agentic" part: the model asks for a tool, the
 * tool runs inside the app, the result goes back to the model, and so on until
 * the model answers with text. Three walls keep it honest:
 *
 *   - the **tool list** is the reach (there is no other way to act);
 *   - the **step budget** stops a loop that never ends;
 *   - the **approval broker** lets the maker say no before a command runs.
 *
 * The loop is pure: the transport is injected, so the whole thing is testable
 * without a network and without a model.
 */

/** How many tool steps one turn may take. */
export const DEFAULT_MAX_STEPS = 8;

/** One command the assistant ran. */
export interface AgentCommandRecord {
  /** The command line (kept internally for the model and logs). */
  command: string;
  /** What the maker sees. */
  title: string;
  /** Extra values the maker sees. */
  detail: string;
  /** Did it run? */
  ok: boolean;
  /** What the app said. */
  message: string;
}

/** The result of one turn. */
export interface AgentTurnResult {
  /** Did the turn finish? */
  ok: boolean;
  /** The answer of the assistant (empty when it failed). */
  content: string;
  /** The conversation after the turn — the system message, the history and the new messages. */
  history: AiMessage[];
  /** Why it failed. */
  message?: string;
  /** The commands the assistant ran during the turn. */
  commands: AgentCommandRecord[];
}

/** The options of a turn. */
export interface AgentTurnOptions {
  /** The transport to the model. */
  transport: AiTransport;
  /** The world the tools work in. */
  environment: AssistantEnvironment;
  /** The settings of the maker. */
  settings: AiSettings;
  /** The conversation so far (it starts with the system message). */
  history: AiMessage[];
  /** What the maker said. */
  userMessage: string;
  /** How many tool steps the turn may take. */
  maxSteps?: number;
}

/** Parse the arguments of a tool call; a broken argument list is an empty list. */
function parseArguments(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * Run one turn of the conversation.
 *
 * The history that comes in is kept (and returned with the new messages), so
 * the panel can keep the conversation between the turns.
 */
export async function runAssistantTurn(options: AgentTurnOptions): Promise<AgentTurnResult> {
  const maxSteps = Math.max(1, options.maxSteps ?? DEFAULT_MAX_STEPS);
  const history: AiMessage[] = [...options.history];
  if (options.userMessage.trim()) {
    history.push({ role: 'user', content: options.userMessage });
  }

  const commands: AgentCommandRecord[] = [];
  let steps = 0;

  while (steps < maxSteps) {
    steps += 1;
    let response;
    try {
      response = await options.transport.chat({
        baseUrl: options.settings.baseUrl,
        model: options.settings.model,
        apiKey: options.settings.apiKey,
        messages: history,
        tools: ASSISTANT_TOOLS,
        reasoningEffort: options.settings.reasoningEffort
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, content: '', history, message: `The model call failed: ${message}`, commands };
    }

    if (!response.ok || !response.reply) {
      return {
        ok: false,
        content: '',
        history,
        message: response.message ?? 'The model call failed.',
        commands
      };
    }

    const reply = response.reply;
    const assistantMessage: AiMessage = {
      role: 'assistant',
      content: reply.content ?? '',
      reasoning: reply.reasoning
    };
    if (reply.toolCalls.length > 0) assistantMessage.toolCalls = reply.toolCalls;
    history.push(assistantMessage);

    if (reply.toolCalls.length === 0) {
      return { ok: true, content: reply.content ?? '', history, commands };
    }

    for (const call of reply.toolCalls) {
      const args = parseArguments(call.arguments);
      const result = await runAssistantTool(call.name, args, options.environment);
      if (call.name === 'run_command' && typeof args.command === 'string') {
        const presentation = presentCommandLine(args.command);
        commands.push({
          command: args.command,
          title: presentation.title,
          detail: presentation.detail,
          ok: result.ok,
          message: result.content
        });
      }
      history.push({
        role: 'tool',
        toolCallId: call.id,
        content: result.content
      });
    }
  }

  return {
    ok: false,
    content: '',
    history,
    message: `The assistant stopped after ${maxSteps} steps. The maker can ask again to continue.`,
    commands
  };
}
