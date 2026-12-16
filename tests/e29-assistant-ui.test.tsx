import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { AssistantPanel } from '../src/app/AssistantPanel';
import { sanitizeAssistantText } from '../src/app/assistantText';
import { assistantPanel, renderAssistantPanel } from '../src/app/panels/assistantPanel';
import { panelsFor, registerPanel } from '../src/app/panels/registry';
import { useAssistantStore } from '../src/app/assistantStore';
import { useAppStore } from '../src/app/store';
import { createDocument } from '../src/document/store';
import type { AiTransport } from '../src/ai/types';

/**
 * E29 — the assistant in the panel.
 *
 * The panel is the face of the assistant: it shows the conversation, it asks
 * before it acts, and every action it takes lands in the command log of the
 * app (invariant I1) — never in the document behind the app's back.
 */

beforeEach(() => {
  cleanup();
  const state = createDocument('E29 UI');
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: [],
      activeSketchId: undefined,
      status: 'Ready'
    });
  });
  act(() => {
    useAssistantStore.setState({
      messages: [],
      history: [],
      approval: null,
      busy: false,
      wide: false,
      error: null,
      transport: undefined,
      settings: { ...useAssistantStore.getState().settings, confirmActions: true }
    });
  });
});

/** A transport that asks for one command and then answers. */
function transportWithCommand(command: string): AiTransport {
  let called = 0;
  return {
    async chat() {
      called += 1;
      if (called === 1) {
        return {
          ok: true,
          reply: {
            content: '',
            toolCalls: [{ id: 'call_1', name: 'run_command', arguments: JSON.stringify({ command, why: 'draw it' }) }]
          }
        };
      }
      return { ok: true, reply: { content: 'It is done.', toolCalls: [] } };
    }
  };
}

