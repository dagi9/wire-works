import { describe, expect, it } from 'vitest';
import { knowledgeChunks, knowledgeDocuments, searchKnowledge } from '../src/ai/knowledge';
import { buildSystemPrompt, initialMessages } from '../src/ai/prompt';
import { ASSISTANT_TOOLS, runAssistantTool } from '../src/ai/tools';
import { runAssistantTurn, DEFAULT_MAX_STEPS } from '../src/ai/agent';
import { documentContext } from '../src/ai/context';
import { normalizeAiSettings, DEFAULT_AI_SETTINGS, type AiMessage, type AiTransport } from '../src/ai/types';
import { parseChatCompletion } from '../src/platform/aiTransport';
import { parseCommandLine } from '../src/app/commandLine';
import { createDocument } from '../src/document/store';
import { assistantEnvironment, useAssistantStore } from '../src/app/assistantStore';
import { useAppStore } from '../src/app/store';

/**
 * E29 — the bench assistant.
 *
 * The tests cover the three things that matter: the assistant knows the app
 * (the knowledge), it may only act through the app's own commands (the
 * guardrails), and every action it takes lands in the command log (invariant
 * I1).
 */

/** The commands the assistant must know: one sample of every verb of the app. */
const VERB_SAMPLES: { command: string; verb: string }[] = [
  { command: 'name Demo', verb: 'name' },
  { command: 'tol print 0.2', verb: 'tol' },
  { command: 'sketch Earring', verb: 'sketch' },
  { command: 'rename sk_1 Earring', verb: 'rename' },
  { command: 'line 0 0 10 0', verb: 'line' },
  { command: 'circle 0 0 5', verb: 'circle' },
  { command: 'arc 0 0 5 0 90', verb: 'arc' },
  { command: 'cubic 0 0 1 1 2 2 3 3', verb: 'cubic' },
  { command: 'shape rect 0 0 10 5', verb: 'shape' },
  { command: 'curve split crv_1', verb: 'curve split' },
  { command: 'curve split crv_1 0.25', verb: 'curve split' },
  { command: 'curve splitat crv_1 crv_2', verb: 'curve splitat' },
  { command: 'curve offset crv_1 1', verb: 'curve offset' },
  { command: 'curve fillet crv_1 crv_2 2', verb: 'curve fillet' },
  { command: 'curve wire crv_1 0.8', verb: 'curve wire' },
  { command: 'curve delete crv_1', verb: 'curve delete' },
  { command: 'stone add 8 6 4', verb: 'stone add' },
  { command: 'bead add 6 1.1', verb: 'bead add' },
  { command: 'resin add 20 20 3', verb: 'resin add' },
  { command: 'finding add earring-hook', verb: 'finding add' },
  { command: 'component remove cmp_1', verb: 'component remove' },
  { command: 'param width=10', verb: 'param' },
  { command: 'param set width=12', verb: 'param set' },
  { command: 'param remove width', verb: 'param remove' },
  { command: 'relation wrap cmp_1 crv_1 wire=0.8', verb: 'relation wrap' },
  { command: 'relation remove rel_1', verb: 'relation remove' },
  { command: 'group add "Earring hook"', verb: 'group add' },
  { command: 'group delete grp_1', verb: 'group delete' },
  { command: 'library add stone MyStone', verb: 'library add' },
  { command: 'library remove lib_1', verb: 'library remove' },
  { command: 'recipe rcp_bezel_stone', verb: 'recipe' },
  { command: 'underlay remove', verb: 'underlay' },
  { command: 'stroke 0 0 1 1 2 2', verb: 'stroke' },
  { command: 'trace cmp_1 curve crv_1', verb: 'trace' },
  { command: 'material supplier=S product=P lot=L alloy=A temper=dead-soft surface=bare nominal=0.8', verb: 'material' },
  { command: 'calibration mat_1 0.8 0.81 bare', verb: 'calibration' },
  { command: 'fixture Mandrel mandrel', verb: 'fixture' },
  { command: 'measure batch=mat_1 fixture=fix_1 type=mandrel-wrap-unload date=2026-01-01 operator=Me specimen=spc_1 method=manual', verb: 'measure' },
  { command: 'measure reject msr_1 bad', verb: 'measure reject' },
  { command: 'specimen batch=mat_1 desc=Test', verb: 'specimen' },
  { command: 'test result spc_1 value=12', verb: 'test result' },
  { command: 'release feat_1 Preview', verb: 'release' },
  { command: 'jig v2', verb: 'jig v2' },
  { command: 'jig Flat', verb: 'jig' },
  { command: 'ring finger=17', verb: 'ring' },
  { command: 'pendant width=30', verb: 'pendant' },
  { command: 'cuff wrist=60', verb: 'cuff' },
  { command: 'mirror 0 0 10 10', verb: 'mirror' },
  { command: 'strand "Main strand"', verb: 'strand' }
];

