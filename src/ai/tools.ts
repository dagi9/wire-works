import type { AiToolDefinition } from './types';
import { searchKnowledge } from './knowledge';
import { humanReadableCommandReference, presentCommandLine } from '../app/actionPresentation';

/**
 * E29 — the tools of the assistant.
 *
 * The reach of the assistant is this list and nothing else. There is no tool
 * that writes a file, runs a shell or reaches the network: the only way the
 * assistant can change the document is the same internal action dispatcher used
 * by the maker's GUI forms.
 *
 * Every tool is a pure function of the environment, so the whole reach can be
 * tested without a model.
 */

/** What a tool did. */
export interface ToolResult {
  /** The text that goes back to the model. */
  content: string;
  /** Did it work? */
  ok: boolean;
}

/** The world the tools work in. */
export interface AssistantEnvironment {
  /** Runs a command line through the app's own parser and dispatch. */
  runCommand: (commandLine: string) => { ok: boolean; message: string };
  /** The live state of the app, as text. */
  context: () => string;
  /**
   * Asks the maker to approve an action.
   *
   * The promise settles with `true` when the maker runs it and `false` when
   * the maker dismisses it. A dismissed action never runs.
   */
  requestApproval?: (action: { title: string; detail: string }) => Promise<boolean>;
}

/** The tools, in the shape the API expects. */
export const ASSISTANT_TOOLS: AiToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'run_command',
      description:
        'Run one approved app action through the internal action dispatcher. Use it to draw, add parts, name sections, add intent, derive the jig and cut list, or record bench evidence. The maker sees the proposed action and its values before approval. Every applied action becomes one undoable entry in the document history.',
      parameters: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: 'The command line to run, exactly as the maker would type it.'
          },
          why: {
            type: 'string',
            description: 'One short line: what this command is for. It is shown to the maker.'
          }
        },
        required: ['command']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'inspect_document',
      description:
        'Read the state of the app right now: the sketches, the named sections, the parts, the jigs, the findings of the design-health pass, the selection and the last commands. Call it before you act on a piece you have not seen.',
      parameters: {
        type: 'object',
        properties: {}
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'look_up_knowledge',
      description:
        'Search the knowledge of the app: the workflow, the commands, the numbers of the workshop (bend radius, gauges, bead bores, jump rings, temper factors, loop turns), the techniques of the toolbox, the bench tips and the troubleshooting. Use it whenever the maker asks how something is done or why something happens.',
      parameters: {
        type: 'object',
        properties: {
          topic: {
            type: 'string',
            description: 'What to look up, in the words of the maker.'
          }
        },
        required: ['topic']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_commands',
      description:
        'List the app actions available to the maker in plain language. Use it when the maker asks what the app can do.',
      parameters: {
        type: 'object',
        properties: {}
      }
    }
  }
];

/** The name of a tool. */
export type AssistantToolName = 'run_command' | 'inspect_document' | 'look_up_knowledge' | 'list_commands';

/** Is this a tool the assistant may call? */
export function isAssistantTool(name: string): name is AssistantToolName {
  return ASSISTANT_TOOLS.some((tool) => tool.function.name === name);
}

/** Run one tool. */
export async function runAssistantTool(
  name: string,
  args: Record<string, unknown>,
  environment: AssistantEnvironment
): Promise<ToolResult> {
  if (!isAssistantTool(name)) {
    // The model asked for something outside the reach of the assistant. It is
    // refused here, not in the model.
    return {
      ok: false,
      content: `Unknown tool "${name}". The assistant may only use: ${ASSISTANT_TOOLS.map((tool) => tool.function.name).join(', ')}.`
    };
  }

  if (name === 'inspect_document') {
    return { ok: true, content: environment.context() };
  }

  if (name === 'list_commands') {
    return { ok: true, content: humanReadableCommandReference() };
  }

  if (name === 'look_up_knowledge') {
    const topic = typeof args.topic === 'string' ? args.topic : '';
    if (!topic.trim()) return { ok: false, content: 'The topic is empty. Ask for a topic in the words of the maker.' };
    const hits = searchKnowledge(topic, 6);
    if (hits.length === 0) return { ok: false, content: 'Nothing in the knowledge of the app matches that topic.' };
    const content = hits
      .map((hit) => `### ${hit.chunk.document} — ${hit.chunk.title}\n${hit.chunk.text}`)
      .join('\n\n');
    return { ok: true, content };
  }

  // run_command
  const command = typeof args.command === 'string' ? args.command.trim() : '';
  if (!command) return { ok: false, content: 'The command is empty.' };
  const why = typeof args.why === 'string' ? args.why.trim() : '';

  if (environment.requestApproval) {
    const presentation = presentCommandLine(command);
    const approved = await environment.requestApproval({
      title: presentation.title,
      detail: presentation.detail ?? why ?? ''
    });
    if (!approved) {
      return { ok: false, content: `The maker dismissed the action. It did not run. Continue without it.` };
    }
  }

  const result = environment.runCommand(command);
  const presentation = presentCommandLine(command);
  return {
    ok: result.ok,
    content: result.ok ? `Done: ${presentation.title}` : `Could not ${presentation.title.toLowerCase()}: ${result.message}`
  };
}
