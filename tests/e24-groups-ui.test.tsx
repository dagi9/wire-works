import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { GroupPanel } from '../src/app/GroupPanel';
import { ArrangePanel } from '../src/app/ArrangePanel';
import { SketchView } from '../src/app/SketchView';
import { panelsFor, registerPanel } from '../src/app/panels/registry';
import { groupPanel } from '../src/app/panels/groupPanel';
import { useAppStore } from '../src/app/store';
import { DEFAULT_VIEW, worldToScreen } from '../src/app/canvas/viewTransform';
import { createDocument, dispatch, type DocumentState } from '../src/document/store';
import { projectCurves } from '../src/app/sketchGeometry';
import type { Command } from '../src/document/commands';

const AT = '2026-12-05T00:00:00.000Z';
const SIZE = { width: 800, height: 600 };

interface Fixture {
  state: DocumentState;
  ids: { projectId: string; sketchId: string; wireId: string; wire2Id: string; stoneId: string; groupId: string };
}

function buildFixture(): Fixture {
  let state = createDocument('E24 UI');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'sketch.add',
    projectId,
    sketchId: 'sk_frame',
    featureId: 'feat_frame',
    name: 'Frame',
    at: AT
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId: 'sk_frame',
    curveId: 'crv_wire',
    kind: 'line',
    segment: { type: 'line', start: { x: -6, y: 0 }, end: { x: 6, y: 0 } },
    at: AT
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId: 'sk_frame',
    curveId: 'crv_wire2',
    kind: 'line',
    segment: { type: 'line', start: { x: -6, y: 4 }, end: { x: 6, y: 4 } },
    at: AT
  });
  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_stone',
    featureId: 'feat_stone',
    spec: { kind: 'stone', name: 'Amethyst', position: { x: 0, y: 0 }, widthMm: 8, heightMm: 6, depthMm: 4 },
    at: AT
  });
  state = dispatch(state, {
    type: 'group.add',
    projectId,
    groupId: 'grp_frame',
    name: 'stone frame',
    memberIds: ['crv_wire'],
    at: AT
  });
  return {
    state,
    ids: {
      projectId,
      sketchId: 'sk_frame',
      wireId: 'crv_wire',
      wire2Id: 'crv_wire2',
      stoneId: 'cmp_stone',
      groupId: 'grp_frame'
    }
  };
}

function install(state: DocumentState, selectedIds: string[] = []) {
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: selectedIds,
      tool: 'select',
      view: { ...DEFAULT_VIEW },
      canvasSize: SIZE,
      activeSketchId: undefined,
      status: 'Ready'
    });
  });
  return useAppStore.getState();
}

beforeEach(() => cleanup());

describe('E24 group panel', () => {
  it('lists the groups of the piece with their members', () => {
    const { state, ids } = buildFixture();
    const app = install(state);
    render(
      <GroupPanel
        project={app.doc.project}
        selectedIds={[]}
        dispatchCommand={app.dispatchCommand}
        setSelection={() => undefined}
      />
    );
    const item = screen.getByTestId('group-item');
    expect(item.getAttribute('data-group-id')).toBe(ids.groupId);
    expect(item.textContent).toContain('stone frame');
    expect(item.textContent).toContain('line');
  });

  it('groups the current selection in one command', () => {
    const { state, ids } = buildFixture();
    const app = install(state, [ids.wire2Id, ids.stoneId]);
    render(
      <GroupPanel
        project={app.doc.project}
        selectedIds={[ids.wire2Id, ids.stoneId]}
        dispatchCommand={app.dispatchCommand}
        setSelection={() => undefined}
      />
    );
    const before = useAppStore.getState().doc.commands.length;
    fireEvent.click(screen.getByTestId('group-create'));
    const after = useAppStore.getState().doc;
    expect(after.commands.length).toBe(before + 1);
    const groups = Object.values(after.project.objects).filter((object) => object.type === 'group');
    expect(groups).toHaveLength(2);
  });

  it('locks a group', () => {
    const { state, ids } = buildFixture();
    const app = install(state);
    render(
      <GroupPanel
        project={app.doc.project}
        selectedIds={[]}
        dispatchCommand={app.dispatchCommand}
        setSelection={() => undefined}
      />
    );
    fireEvent.click(screen.getByTestId('group-lock'));
    const group = useAppStore.getState().doc.project.objects[ids.groupId] as { locked?: boolean };
    expect(group.locked).toBe(true);
  });

  it('hides a group', () => {
    const { state, ids } = buildFixture();
    const app = install(state);
    render(
      <GroupPanel
        project={app.doc.project}
        selectedIds={[]}
        dispatchCommand={app.dispatchCommand}
        setSelection={() => undefined}
      />
    );
    fireEvent.click(screen.getByTestId('group-hide'));
    const group = useAppStore.getState().doc.project.objects[ids.groupId] as { visible?: boolean };
    expect(group.visible).toBe(false);
  });

  it('renames a group', () => {
    const { state, ids } = buildFixture();
    const app = install(state);
    render(
      <GroupPanel
        project={app.doc.project}
        selectedIds={[]}
        dispatchCommand={app.dispatchCommand}
        setSelection={() => undefined}
      />
    );
    fireEvent.click(screen.getByTestId('group-rename'));
    fireEvent.change(screen.getByLabelText('Rename stone frame'), { target: { value: 'bail' } });
    fireEvent.keyDown(screen.getByLabelText('Rename stone frame'), { key: 'Enter' });
    const group = useAppStore.getState().doc.project.objects[ids.groupId] as { name: string };
    expect(group.name).toBe('bail');
  });

  it('deletes the group and keeps the members', () => {
    const { state, ids } = buildFixture();
    const app = install(state);
    render(
      <GroupPanel
        project={app.doc.project}
        selectedIds={[]}
        dispatchCommand={app.dispatchCommand}
        setSelection={() => undefined}
      />
    );
    fireEvent.click(screen.getByTestId('group-delete'));
    const project = useAppStore.getState().doc.project;
    expect(project.objects[ids.groupId]).toBeUndefined();
    const sketch = project.objects[ids.sketchId];
    if (!sketch || sketch.type !== 'sketch') throw new Error('missing sketch');
    expect(sketch.curves[ids.wireId]).toBeTruthy();
  });

  it('registers itself in the sidebar of the panel registry', () => {
    registerPanel(groupPanel);
    const sidebar = panelsFor('sidebar').filter((panel) => panel.id === 'groups');
    expect(sidebar).toHaveLength(1);
    expect(sidebar[0].region).toBe('sidebar');
  });

  it('never changes the document by itself', () => {
    const { state } = buildFixture();
    const app = install(state);
    const before = app.doc.commands.length;
    render(
      <GroupPanel
        project={app.doc.project}
        selectedIds={[]}
        dispatchCommand={app.dispatchCommand}
        setSelection={() => undefined}
      />
    );
    expect(useAppStore.getState().doc.commands).toHaveLength(before);
  });
});

