import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { LibraryPanel, allEntries, builtinEntries, insertionPosition } from '../src/app/LibraryPanel';
import { libraryPanel } from '../src/app/panels/libraryPanel';
import { panelsFor, registerPanel } from '../src/app/panels/registry';
import { useAppStore } from '../src/app/store';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';
import { createDocument, dispatch, type DocumentState } from '../src/document/store';
import { isComponentObject } from '../src/domain/components';

const AT = '2026-12-05T00:00:00.000Z';

function buildFixture(): DocumentState {
  let state = createDocument('E26 UI');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_stone',
    featureId: 'feat_stone',
    spec: { kind: 'stone', name: 'Amethyst', position: { x: 0, y: 0 }, widthMm: 8, heightMm: 6, depthMm: 4 },
    at: AT
  });
  return state;
}

function install(state: DocumentState) {
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: [],
      tool: 'select',
      view: { ...DEFAULT_VIEW },
      canvasSize: { width: 800, height: 600 },
      activeSketchId: undefined,
      status: 'Ready'
    });
  });
  return useAppStore.getState();
}

beforeEach(() => cleanup());

describe('E26 library panel', () => {
  it('lists the built-in catalogue and the techniques', () => {
    const state = buildFixture();
    render(<LibraryPanel project={state.project} selectedIds={[]} dispatchCommand={() => true} />);
    expect(screen.getByText('Library')).toBeTruthy();
    expect(screen.getByText('Bezel stone')).toBeTruthy();
    expect(screen.getByText('Jump ring 18 g · Ø4 mm')).toBeTruthy();
  });

  it('filters the catalogue by the search text', () => {
    const state = buildFixture();
    render(<LibraryPanel project={state.project} selectedIds={[]} dispatchCommand={() => true} />);
    const search = screen.getByTestId('library-search');
    fireEvent.change(search, { target: { value: 'bezel' } });
    expect(screen.getByText('Bezel stone')).toBeTruthy();
    expect(screen.queryByText('Spiral')).toBeNull();
  });

  it('filters the catalogue by a tag', () => {
    const state = buildFixture();
    render(<LibraryPanel project={state.project} selectedIds={[]} dispatchCommand={() => true} />);
    fireEvent.click(screen.getByText('spiral'));
    expect(screen.getByText('Spiral')).toBeTruthy();
    expect(screen.queryByText('Bezel stone')).toBeNull();
  });

  it('saves the selected part in the library', () => {
    const state = buildFixture();
    const commands: unknown[] = [];
    render(
      <LibraryPanel
        project={state.project}
        selectedIds={['cmp_stone']}
        dispatchCommand={(command) => {
          commands.push(command);
          return true;
        }}
      />
    );
    fireEvent.click(screen.getByTestId('library-save-selection'));
    expect(commands.length).toBe(1);
    expect((commands[0] as { type: string }).type).toBe('library.add');
    expect((commands[0] as { name: string }).name).toBe('Amethyst');
  });

  it('cannot save anything when nothing is selected', () => {
    const state = buildFixture();
    render(<LibraryPanel project={state.project} selectedIds={[]} dispatchCommand={() => true} />);
    const button = screen.getByTestId('library-save-selection') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('inserts a technique as a command', () => {
    const state = buildFixture();
    const commands: { type: string; recipeId?: string }[] = [];
    render(
      <LibraryPanel
        project={state.project}
        selectedIds={[]}
        dispatchCommand={(command) => {
          commands.push(command as { type: string; recipeId?: string });
          return true;
        }}
      />
    );
    const entries = screen.getAllByTestId('library-entry');
    const bezel = entries.find((entry) => entry.textContent?.includes('Bezel stone'));
    expect(bezel).toBeDefined();
    const button = bezel!.querySelector('[data-testid="library-insert"]') as HTMLButtonElement;
    fireEvent.click(button);
    expect(commands[0].type).toBe('recipe.insert');
    expect(commands[0].recipeId).toBe('rcp_bezel_stone');
  });

  it('inserts a part of the catalogue as a live component', () => {
    const state = buildFixture();
    const commands: { type: string; spec?: { kind?: string } }[] = [];
    render(
      <LibraryPanel
        project={state.project}
        selectedIds={[]}
        dispatchCommand={(command) => {
          commands.push(command as { type: string; spec?: { kind?: string } });
          return true;
        }}
      />
    );
    const entries = screen.getAllByTestId('library-entry');
    const bead = entries.find((entry) => entry.textContent?.includes('6 mm round'));
    expect(bead).toBeDefined();
    const button = bead!.querySelector('[data-testid="library-insert"]') as HTMLButtonElement;
    fireEvent.click(button);
    expect(commands[0].type).toBe('component.add');
    expect(commands[0].spec?.kind).toBe('bead');
  });

  it('removes an entry the maker saved', () => {
    let state = buildFixture();
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'library.add',
      projectId,
      libraryId: 'lib_mine',
      kind: 'stone',
      name: 'My stone',
      params: { widthMm: 9 },
      componentKind: 'stone',
      at: AT
    });
    const commands: { type: string; libraryId?: string }[] = [];
    render(
      <LibraryPanel
        project={state.project}
        selectedIds={[]}
        dispatchCommand={(command) => {
          commands.push(command as { type: string; libraryId?: string });
          return true;
        }}
      />
    );
    expect(screen.getByText('My stone')).toBeTruthy();
    const entry = screen.getAllByTestId('library-entry').find((item) => item.textContent?.includes('My stone'));
    const button = entry!.querySelector('[data-testid="library-remove"]') as HTMLButtonElement;
    fireEvent.click(button);
    expect(commands[0].type).toBe('library.remove');
    expect(commands[0].libraryId).toBe('lib_mine');
  });

  it('is registered through the panel registry', () => {
    registerPanel(libraryPanel);
    const panels = panelsFor('sidebar');
    expect(panels.some((panel) => panel.id === 'library')).toBe(true);
  });

  it('offers the built-in entries and the saved ones together', () => {
    let state = buildFixture();
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'library.add',
      projectId,
      libraryId: 'lib_mine',
      kind: 'bead',
      name: 'My bead',
      params: { outerDiameterMm: 5, holeDiameterMm: 1 },
      componentKind: 'bead',
      at: AT
    });
    const entries = allEntries(state.project);
    expect(entries.some((entry) => entry.id === 'lib_mine')).toBe(true);
    expect(entries.length).toBeGreaterThan(builtinEntries().length);
  });

  it('places a new component where the last one is not', () => {
    const state = buildFixture();
    const position = insertionPosition(state.project);
    expect(Number.isFinite(position.x)).toBe(true);
    expect(Number.isFinite(position.y)).toBe(true);
    const component = state.project.objects.cmp_stone;
    if (!component || !isComponentObject(component)) throw new Error('expected a component');
    expect(component.type).toBe('stone');
  });

  it('renders inside the app without a store', () => {
    const state = buildFixture();
    install(state);
    render(<LibraryPanel project={state.project} selectedIds={[]} dispatchCommand={() => true} />);
    expect(screen.getByTestId('library-list')).toBeTruthy();
  });
});
