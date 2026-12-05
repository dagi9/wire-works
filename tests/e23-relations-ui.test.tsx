import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { RelationPanel } from '../src/app/RelationPanel';
import { ComponentInspector } from '../src/app/ComponentInspector';
import { panelsFor, registerPanel } from '../src/app/panels/registry';
import { relationPanel } from '../src/app/panels/relationPanel';
import { useAppStore } from '../src/app/store';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';
import { createDocument, dispatch, type DocumentState } from '../src/document/store';
import type { Command } from '../src/document/commands';
import { runMakeability } from '../src/domain/makeability';

const AT = '2026-12-05T00:00:00.000Z';

interface Fixture {
  state: DocumentState;
  ids: { projectId: string; sketchId: string; wireId: string; stoneId: string; beadId: string };
}

function buildFixture(): Fixture {
  let state = createDocument('E23 UI');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'parameter.add',
    projectId,
    parameterId: 'par_wire',
    name: 'wireDiameter',
    expression: '0.8',
    at: AT
  });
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
    type: 'component.add',
    projectId,
    componentId: 'cmp_stone',
    featureId: 'feat_stone',
    spec: { kind: 'stone', name: 'Amethyst', position: { x: 0, y: 0 }, widthMm: 8, heightMm: 6, depthMm: 4 },
    at: AT
  });
  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_bead',
    featureId: 'feat_bead',
    spec: { kind: 'bead', name: 'Amber', position: { x: 20, y: 0 }, outerDiameterMm: 4, holeDiameterMm: 1 },
    at: AT
  });
  return { state, ids: { projectId, sketchId: 'sk_frame', wireId: 'crv_wire', stoneId: 'cmp_stone', beadId: 'cmp_bead' } };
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
      canvasSize: { width: 800, height: 600 },
      activeSketchId: undefined,
      status: 'Ready'
    });
  });
  return useAppStore.getState();
}

beforeEach(() => cleanup());

