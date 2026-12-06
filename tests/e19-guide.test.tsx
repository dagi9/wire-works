import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { HelpPanel } from '../src/app/HelpPanel';
import { allGuideCommands, HELP_SECTIONS, SHORTCUT_ROWS } from '../src/app/helpContent';
import { parseCommandLine } from '../src/app/commandLine';
import { createDocument } from '../src/document/store';
import { useAppStore } from '../src/app/store';
import { SketchView } from '../src/app/SketchView';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';

const SIZE = { width: 800, height: 600 };

beforeEach(() => cleanup());

describe('embedded guide content', () => {
  it('has unique entries, complete tabs, and shortcuts', () => {
    const ids = HELP_SECTIONS.flatMap((section) => section.entries.map((entry) => entry.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(HELP_SECTIONS.map((section) => section.id)).toEqual([
      'quick-start',
      'recipes',
      'tools',
      'import-export',
      'manufacturing',
      'troubleshooting',
      'shortcuts'
    ]);
    expect(SHORTCUT_ROWS.length).toBeGreaterThanOrEqual(15);
    expect(HELP_SECTIONS.find((section) => section.id === 'manufacturing')?.entries.some((entry) => entry.body.includes('ManufacturingValidated'))).toBe(true);
  });

  it('every loadable example parses against the real command-line grammar', () => {
    const commands = allGuideCommands();
    expect(commands.length).toBeGreaterThanOrEqual(8);
    for (const command of commands) {
      expect(parseCommandLine(command).ok, command).toBe(true);
    }
  });
});

describe('HelpPanel', () => {
  it('walks through the quick start without changing the document', () => {
    const onLoadExample = vi.fn();
    render(<HelpPanel initialTab="quick-start" onClose={() => undefined} onLoadExample={onLoadExample} />);

    expect(screen.getByRole('dialog', { name: 'koko wire works guide' })).toBeTruthy();
    expect(screen.getByText('1. Give the piece a named sketch')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }));
    expect(screen.getByText('2. Draw the profile')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Load example' })[0]);
    expect(onLoadExample).toHaveBeenCalledWith('circle 0 0 9');
    // onLoadExample is supplied by the parent; this panel must not dispatch or mutate commands.
  });

  it('searches across sections and command text', () => {
    render(<HelpPanel initialTab="recipes" onClose={() => undefined} onLoadExample={() => undefined} />);
    const search = screen.getByRole('textbox', { name: /search guide/i });
    fireEvent.change(search, { target: { value: 'shape star 0 0 11' } });
    expect(screen.getByText('Starburst pendant')).toBeTruthy();
    expect(screen.getAllByText('Recipes').length).toBeGreaterThanOrEqual(1);
  });

  it('opens shortcuts tab and closes via Close', () => {
    const onClose = vi.fn();
    render(<HelpPanel initialTab="shortcuts" onClose={onClose} onLoadExample={() => undefined} />);
    expect(screen.getByText('Keyboard shortcuts')).toBeTruthy();
    expect(screen.getByText('Ctrl+V')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close guide' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('empty canvas guide entry point', () => {
  it('offers the 5-minute guide without mutating the document', () => {
    const doc = createDocument('Guide test');
    const before = doc.commands.length;
    act(() => {
      useAppStore.setState({
        base: doc.project,
        doc,
        future: [],
        selectedCurveIds: [],
        tool: 'select',
        view: { ...DEFAULT_VIEW },
        canvasSize: { ...SIZE },
        activeSketchId: undefined,
        status: 'Ready'
      });
    });
    const onOpenGuide = vi.fn();
    render(<SketchView curves={[]} canvasSize={SIZE} onOpenGuide={onOpenGuide} />);
    fireEvent.click(screen.getByRole('button', { name: /5-minute guide/i }));
    expect(onOpenGuide).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().doc.commands).toHaveLength(before);
  });
});