const RAW_GRAMMAR_PATTERNS = [
  /\bsketch\s+(?:["'][^"']+["']|<[^>]+>)/i,
  /\bcircle\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?/i,
  /\brun\s*:/i,
  /\b(?:command|cmd)\s*(?:palette|dock|line)\b/i,
  /\b(?:line|arc|cubic)\s+-?\d/i,
  /\bshape\s+(?:rect|ellipse|polygon|star)\b/i,
  /\b(?:stone|bead|resin|finding)\s+add\b/i,
  /\b(?:curve|group|relation|library|recipe|material|calibration|measure|specimen|release|jig|weave)\s+(?:<|\[|[a-z_]+\s*=)/i
];

describe('E29 — the knowledge of the app', () => {
  it('carries the documents the maker needs', () => {
    const documents = knowledgeDocuments();
    expect(documents.length).toBeGreaterThanOrEqual(9);
    const ids = documents.map((document) => document.id);
    expect(ids).toContain('01-workflow');
    expect(ids).toContain('02-commands');
    expect(ids).toContain('03-domain-rules');
    expect(ids).toContain('07-tips-and-tricks');
    expect(ids).toContain('10-boundaries');
  });

  it('finds the bend radius of the wire', () => {
    const hits = searchKnowledge('minimum bend radius half-hard temper');
    expect(hits.length).toBeGreaterThan(0);
    const text = hits.map((hit) => hit.chunk.text).join('\n');
    expect(text).toMatch(/bend radius/i);
    expect(text).toMatch(/half-hard/);
  });

  it('finds the bore rule of the beads', () => {
    const hits = searchKnowledge('which wire passes through the bead hole');
    const text = hits.map((hit) => hit.chunk.text).join('\n');
    expect(text).toMatch(/bore/i);
  });

  it('finds the tips of the bench', () => {
    const hits = searchKnowledge('the corner cracked what do I do');
    const text = hits.map((hit) => hit.chunk.text).join('\n');
    expect(text.length).toBeGreaterThan(50);
  });

  it('never returns nothing', () => {
    const hits = searchKnowledge('xyzzy plugh');
    expect(hits.length).toBeGreaterThan(0);
  });

  it('chunks every document', () => {
    expect(knowledgeChunks().length).toBeGreaterThanOrEqual(9);
  });

  it('parses representative commands for every verb', () => {
    for (const sample of VERB_SAMPLES) {
      expect(parseCommandLine(sample.command).ok, `${sample.command} must parse`).toBe(true);
    }
  });

  it('describes the current curve split contract in the knowledge', () => {
    const knowledge = knowledgeDocuments()
      .map((document) => document.text)
      .join('\n')
      .replace(/\s+/g, ' ')
      .toLowerCase();
    expect(knowledge).toContain('split position in the inspector');
  });
});

describe('E29 — the system prompt', () => {
  it('says who the assistant is, the rules and the state of the app', () => {
    const prompt = buildSystemPrompt('KNOWLEDGE-TEXT', 'CONTEXT-TEXT');
    expect(prompt).toContain('bench assistant of koko wire works');
    expect(prompt).toContain('Millimetres and degrees');
    expect(prompt).toContain('KNOWLEDGE-TEXT');
    expect(prompt).toContain('CONTEXT-TEXT');
  });

  it('names the rules that never bend', () => {
    const prompt = buildSystemPrompt('', '');
    expect(prompt).toMatch(/Command-only mutations/);
    expect(prompt).toMatch(/Advisory mode/);
    expect(prompt).toMatch(/Preview until proven/);
  });

  it('starts the conversation with the system message', () => {
    const messages = initialMessages('K', 'C');
    expect(messages).toHaveLength(1);
    expect(messages[0].role).toBe('system');
  });
});

describe('E29 — the tools of the assistant', () => {
  it('has exactly four tools and nothing else', () => {
    expect(ASSISTANT_TOOLS.map((tool) => tool.function.name)).toEqual([
      'run_command',
      'inspect_document',
      'look_up_knowledge',
      'list_commands'
    ]);
  });

  it('refuses a tool that is not on the list', async () => {
    const result = await runAssistantTool('read_file', { path: 'C:/secret.txt' }, {
      runCommand: () => ({ ok: true, message: 'never' }),
      context: () => ''
    });
    expect(result.ok).toBe(false);
    expect(result.content).toMatch(/Unknown tool/);
  });

  it('reads the document', async () => {
    const result = await runAssistantTool('inspect_document', {}, {
      runCommand: () => ({ ok: true, message: '' }),
      context: () => 'THE-LIVE-DOCUMENT'
    });
    expect(result.ok).toBe(true);
    expect(result.content).toBe('THE-LIVE-DOCUMENT');
  });

  it('lists the commands of the app', async () => {
    const result = await runAssistantTool('list_commands', {}, {
      runCommand: () => ({ ok: true, message: '' }),
      context: () => ''
    });
    expect(result.ok).toBe(true);
    expect(result.content).toContain('Create a sketch');
    expect(result.content).not.toMatch(/sketch <name>|curve split <curveId>/);
  });

  it('exposes no raw command grammar through tool output or the prompt', async () => {
    const listed = await runAssistantTool('list_commands', {}, {
      runCommand: () => ({ ok: true, message: '' }),
      context: () => ''
    });
    const prompt = buildSystemPrompt('', '');
    for (const text of [listed.content, prompt]) {
      for (const pattern of RAW_GRAMMAR_PATTERNS) {
        expect(text).not.toMatch(pattern);
      }
    }
  });

  it('looks the knowledge up', async () => {
    const result = await runAssistantTool('look_up_knowledge', { topic: 'jump ring closure' }, {
      runCommand: () => ({ ok: true, message: '' }),
      context: () => ''
    });
    expect(result.ok).toBe(true);
    expect(result.content.length).toBeGreaterThan(40);
  });

  it('runs a command through the app', async () => {
    const ran: string[] = [];
    const result = await runAssistantTool('run_command', { command: 'sketch Earring' }, {
      runCommand: (command) => {
        ran.push(command);
        return { ok: true, message: 'OK' };
      },
      context: () => ''
    });
    expect(result.ok).toBe(true);
    expect(ran).toEqual(['sketch Earring']);
  });

  it('does not run a command the maker dismissed', async () => {
    const ran: string[] = [];
    const result = await runAssistantTool(
      'run_command',
      { command: 'sketch Earring' },
      {
        runCommand: (command) => {
          ran.push(command);
          return { ok: true, message: 'OK' };
        },
        context: () => '',
        requestApproval: async () => false
      }
    );
    expect(result.ok).toBe(false);
    expect(ran).toEqual([]);
    expect(result.content).toMatch(/dismissed/i);
  });
});

describe('E29 — the agent loop', () => {
  /** A transport that answers with the given replies, one per call. */
  function fakeTransport(replies: { content?: string; reasoning?: string; toolCalls?: { id: string; name: string; arguments: string }[] }[]): AiTransport & { calls: AiMessage[][] } {
    const calls: AiMessage[][] = [];
    let index = 0;
    return {
      calls,
      async chat(request) {
        calls.push(request.messages);
        const reply = replies[Math.min(index, replies.length - 1)];
        index += 1;
        return {
          ok: true,
          reply: { content: reply.content ?? '', reasoning: reply.reasoning, toolCalls: reply.toolCalls ?? [] }
        };
      }
    };
  }

  it('runs a tool and answers with the result', async () => {
    const transport = fakeTransport([
      { toolCalls: [{ id: 'call_1', name: 'run_command', arguments: JSON.stringify({ command: 'sketch Earring' }) }] },
      { content: 'The sketch is there.' }
    ]);
    const ran: string[] = [];
    const result = await runAssistantTurn({
      transport,
      environment: {
        runCommand: (command) => {
          ran.push(command);
          return { ok: true, message: 'OK' };
        },
        context: () => 'STATE'
      },
      settings: { ...DEFAULT_AI_SETTINGS, apiKey: 'k' },
      history: initialMessages('K', 'C'),
      userMessage: 'draw an earring'
    });
    expect(result.ok).toBe(true);
    expect(result.content).toBe('The sketch is there.');
    expect(ran).toEqual(['sketch Earring']);
    expect(result.commands).toHaveLength(1);
    expect(result.commands[0].ok).toBe(true);
  });

  it('keeps the thinking of the model in the history', async () => {
    const transport = fakeTransport([
      { reasoning: 'I should look at the document first.', toolCalls: [{ id: 'call_1', name: 'inspect_document', arguments: '{}' }] },
      { content: 'Here is the piece.' }
    ]);
    const result = await runAssistantTurn({
      transport,
      environment: { runCommand: () => ({ ok: true, message: '' }), context: () => 'STATE' },
      settings: { ...DEFAULT_AI_SETTINGS, apiKey: 'k' },
      history: initialMessages('K', 'C'),
      userMessage: 'what is this?'
    });
    const assistantMessages = result.history.filter((message) => message.role === 'assistant');
    expect(assistantMessages).toHaveLength(2);
    expect(assistantMessages[0].reasoning).toBe('I should look at the document first.');
    const toolMessage = result.history.find((message) => message.role === 'tool');
    expect(toolMessage?.toolCallId).toBe('call_1');
  });

  it('stops at the step budget', async () => {
    const transport = fakeTransport([
      { toolCalls: [{ id: 'call_1', name: 'inspect_document', arguments: '{}' }] }
    ]);
    const result = await runAssistantTurn({
      transport,
      environment: { runCommand: () => ({ ok: true, message: '' }), context: () => 'STATE' },
      settings: { ...DEFAULT_AI_SETTINGS, apiKey: 'k' },
      history: initialMessages('K', 'C'),
      userMessage: 'loop forever',
      maxSteps: 3
    });
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/3 steps/);
    expect(DEFAULT_MAX_STEPS).toBeGreaterThan(0);
  });

  it('reports a failed call instead of pretending', async () => {
    const transport: AiTransport = {
      async chat() {
        return { ok: false, message: 'HTTP 401 — the key is wrong' };
      }
    };
    const result = await runAssistantTurn({
      transport,
      environment: { runCommand: () => ({ ok: true, message: '' }), context: () => 'STATE' },
      settings: { ...DEFAULT_AI_SETTINGS, apiKey: 'k' },
      history: initialMessages('K', 'C'),
      userMessage: 'hello'
    });
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/401/);
  });
});

