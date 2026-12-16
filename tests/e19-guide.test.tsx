import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { HelpPanel } from '../src/app/HelpPanel';
import { allGuideActions, HELP_SECTIONS, SHORTCUT_ROWS } from '../src/app/helpContent';
import { createDocument } from '../src/document/store';
import { useAppStore } from '../src/app/store';
import { SketchView } from '../src/app/SketchView';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';

const SIZE = { width: 800, height: 600 };

afterEach(() => cleanup());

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

  it('exposes structured GUI actions instead of command syntax', () => {
    const actions = allGuideActions();
    expect(actions.length).toBeGreaterThanOrEqual(8);
    const serialized = JSON.stringify({ actions, sections: HELP_SECTIONS }).toLowerCase();
    for (const forbidden of ['circle 0 0 9', 'ring finger=17', 'sketch earring', 'ctrl k', 'command line', 'press run']) {
      expect(serialized.includes(forbidden), forbidden).toBe(false);
    }
    for (const action of actions.filter((item) => item.target === 'dialog')) {
      expect(action.request.kind.length).toBeGreaterThan(0);
    }
  });
});

describe('HelpPanel', () => {
  it('walks through the quick start without changing the document', () => {
    const onGuideAction = vi.fn();
    render(<HelpPanel initialTab="quick-start" onClose={() => undefined} onGuideAction={onGuideAction} />);

    const guide = within(screen.getByRole('dialog', { name: 'koko wire works guide' }));
    expect(guide.getByRole('heading', { name: '1. Give the piece a named sketch' })).toBeTruthy();
    fireEvent.click(guide.getByRole('button', { name: 'Next →' }));
    expect(guide.getByRole('heading', { name: '2. Draw the profile' })).toBeTruthy();
    fireEvent.click(guide.getByRole('button', { name: 'Try it: Try a starter circle form' }));
    expect(onGuideAction).toHaveBeenCalledWith(expect.objectContaining({ target: 'dialog', request: expect.objectContaining({ kind: 'geometry' }) }));
    // The guide must not dispatch or mutate commands.
    expect(useAppStore.getState().doc.commands).toHaveLength(0);
  });

  it('searches across sections and action labels', () => {
    render(<HelpPanel initialTab="recipes" onClose={() => undefined} onGuideAction={() => undefined} />);
    const search = screen.getByRole('textbox', { name: /search guide/i });
    fireEvent.change(search, { target: { value: 'starburst' } });
    expect(screen.getByText('Starburst pendant')).toBeTruthy();
    expect(screen.getAllByText('Recipes').length).toBeGreaterThanOrEqual(1);
  });

  it('opens shortcuts tab and closes via Close', () => {
    const onClose = vi.fn();
    render(<HelpPanel initialTab="shortcuts" onClose={onClose} onGuideAction={() => undefined} />);
    expect(screen.getByText('Keyboard shortcuts')).toBeTruthy();
    expect(screen.getByText('Ctrl+V')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close guide' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('traps focus, closes with Escape, and restores the guide opener', async () => {
    function GuideHarness(): React.ReactElement {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>Open guide</button>
          {open ? (
            <HelpPanel
              initialTab="quick-start"
              onClose={() => setOpen(false)}
              onGuideAction={() => undefined}
            />
          ) : null}
        </>
      );
    }

    render(<GuideHarness />);
    const opener = screen.getByRole('button', { name: 'Open guide' });
    opener.focus();
    fireEvent.click(opener);

    const dialog = screen.getByRole('dialog', { name: 'koko wire works guide' });
    const close = screen.getByRole('button', { name: 'Close guide' });
    expect(document.activeElement).toBe(close);

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    fireEvent.keyDown(outside, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    outside.remove();

    fireEvent.keyDown(dialog, { key: 'Escape' });
    await act(async () => undefined);
    expect(screen.queryByRole('dialog', { name: 'koko wire works guide' })).toBeNull();
    expect(document.activeElement).toBe(opener);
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