describe('E24 group manipulation in the app', () => {
  it('selects the group when a curve inside it is clicked', () => {
    const { state, ids } = buildFixture();
    install(state);
    const sketch = state.project.objects[ids.sketchId];
    if (!sketch || sketch.type !== 'sketch') throw new Error('missing sketch');
    const curves = projectCurves([sketch]);
    const { container } = render(<SketchView curves={curves} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const view = useAppStore.getState().view;
    const p = worldToScreen(view, SIZE, { x: 0, y: 0 });
    fireEvent.pointerDown(svg, { pointerId: 1, isPrimary: true, clientX: p.x, clientY: p.y, button: 0 });
    fireEvent.pointerUp(svg, { pointerId: 1, isPrimary: true, clientX: p.x, clientY: p.y, button: 0 });
    expect(useAppStore.getState().selectedCurveIds).toContain(ids.groupId);
  });

  it('moves a whole group with one command', () => {
    const { state, ids } = buildFixture();
    const app = install(state, [ids.groupId]);
    const sketch = state.project.objects[ids.sketchId];
    if (!sketch || sketch.type !== 'sketch') throw new Error('missing sketch');
    const curves = projectCurves([sketch]);
    render(<ArrangePanel curves={curves} />);
    const before = useAppStore.getState().doc.commands.length;
    const move = screen.getByText('Move');
    fireEvent.click(move);
    const after = useAppStore.getState().doc;
    expect(after.commands.length).toBe(before + 1);
    const command = after.commands[after.commands.length - 1].command as Command;
    expect(command.type).toBe('group.transform');
  });
});

describe('E24 group clipboard in the app', () => {
  it('copies a whole group as one piece', () => {
    const { state, ids } = buildFixture();
    install(state, [ids.groupId]);
    act(() => {
      useAppStore.getState().copySelection();
    });
    const clipboard = useAppStore.getState().clipboardGroup;
    expect(clipboard?.name).toBe('stone frame');
    expect(clipboard?.members).toHaveLength(1);
  });

  it('cuts the members of a group away with the grouping', () => {
    const { state, ids } = buildFixture();
    install(state, [ids.groupId]);
    act(() => {
      useAppStore.getState().cutSelection();
    });
    const project = useAppStore.getState().doc.project;
    expect(project.objects[ids.groupId]).toBeUndefined();
    const sketch = project.objects[ids.sketchId];
    if (!sketch || sketch.type !== 'sketch') throw new Error('missing sketch');
    expect(sketch.curves[ids.wireId]).toBeUndefined();
    // The section is on the clipboard, so a paste rebuilds it.
    expect(useAppStore.getState().clipboardGroup?.members).toHaveLength(1);
  });

  it('pastes a group and selects it', () => {
    const { state, ids } = buildFixture();
    install(state, [ids.groupId]);
    act(() => {
      useAppStore.getState().copySelection();
      useAppStore.getState().cutSelection();
      useAppStore.getState().pasteClipboard();
    });
    const after = useAppStore.getState();
    const groups = Object.values(after.doc.project.objects).filter((object) => object.type === 'group');
    expect(groups).toHaveLength(1);
    expect(after.selectedCurveIds).toEqual([groups[0].id]);
    const sketch = after.doc.project.objects[ids.sketchId];
    if (!sketch || sketch.type !== 'sketch') throw new Error('missing sketch');
    expect(Object.keys(sketch.curves)).toHaveLength(2);
  });
});