describe('E29 — the answer of the endpoint', () => {
  it('reads the content, the thinking and the tool calls', () => {
    const parsed = parseChatCompletion({
      choices: [
        {
          message: {
            role: 'assistant',
            content: 'Hello.',
            reasoning_content: 'thinking',
            tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'run_command', arguments: '{"command":"x"}' } }]
          }
        }
      ]
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.reply?.content).toBe('Hello.');
    expect(parsed.reply?.reasoning).toBe('thinking');
    expect(parsed.reply?.toolCalls).toHaveLength(1);
    expect(parsed.reply?.toolCalls[0].name).toBe('run_command');
  });

  it('reports the error of the endpoint', () => {
    const parsed = parseChatCompletion({ error: { message: 'invalid api key' } });
    expect(parsed.ok).toBe(false);
    expect(parsed.message).toMatch(/invalid api key/);
  });
});

describe('E29 — the settings', () => {
  it('repairs a broken file', () => {
    const settings = normalizeAiSettings({ baseUrl: '  ', model: '', reasoningEffort: 'wild' });
    expect(settings.baseUrl).toBe(DEFAULT_AI_SETTINGS.baseUrl);
    expect(settings.model).toBe('minimaxai/minimax-m3.1-flash');
    expect(settings.reasoningEffort).toBe(DEFAULT_AI_SETTINGS.reasoningEffort);
    expect(settings.confirmActions).toBe(true);
  });
});