describe('E29 — the assistant panel', () => {
  it('registers itself in the inspector of the panel registry', () => {
    registerPanel(assistantPanel);
    const inspector = panelsFor('inspector').filter((panel) => panel.id === 'assistant');
    expect(inspector).toHaveLength(1);
    expect(inspector[0].region).toBe('inspector');
  });

  it('renders through the registry', () => {
    expect(renderAssistantPanel({} as never)).toBeTruthy();
  });

  it('rewrites raw command grammar in assistant prose', () => {
    const sanitized = sanitizeAssistantText(
      'Run: sketch Earring.\nUse `circle 0 0 12`.\ncurve split crv_1 0.25.\nlist_commands'
    );
    expect(sanitized).not.toMatch(/sketch Earring|circle 0 0 12|curve split crv_1|list_commands/i);
    expect(sanitized).toContain('Create a sketch');
    expect(sanitized).toContain('Split a wire path');
    expect(sanitized).toContain('the available app actions');
  });

  it('does not render raw command grammar from an assistant answer', () => {
    act(() => {
      useAssistantStore.setState({
        messages: [
          {
            id: 'msg_unsafe',
            role: 'assistant',
            text: 'Run: sketch Earring. Use `circle 0 0 12` to make it.',
            commands: []
          }
        ]
      });
    });
    render(<AssistantPanel />);
    expect(screen.queryByText(/sketch Earring|circle 0 0 12/i)).toBeNull();
    expect(screen.getByText(/Create a sketch/i)).toBeTruthy();
  });

  it('renders quoted canonical commands as readable actions', () => {
    act(() => {
      useAssistantStore.setState({
        messages: [
          {
            id: 'msg_quoted',
            role: 'assistant',
            text: 'strand "Main strand"\nsketch "Earring"',
            commands: []
          }
        ]
      });
    });
    const { container } = render(<AssistantPanel />);
    const message = container.querySelector('.assistant-message-text')?.textContent ?? '';
    expect(message).toBe('Create a strand — Main strand\nCreate a sketch — Earring');
    expect(message).not.toMatch(/strand "Main strand"|sketch "Earring"/);
  });

  it('preserves benign domain wording verbatim', () => {
    const text = [
      'The material batch is ready for the ring.',
      'Add a calibration set and a fixture before the specimen.',
      'The jig is ready.',
      'The recipe is ready.'
    ].join('\n');
    act(() => {
      useAssistantStore.setState({
        messages: [
          {
            id: 'msg_benign',
            role: 'assistant',
            text,
            commands: []
          }
        ]
      });
    });
    const { container } = render(<AssistantPanel />);
    expect(container.querySelector('.assistant-message-text')?.textContent).toBe(text);
  });

  it('does not rewrite a command-like noun inside a sentence', () => {
    const text = 'The material batch is ready for the ring.';
    act(() => {
      useAssistantStore.setState({
        messages: [
          {
            id: 'msg_mid_sentence',
            role: 'assistant',
            text,
            commands: []
          }
        ]
      });
    });
    const { container } = render(<AssistantPanel />);
    expect(container.querySelector('.assistant-message-text')?.textContent).toBe(text);
  });

  it('shows the composer and the settings', () => {
    render(<AssistantPanel />);
    expect(screen.getByLabelText('Message the assistant')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Assistant settings'));
    expect(screen.getByLabelText('NVIDIA API key')).toBeTruthy();
    expect(screen.getByLabelText('Model')).toBeTruthy();
    expect(screen.getByLabelText('Ask before every action')).toBeTruthy();
  });

  it('never changes the document by itself', () => {
    const before = useAppStore.getState().doc.commands.length;
    render(<AssistantPanel />);
    expect(useAppStore.getState().doc.commands.length).toBe(before);
  });

  it('asks before it runs a command and runs it after the maker says yes', async () => {
    useAssistantStore.getState().setTransport(transportWithCommand('sketch Earring'));
    render(<AssistantPanel />);

    const before = useAppStore.getState().doc.commands.length;
    fireEvent.change(screen.getByLabelText('Message the assistant'), { target: { value: 'draw an earring' } });
    fireEvent.click(screen.getByLabelText('Send to the assistant'));

    await waitFor(() => expect(screen.getByLabelText('Action waiting for approval')).toBeTruthy());
    // Nothing ran yet: the maker is in charge.
    expect(useAppStore.getState().doc.commands.length).toBe(before);
    expect(screen.queryByText(/sketch Earring/)).toBeNull();
    expect(screen.getByText('Create a sketch')).toBeTruthy();
    expect(screen.getByText('Earring')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByLabelText('Approve action'));
    });

    await waitFor(() => expect(useAppStore.getState().doc.commands.length).toBe(before + 1));
    const commands = useAppStore.getState().doc.commands;
    expect(commands[commands.length - 1].command.type).toBe('sketch.add');
    await waitFor(() => expect(screen.getByText('It is done.')).toBeTruthy());
    expect(screen.queryByText(/sketch Earring/)).toBeNull();
    expect(screen.getByText('Create a sketch')).toBeTruthy();
  });

  it('does not run the command when the maker dismisses it', async () => {
    useAssistantStore.getState().setTransport(transportWithCommand('sketch Earring'));
    render(<AssistantPanel />);

    const before = useAppStore.getState().doc.commands.length;
    fireEvent.change(screen.getByLabelText('Message the assistant'), { target: { value: 'draw an earring' } });
    fireEvent.click(screen.getByLabelText('Send to the assistant'));

    await waitFor(() => expect(screen.getByLabelText('Action waiting for approval')).toBeTruthy());
    await act(async () => {
      fireEvent.click(screen.getByLabelText('Dismiss action'));
    });

    await waitFor(() => expect(useAssistantStore.getState().approval).toBeNull());
    expect(useAppStore.getState().doc.commands.length).toBe(before);
  });

  it('opens the wide overlay over the canvas', () => {
    render(<AssistantPanel />);
    fireEvent.click(screen.getByLabelText('Open the assistant wide'));
    expect(screen.getByRole('dialog', { name: 'Bench assistant' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Close the wide assistant'));
    expect(screen.queryByRole('dialog', { name: 'Bench assistant' })).toBeNull();
  });

  it('traps focus in the wide overlay and restores it to the opener', async () => {
    render(<AssistantPanel />);
    const opener = screen.getByLabelText('Open the assistant wide');
    opener.focus();
    fireEvent.click(opener);

    const dialog = screen.getByRole('dialog', { name: 'Bench assistant' });
    const close = screen.getByLabelText('Close the wide assistant');
    expect(document.activeElement).toBe(close);

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    fireEvent.keyDown(outside, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    outside.remove();

    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Bench assistant' })).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it('reports a failed call instead of pretending', async () => {
    useAssistantStore.getState().setTransport({
      async chat() {
        return { ok: false, message: 'HTTP 401 — the key is wrong' };
      }
    });
    render(<AssistantPanel />);
    fireEvent.change(screen.getByLabelText('Message the assistant'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByLabelText('Send to the assistant'));
    await waitFor(() => expect(screen.getByText(/401/)).toBeTruthy());
  });

  it('tests the key and says what NVIDIA answered', async () => {
    useAssistantStore.getState().setTransport({
      async chat() {
        return { ok: false, message: 'The endpoint refused the key (403): Authorization failed.' };
      },
      async models() {
        return { ok: true, models: ['minimaxai/minimax-m3.1-flash', 'nvidia/nemotron-3.5-lightning-30b-a3b'] };
      }
    });
    render(<AssistantPanel />);
    fireEvent.click(screen.getByLabelText('Assistant settings'));
    fireEvent.click(screen.getByLabelText('Test the key'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/refused the key \(403\)/));
  });

  it('tells a refused model apart from a refused key', async () => {
    useAssistantStore.getState().setTransport({
      async chat(request) {
        const model = request.model;
        if (model === 'minimaxai/minimax-m3.1-flash') {
          return { ok: false, message: 'The endpoint refused the key (403): Authorization failed.' };
        }
        return { ok: true, reply: { content: 'pong', toolCalls: [] } };
      },
      async models() {
        return { ok: true, models: ['minimaxai/minimax-m3.1-flash', 'nvidia/nemotron-3.5-lightning-30b-a3b'] };
      }
    });
    render(<AssistantPanel />);
    fireEvent.click(screen.getByLabelText('Assistant settings'));
    fireEvent.click(screen.getByLabelText('Test the key'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/The key works/));
    // The catalogue of the provider joins the model list.
    expect((screen.getByLabelText('Model') as HTMLSelectElement).options.length).toBeGreaterThan(1);
  });
});
