import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { App } from '../src/app/App';
import { useAppStore } from '../src/app/store';
import { useAssistantStore } from '../src/app/assistantStore';
import { createDocument, dispatch, type DocumentState } from '../src/document/store';
import { initFeatures } from '../src/platform/features';

/**
 * koko weave discoverability.
 *
 * The weaving controls are a working surface of their own: they own the
 * "Weave" tab of the right panel, they are reachable before the project has a
 * weave, and every woven panel is listed in the design tree. A maker must
 * never have to hunt for them.
 */

vi.mock('../src/app/startup', () => ({
  isLibraryHydrated: () => true,
  startApplicationWarmup: vi.fn(() => Promise.resolve())
}));

vi.mock('../src/geometry/occKernel', () => ({
  createOccKernelIfAvailable: vi.fn(async () => null)
}));

const AT = '2026-12-07T00:00:00.000Z';

function install(state: DocumentState, selectedCurveIds: string[] = [], activeSketchId?: string): void {
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds,
      activeSketchId,
      status: 'Ready',
      selectedWeaveId: null,
      weaveContentsId: null,
      selectedStrandId: null
    });
  });
  act(() => {
    useAssistantStore.setState({ messages: [], history: [], approval: null, busy: false, wide: false, error: null });
  });
}

/** A project with one woven panel in it. */
function documentWithWeave(): DocumentState {
  const doc = createDocument('koko weave');
  return dispatch(doc, {
    type: 'weave.generate',
    projectId: doc.project.id,
    version: 2,
    weaveId: 'wv_ui',
    featureId: 'feat_ui',
    name: 'Cuff weave',
    widthMm: 40,
    heightMm: 30,
    warpCount: 4,
    weftCount: 4,
    wireDiameterMm: 0.8,
    baseWireMm: 1,
    weaveWireMm: 0.8,
    pattern: 'plain',
    at: AT
  });
}

function documentWithConcaveSelection(): { state: DocumentState; curveIds: string[] } {
  let state = createDocument('koko concave weave');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'sketch.add',
    projectId,
    sketchId: 'sk_concave',
    name: 'Notched shape',
    at: AT
  });
  const corners = [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 10 },
    { x: 25, y: 10 },
    { x: 25, y: 20 },
    { x: 40, y: 20 },
    { x: 40, y: 30 },
    { x: 0, y: 30 }
  ];
  const curveIds = corners.map((_, index) => `c${index}`);
  for (let index = 0; index < corners.length; index++) {
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId: 'sk_concave',
      curveId: curveIds[index],
      kind: 'line',
      closed: false,
      segment: {
        type: 'line',
        start: corners[index],
        end: corners[(index + 1) % corners.length]
      },
      at: AT
    });
  }
  return { state, curveIds };
}