describe('E29 — the assistant works through the command log', () => {
  function installCurveDocument(): { sketchId: string; curveId: string } {
    const state = createDocument('E29 split');
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: [],
      activeSketchId: undefined,
      status: 'Ready'
    });
    const projectId = state.project.id;
    useAppStore.getState().dispatchCommand({
      type: 'sketch.add',
      projectId,
      name: 'Wire study',
      at: '2026-12-15T00:00:00.000Z'
    } as never);
    const sketchId = useAppStore.getState().activeSketchId!;
    useAppStore.getState().dispatchCommand({
      type: 'curve.add',
      projectId,
      sketchId,
      kind: 'line',
      closed: false,
      segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
      at: '2026-12-15T00:00:01.000Z'
    } as never);
    const sketch = useAppStore.getState().doc.project.objects[sketchId] as { curveIds: string[] };
    return { sketchId, curveId: sketch.curveIds[0] };
  }

  it('splits at the default position through the assistant', () => {
    const { sketchId, curveId } = installCurveDocument();
    const before = useAppStore.getState().doc.commands.length;

    const result = assistantEnvironment().runCommand(`curve split ${curveId}`);

    expect(result.ok).toBe(true);
    expect(useAppStore.getState().doc.commands).toHaveLength(before + 1);
    expect(useAppStore.getState().doc.commands[before].command).toMatchObject({ type: 'curve.split', t: 0.5 });
    const sketch = useAppStore.getState().doc.project.objects[sketchId] as {
      curveIds: string[];
      curves: Record<string, { segment: { type: 'line'; end: { x: number } } }>;
    };
    expect(sketch.curveIds).toHaveLength(2);
    expect(sketch.curves[curveId].segment.end.x).toBeCloseTo(5, 6);
  });

  it('splits at an explicit position through the assistant', () => {
    const { sketchId, curveId } = installCurveDocument();
    const before = useAppStore.getState().doc.commands.length;

    const result = assistantEnvironment().runCommand(`curve split ${curveId} 0.25`);

    expect(result.ok).toBe(true);
    expect(useAppStore.getState().doc.commands).toHaveLength(before + 1);
    expect(useAppStore.getState().doc.commands[before].command).toMatchObject({ type: 'curve.split', t: 0.25 });
    const sketch = useAppStore.getState().doc.project.objects[sketchId] as {
      curveIds: string[];
      curves: Record<string, { segment: { type: 'line'; end: { x: number } } }>;
    };
    expect(sketch.curveIds).toHaveLength(2);
    expect(sketch.curves[curveId].segment.end.x).toBeCloseTo(2.5, 6);
  });

  it('rejects invalid split positions without changing the document', () => {
    const { curveId } = installCurveDocument();
    const environment = assistantEnvironment();

    for (const position of ['0', '1', '-0.1', '1.1', 'abc']) {
      const beforeDocument = useAppStore.getState().doc.project;
      const beforeCommands = useAppStore.getState().doc.commands.length;
      const result = environment.runCommand(`curve split ${curveId} ${position}`);

      expect(result.ok, `${position} must be rejected`).toBe(false);
      expect(useAppStore.getState().doc.commands).toHaveLength(beforeCommands);
      expect(useAppStore.getState().doc.project).toEqual(beforeDocument);
    }
  });

  it('every action of the assistant lands in the command log', () => {
    const state = createDocument('E29');
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: [],
      activeSketchId: undefined
    });
    const before = useAppStore.getState().doc.commands.length;
    const environment = assistantEnvironment();
    const result = environment.runCommand('sketch Earring');
    expect(result.ok).toBe(true);
    const after = useAppStore.getState().doc.commands;
    expect(after.length).toBe(before + 1);
    expect(after[after.length - 1].command.type).toBe('sketch.add');
  });

  it('a command the app does not know changes nothing', () => {
    const state = createDocument('E29');
    useAppStore.setState({ base: state.project, doc: state, future: [], selectedCurveIds: [] });
    const before = useAppStore.getState().doc.commands.length;
    const environment = assistantEnvironment();
    const result = environment.runCommand('rm -rf everything');
    expect(result.ok).toBe(false);
    expect(useAppStore.getState().doc.commands.length).toBe(before);
  });

  it('shows the live state of the document to the assistant', () => {
    const state = createDocument('E29');
    useAppStore.setState({ base: state.project, doc: state, future: [], selectedCurveIds: [] });
    const environment = assistantEnvironment();
    const context = environment.context();
    expect(context).toContain('E29');
    expect(context).toContain('Design health');
    expect(context).toContain('Units: mm / degree');
  });

  it('the document context names the parts and the sections', () => {
    const context = documentContext({
      project: createDocument('Earring proof').project,
      findings: [],
      selectedIds: [],
      activeSketchId: undefined
    });
    expect(context).toContain('Project: "Earring proof"');
    expect(context).toContain('Sketches: 0');
  });

  it('the store of the assistant starts empty and clean', () => {
    expect(useAssistantStore.getState().messages).toHaveLength(0);
    expect(useAssistantStore.getState().approval).toBeNull();
    expect(useAssistantStore.getState().busy).toBe(false);
  });
});