describe('E23 relation panel', () => {
  it('says so when there is no relation yet', () => {
    const { state } = buildFixture();
    const app = install(state);
    render(<RelationPanel project={app.doc.project} selectedIds={[]} dispatchCommand={app.dispatchCommand} />);
    expect(screen.getByText('No relations yet. Select a stone and a wire path, then wrap the wire around it.')).toBeTruthy();
  });

  it('offers the wrap action for a part and a wire path', () => {
    const { state, ids } = buildFixture();
    const app = install(state, [ids.stoneId, ids.wireId]);
    render(<RelationPanel project={app.doc.project} selectedIds={[ids.stoneId, ids.wireId]} dispatchCommand={app.dispatchCommand} />);
    expect(screen.getByTestId('relation-wrap')).toBeTruthy();
    expect(screen.getByTestId('relation-tangent')).toBeTruthy();
  });

  it('wraps the selected wire around the selected stone in two clicks', () => {
    const { state, ids } = buildFixture();
    const app = install(state, [ids.stoneId, ids.wireId]);
    render(<RelationPanel project={app.doc.project} selectedIds={[ids.stoneId, ids.wireId]} dispatchCommand={app.dispatchCommand} />);
    fireEvent.click(screen.getByTestId('relation-wrap'));
    const after = useAppStore.getState().doc.project;
    expect(Object.keys(after.relations)).toHaveLength(1);
    const sketch = after.objects[ids.sketchId];
    if (!sketch || sketch.type !== 'sketch') throw new Error('missing sketch');
    // The derived frame replaced the rough wire and added its bends.
    expect(sketch.curveIds.length).toBeGreaterThan(1);
  });

  it('keeps the derived frame clear of the stone', () => {
    // The gap of a wrap is widened until the corner bend is bendable; a
    // narrower gap would let the corner arcs cut into the stone.
    const { state, ids } = buildFixture();
    const app = install(state, [ids.stoneId, ids.wireId]);
    render(<RelationPanel project={app.doc.project} selectedIds={[ids.stoneId, ids.wireId]} dispatchCommand={app.dispatchCommand} />);
    fireEvent.click(screen.getByTestId('relation-wrap'));
    const project = useAppStore.getState().doc.project;
    const findings = runMakeability(project);
    const clearance = findings.filter((finding) => finding.checkId === 'stoneClearance');
    expect(clearance).toHaveLength(0);
  });

  it('keeps the frame clear of the stone after the stone grows', () => {
    const { state, ids } = buildFixture();
    const app = install(state, [ids.stoneId, ids.wireId]);
    render(<RelationPanel project={app.doc.project} selectedIds={[ids.stoneId, ids.wireId]} dispatchCommand={app.dispatchCommand} />);
    fireEvent.click(screen.getByTestId('relation-wrap'));
    useAppStore.getState().dispatchCommand({
      type: 'component.update',
      projectId: ids.projectId,
      componentId: ids.stoneId,
      changes: { kind: 'stone', widthMm: 12, heightMm: 10 },
      at: AT
    });
    const project = useAppStore.getState().doc.project;
    const findings = runMakeability(project).filter((finding) => finding.checkId === 'stoneClearance');
    expect(findings).toHaveLength(0);
  });

  it('lists the relations with their driver and target', () => {
    const { state, ids } = buildFixture();
    let next = dispatch(state, {
      type: 'relation.add',
      projectId: ids.projectId,
      relationId: 'rel_1',
      relation: {
        type: 'concentricWith',
        driver: { kind: 'component', id: ids.stoneId },
        target: { kind: 'component', id: ids.beadId }
      },
      at: AT
    });
    const app = install(next);
    render(<RelationPanel project={app.doc.project} selectedIds={[]} dispatchCommand={app.dispatchCommand} />);
    const item = screen.getByTestId('relation-item');
    expect(item.getAttribute('data-relation-id')).toBe('rel_1');
    expect(item.textContent).toContain('Concentric with');
    expect(item.textContent).toContain('stone · Amethyst');
    expect(item.textContent).toContain('bead · Amber');
  });

  it('removes a relation on request', () => {
    const { state, ids } = buildFixture();
    let next = dispatch(state, {
      type: 'relation.add',
      projectId: ids.projectId,
      relationId: 'rel_1',
      relation: {
        type: 'concentricWith',
        driver: { kind: 'component', id: ids.stoneId },
        target: { kind: 'component', id: ids.beadId }
      },
      at: AT
    });
    const app = install(next);
    render(<RelationPanel project={app.doc.project} selectedIds={[]} dispatchCommand={app.dispatchCommand} />);
    fireEvent.click(screen.getByTestId('relation-remove'));
    expect(Object.keys(useAppStore.getState().doc.project.relations)).toHaveLength(0);
  });

  it('offers the path relations for two selected paths', () => {
    const { state, ids } = buildFixture();
    let next = dispatch(state, {
      type: 'curve.add',
      projectId: ids.projectId,
      sketchId: ids.sketchId,
      curveId: 'crv_second',
      kind: 'line',
      segment: { type: 'line', start: { x: -6, y: 3 }, end: { x: 6, y: 3 } },
      at: AT
    });
    const app = install(next, [ids.wireId, 'crv_second']);
    render(
      <RelationPanel project={app.doc.project} selectedIds={[ids.wireId, 'crv_second']} dispatchCommand={app.dispatchCommand} />
    );
    expect(screen.getByTestId('relation-offset')).toBeTruthy();
    expect(screen.getByTestId('relation-length')).toBeTruthy();
  });

  it('never changes the document by itself', () => {
    const { state, ids } = buildFixture();
    const app = install(state, [ids.stoneId, ids.wireId]);
    const before = app.doc.commands.length;
    render(<RelationPanel project={app.doc.project} selectedIds={[ids.stoneId, ids.wireId]} dispatchCommand={app.dispatchCommand} />);
    expect(useAppStore.getState().doc.commands).toHaveLength(before);
  });

  it('registers itself in the inspector of the panel registry', () => {
    registerPanel(relationPanel);
    const inspector = panelsFor('inspector').filter((panel) => panel.id === 'relations');
    expect(inspector).toHaveLength(1);
    expect(inspector[0].region).toBe('inspector');
  });

  it('dispatches a relation command with the project id', () => {
    const { state, ids } = buildFixture();
    const commands: Command[] = [];
    const app = install(state, [ids.stoneId, ids.wireId]);
    render(
      <RelationPanel
        project={app.doc.project}
        selectedIds={[ids.stoneId, ids.wireId]}
        dispatchCommand={(command) => {
          commands.push(command);
          return true;
        }}
      />
    );
    fireEvent.click(screen.getByTestId('relation-wrap'));
    expect(commands).toHaveLength(1);
    expect(commands[0].type).toBe('relation.add');
    if (commands[0].type === 'relation.add') {
      expect(commands[0].projectId).toBe(ids.projectId);
      expect(commands[0].relation.type).toBe('wrapAround');
    }
  });
});

describe('E23 parameter binding in the component inspector', () => {
  it('offers the project parameters for every dimension', () => {
    const { state, ids } = buildFixture();
    const app = install(state);
    const stone = app.doc.project.objects[ids.stoneId];
    if (!stone || stone.type !== 'stone') throw new Error('missing stone');
    render(<ComponentInspector component={stone} projectId={ids.projectId} dispatchCommand={app.dispatchCommand} />);
    const select = screen.getByLabelText('Width parameter') as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toEqual(['', 'wireDiameter']);
  });

  it('binds a dimension to a parameter', () => {
    const { state, ids } = buildFixture();
    const commands: Command[] = [];
    const app = install(state);
    const stone = app.doc.project.objects[ids.stoneId];
    if (!stone || stone.type !== 'stone') throw new Error('missing stone');
    render(
      <ComponentInspector
        component={stone}
        projectId={ids.projectId}
        dispatchCommand={(command) => {
          commands.push(command);
          return true;
        }}
      />
    );
    fireEvent.change(screen.getByLabelText('Height parameter'), { target: { value: 'wireDiameter' } });
    expect(commands).toHaveLength(1);
    const command = commands[0];
    expect(command.type).toBe('component.update');
    if (command.type === 'component.update') {
      expect((command.changes as { parameterRefs?: Record<string, string> }).parameterRefs).toEqual({
        heightMm: 'wireDiameter'
      });
    }
  });
});
