import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { App } from '../src/app/App';
import { useAppStore } from '../src/app/store';
import { useAssistantStore } from '../src/app/assistantStore';
import { createDocument, type DocumentState } from '../src/document/store';

/**
 * koko workspace chrome.
 *
 * The rebrand reorganises the interface; it does not remove a single action.
 * These tests prove that the new menus, tabs and canvas controls reach the
 * same seams as before, and that chrome state never mutates the document.
 */

vi.mock('../src/app/startup', () => ({
  isLibraryHydrated: () => true,
  startApplicationWarmup: vi.fn(() => Promise.resolve())
}));

vi.mock('../src/geometry/occKernel', () => ({
  createOccKernelIfAvailable: vi.fn(async () => null)
}));

function install(state: DocumentState): void {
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
    useAssistantStore.setState({ messages: [], history: [], approval: null, busy: false, wide: false, error: null });
  });
}

beforeEach(() => {
  cleanup();
  install(createDocument('koko workspace'));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('koko workspace shell', () => {
  it('carries the koko identity and the document block', () => {
    render(<App />);
    expect(document.querySelector('.brand-name')?.textContent).toBe('koko wire works');
    expect(document.querySelector('.brand-mark')).toBeTruthy();
    expect(document.querySelector('.document-name')?.textContent).toBe('koko workspace');
    expect(document.querySelector('.preview-badge')?.textContent).toBe('Preview');
    expect(document.title || '').toBeDefined();
  });

  it('keeps every file, create and export action reachable from its menu', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /File menu/i }));
    expect(screen.getByRole('button', { name: 'New project' })).toBeTruthy();
    expect(screen.getByText('Import project…')).toBeTruthy();
    expect(screen.getByText('Import SVG…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Export project JSON' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Export menu/i }));
    for (const label of [
      'Export SVG 1:1',
      'Export jig sheet',
      'Export cut list',
      'Export checklist',
      'Export peg CSV',
      'Export weave cut list',
      'Export STL',
      'Export DXF',
      'Export STEP AP242'
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
  });

  it('keeps the quick generators in the Create menu and runs them through the command line', () => {
    render(<App />);
    const before = useAppStore.getState().doc.commands.length;
    fireEvent.click(screen.getByRole('button', { name: /Create menu/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Ring' }));
    const commands = useAppStore.getState().doc.commands;
    expect(commands.length).toBe(before + 1);
    expect(commands[commands.length - 1].command.type).toBe('product.generate');
  });

  it('switches workspace tabs without touching the document', () => {
    render(<App />);
    const before = useAppStore.getState().doc.commands.length;
    fireEvent.click(screen.getByRole('tab', { name: 'Library' }));
    expect(document.querySelector('[data-panel-id="library"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Bench' }));
    expect(screen.getByText('No background jobs.')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Design' }));
    expect(useAppStore.getState().doc.commands.length).toBe(before);
  });

  it('opens the assistant tab and keeps the wide overlay working', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Assistant' }));
    expect(screen.getByLabelText('Message the assistant')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Open the assistant wide'));
    expect(screen.getByRole('dialog', { name: 'Bench assistant' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Close the wide assistant'));
  });

  it('focuses the command dock with Ctrl+K and runs a command', () => {
    render(<App />);
    const input = screen.getByLabelText('Command line') as HTMLInputElement;
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'sketch Earring' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    const commands = useAppStore.getState().doc.commands;
    expect(commands[commands.length - 1].command.type).toBe('sketch.add');
    expect(input.value).toBe('');
  });

  it('keeps the canvas tools, view controls, options and reference reachable', () => {
    render(<App />);
    expect(screen.getByLabelText('Select tool')).toBeTruthy();
    expect(screen.getByLabelText('Pen tool')).toBeTruthy();
    expect(screen.getByLabelText('Freehand tool')).toBeTruthy();
    expect(screen.getByLabelText('Knife tool')).toBeTruthy();
    expect(screen.getByLabelText('Pan tool')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Options menu/i }));
    expect(screen.getByRole('button', { name: 'Snap' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Vertical guide' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Reference menu/i }));
    expect(screen.getByTestId('underlay-file')).toBeTruthy();
  });

  it('hides and shows both side panels without losing the canvas', () => {
    render(<App />);
    const workspace = document.querySelector('.workspace') as HTMLElement;
    fireEvent.click(screen.getByLabelText('Hide design panel'));
    expect(workspace.className).toContain('left-closed');
    expect(screen.getByRole('tab', { name: 'Inspector' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Hide inspector panel'));
    expect(workspace.className).toContain('right-closed');
    fireEvent.click(screen.getByLabelText('Show inspector panel'));
    fireEvent.click(screen.getByLabelText('Show design panel'));
    expect(workspace.className).not.toContain('left-closed');
    expect(workspace.className).not.toContain('right-closed');
  });
});