beforeEach(() => {
  cleanup();
  initFeatures();
  install(createDocument('koko weave'));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('koko weave discoverability', () => {
  it('keeps the weaving controls in a tab of their own', () => {
    render(<App />);
    const tab = screen.getByRole('tab', { name: 'Weave' });
    expect(tab).toBeTruthy();
    // The tab is not the inspector and not the assistant.
    expect(screen.getByRole('tab', { name: 'Inspector' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Assistant' })).toBeTruthy();
  });

  it('offers the weaving form before the project has a weave', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Weave' }));
    expect(document.querySelector('[data-panel-id="weave"]')).toBeTruthy();
    expect(screen.getByTestId('weave-panel')).toBeTruthy();
    // The maker can start a weave, a cord or a whip-stitch right away.
    expect(screen.getByDisplayValue('Woven panel')).toBeTruthy();
    expect(screen.getByText('Create weave')).toBeTruthy();
    // The form is open, because there is nothing else to look at.
    expect((document.querySelector('[data-testid="weave-new"]') as HTMLDetailsElement).open).toBe(true);
  });

  it('folds the creation form away once the project has a panel', () => {
    install(documentWithWeave());
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Weave' }));
    // The form is one click away, but the panel of the piece comes first.
    const form = document.querySelector('[data-testid="weave-new"]') as HTMLDetailsElement;
    expect(form.open).toBe(false);
    const headings = [...document.querySelectorAll('.inspector h3')].map((h) => h.textContent);
    expect(headings[0]).toBe('Weave');
    expect(headings[1]).toBe('Cuff weave');
  });

  it('does not bury the weave under the other inspector sections', () => {
    install(documentWithWeave());
    render(<App />);
    // The inspector keeps the project and the selection...
    expect(screen.getByText('Project')).toBeTruthy();
    expect(screen.getByText(/^Selection/)).toBeTruthy();
    // ...and the weave lives in its own tab instead of at the bottom of a long
    // scrolling column.
    expect(document.querySelector('[data-panel-id="weave"]')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Weave' }));
    expect(document.querySelector('[data-panel-id="weave"]')).toBeTruthy();
  });

  it('lists every woven panel in the design tree and opens it', () => {
    install(documentWithWeave());
    render(<App />);
    const entry = document.querySelector('[data-weave-id="wv_ui"]') as HTMLButtonElement | null;
    expect(entry).toBeTruthy();
    expect(entry?.textContent).toContain('Cuff weave');
    fireEvent.click(entry!);
    // The panel is selected and its controls are on screen.
    expect(useAppStore.getState().selectedWeaveId).toBe('wv_ui');
    expect(document.querySelector('[data-panel-id="weave"]')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Cuff weave' })).toBeTruthy();
  });

  it('shows the interlacement of the panel in the weaving notation', () => {
    install(documentWithWeave());
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Weave' }));
    const grids = screen.getAllByTestId('weave-draft-preview');
    expect(grids.length).toBeGreaterThan(0);
    // The cells carry the letters of the notation: U over, D under.
    expect(grids[grids.length - 1].textContent).toMatch(/[UD]/);
    expect(screen.getByText(/U = the base wire passes over/)).toBeTruthy();
  });

  it('opens the weaving tab when a panel is made from the Create menu', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Create menu/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Weave…' }));
    const form = within(screen.getByRole('dialog', { name: 'Create weave' }));

    fireEvent.change(form.getByLabelText('Weave name (optional)'), { target: { value: 'Cuff weave' } });
    fireEvent.change(form.getByLabelText('Width (mm)'), { target: { value: '42' } });
    fireEvent.change(form.getByLabelText('Height (mm)'), { target: { value: '28' } });
    fireEvent.change(form.getByLabelText('Base wires'), { target: { value: '7' } });
    fireEvent.change(form.getByLabelText('Picks'), { target: { value: '5' } });
    fireEvent.click(form.getByRole('button', { name: 'Create weave' }));

    const commands = useAppStore.getState().doc.commands;
    expect(commands[commands.length - 1].command).toMatchObject({
      type: 'weave.generate',
      name: 'Cuff weave',
      widthMm: 42,
      heightMm: 28,
      warpCount: 7,
      weftCount: 5
    });
    expect(screen.getByRole('tab', { name: 'Weave' }).getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector('[data-panel-id="weave"]')).toBeTruthy();
  });

  it('shows a notched shape fill as an inline error without a partial preview', () => {
    const { state, curveIds } = documentWithConcaveSelection();
    install(state, curveIds, 'sk_concave');
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Weave' }));
    fireEvent.change(screen.getByDisplayValue('Woven panel'), { target: { value: 'shape' } });
    fireEvent.change(screen.getByDisplayValue('circle'), { target: { value: 'selection' } });

    expect(screen.getByTestId('weave-create-error').textContent).toMatch(/wrap the outline/i);
    expect(screen.queryByTestId('weave-plan-preview')).toBeNull();
    expect(screen.queryByTestId('weave-shape-derived-counts')).toBeNull();
    expect(screen.getByTestId('weave-shape-counts-unavailable').textContent).toMatch(/wrap the outline/i);

    const before = useAppStore.getState().doc.commands.length;
    fireEvent.click(screen.getByText('Create woven shape'));
    expect(useAppStore.getState().doc.commands.length).toBe(before);
  });

  it('never lets a chrome action change the document', () => {
    install(documentWithWeave());
    const before = useAppStore.getState().doc.commands.length;
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Weave' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Inspector' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Weave' }));
    expect(useAppStore.getState().doc.commands.length).toBe(before);
  });
});
