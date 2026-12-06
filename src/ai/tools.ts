import type { AiToolDefinition } from './types';
import { searchKnowledge } from './knowledge';

/**
 * E29 — the tools of the assistant.
 *
 * The reach of the assistant is this list and nothing else. There is no tool
 * that writes a file, runs a shell or reaches the network: the only way the
 * assistant can change the document is the same command line the maker types
 * in the command bar.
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
        'Run one command of the app. The command line is the same one the maker types in the command bar: "sketch Earring", "line 0 0 30 0", "stone add 8 6 4", "group add \"Earring hook\"", "jig v2", "relation wrap cmp_1 crv_2 wire=0.8". Use it to draw, to add parts, to name sections, to add intent, to derive the jig and the cut list. Every command becomes one entry of the document log and can be undone.',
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
        'The command line of the app, with the syntax of every verb. Use it when the maker asks what the app can do, or when you are not sure how a command is written.',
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

/** The command reference of the app — the text of `list_commands`. */
export const COMMAND_REFERENCE = `The command line of koko wire works (every verb below is what the app accepts):

- name <name> — rename the project
- tol modelling|fabrication|print <mm> — set a tolerance
- sketch <name> — start a sketch (becomes the active sketch)
- rename sk_xxx <name> — rename a sketch
- line x1 y1 x2 y2 — a straight wire run
- circle cx cy r — a closed circle of wire
- arc cx cy r startDeg sweepDeg — an arc (the last number is the sweep)
- cubic x0 y0 x1 y1 x2 y2 x3 y3 — a cubic Bézier segment
- shape rect|ellipse|polygon|star cx cy … — a primitive shape
- curve split <curveId> [t] — split a curve
- curve splitat <curveId> <curveId> — split where two curves cross
- curve offset <curveId> <mm> — offset a curve
- curve fillet <curveId> <curveId> <radiusMm> — round a corner
- curve wire <curveId> <mm|off> — set the wire diameter of a curve
- curve delete <curveId> — delete a curve
- mirror x1 y1 x2 y2 — mirror the selection
- strand <text> — make a strand from the selection
- underlay data:<dataUrl> mmPerPx=<mm> [opacity=…] [locked=…] — a picture under the sketch
- underlay remove — take the picture away
- stroke x1 y1 x2 y2 … [spacing=…] — a stabilised freehand stroke
- trace <componentId> curve <curveId> | points x1 y1 … — trace a silhouette into a part
- stone add <w> <h> <d> [name] [x=… y=…] — a stone
- bead add <outer> <bore> [name] [x=… y=…] — a bead
- resin add <w> <h> <d> [name] [x=… y=…] — a resin region
- finding add <type> [name] — earring-hook, jump-ring, head-pin, eye-pin, clasp, bail, connector
- component remove <componentId> — remove a part
- group add <name> [memberId …] — a named section
- group rename <groupId> <name> | group join <groupId> <memberId …> | group leave <groupId> <memberId …>
- group lock | unlock | hide | show | group delete <groupId>
- param <name>=<expression> | param set <name>=<value> | param remove <name>
- relation wrap <componentId> <curveId> wire=<mm> [clearance=…] [corner=…]
- relation tangent <componentId> <curveId> | relation concentric <id> <id> | relation symmetric <id> <id> [axis=x|y]
- relation offset <componentId> <curveId> <mm> | relation length <curveId> <curveId> | relation remove <relationId>
- library add <stone|bead|finding|technique|recipe> <name> [key=value …] | library remove <entryId>
- recipe <id> [key=value …] — insert a technique (rcp_bezel_stone, rcp_prong_stone, rcp_wrap_stone, rcp_bail_for_bead, rcp_head_pin_bead, rcp_eye_pin_loop, rcp_jump_ring, rcp_coil, rcp_spiral, rcp_ear_wire_attach, rcp_cuff, rcp_ring)
- jig v2 [name] [wire=…] [radius=…] [material=…] — the smart jig, the operation sequence and the cut list
- jig [name] — the first generator
- ring | pendant | cuff — a product generator
- material supplier=… product=… lot=… alloy=… temper=dead-soft|half-hard|full-hard surface=bare|coated nominal=<mm> [measured=…] [stock=…]
- calibration <materialId> <measuredMm> <nominalMm> <surfaces> [tempers]
- fixture <name> <type> [mandrels=…] [notes=…] — a fixture (mandrel, angle-bend, coil, pull-through, surface, other)
- measure batch=… fixture=… type=… date=… operator=… specimen=… method=… [raw_…=…] [derived_…=…]
- measure reject <measurementId> <reason>
- specimen batch=… [desc=…] [feature=…] [expected=…]
- test result <specimenId> value=… [accepted=…] [reason=…]
- release feat_xxx Preview|ManufacturingValidated
- weave generate <pattern> [width=…] [height=…] [ends=…] [picks=…] — the weaving lives behind the weave provider
`;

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
    return { ok: true, content: COMMAND_REFERENCE };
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
    const approved = await environment.requestApproval({
      title: why || command,
      detail: command
    });
    if (!approved) {
      return { ok: false, content: `The maker dismissed "${command}". It did not run. Continue without it.` };
    }
  }

  const result = environment.runCommand(command);
  return {
    ok: result.ok,
    content: result.ok ? `Done: ${command}` : `The command "${command}" was refused: ${result.message}`
  };
}
