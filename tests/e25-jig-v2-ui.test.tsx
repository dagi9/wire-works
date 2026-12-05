import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { JigPanel, pegRoleLabel } from '../src/app/JigPanel';
import { panelsFor, registerPanel } from '../src/app/panels/registry';
import { jigPanel } from '../src/app/panels/jigPanel';
import { useAppStore } from '../src/app/store';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';
import { createDocument, dispatch, type DocumentState } from '../src/document/store';
import type { JigBoard } from '../src/domain/objects';

const AT = '2026-12-05T00:00:00.000Z';

function buildFixture(): DocumentState {
  let state = createDocument('E25 UI');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'sketch.add',
    projectId,
    sketchId: 'sk_hook',
    featureId: 'feat_hook',
    name: 'Hook',
    at: AT
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId: 'sk_hook',
    curveId: 'crv_line1',
    kind: 'line',
    segment: { type: 'line', start: { x: -10, y: 0 }, end: { x: 0, y: 0 } },
    at: AT
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId: 'sk_hook',
    curveId: 'crv_arc1',
    kind: 'arc',
    segment: { type: 'arc', center: { x: 0, y: 3 }, radiusMm: 3, startAngleRad: -Math.PI / 2, sweepAngleRad: Math.PI / 2 },
    at: AT
  });
  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_ring',
    featureId: 'feat_ring',
    spec: { kind: 'finding', name: 'Jump ring', findingType: 'jump-ring', wireDiameterMm: 0.8, lengthMm: 4 },
    at: AT
  });
  state = dispatch(state, {
    type: 'group.add',
    projectId,
    groupId: 'grp_hook',
    name: 'earring hook',
    memberIds: ['crv_line1', 'crv_arc1', 'cmp_ring'],
    at: AT
  });
  state = dispatch(state, {
    type: 'jig.generate',
    projectId,
    sketchId: 'sk_hook',
    mode: 'v2',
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

describe('E25 jig panel', () => {
  it('shows the peg schedule of the jig', () => {
    const state = buildFixture();
    const jig = Object.values(state.project.jigs)[0];
    render(<JigPanel jig={jig} />);
    expect(screen.getByText(/Peg schedule/)).toBeTruthy();
    expect(screen.getByText(new RegExp(`${jig.pegIds.length} pegs`))).toBeTruthy();
  });

  it('names the role of every peg', () => {
    const state = buildFixture();
    const jig = Object.values(state.project.jigs)[0];
    render(<JigPanel jig={jig} />);
    for (const peg of Object.values(jig.pegs)) {
      expect(screen.getAllByText(pegRoleLabel(peg.role)).length).toBeGreaterThan(0);
    }
  });

  it('lists the derived operations', () => {
    const state = buildFixture();
    const jig = Object.values(state.project.jigs)[0];
    render(<JigPanel jig={jig} />);
    for (const operation of jig.operations) {
      expect(screen.getByText(operation.description)).toBeTruthy();
    }
  });

  it('shows the bench work with its confidence', () => {
    const state = buildFixture();
    const jig = Object.values(state.project.jigs)[0];
    render(<JigPanel jig={jig} />);
    expect(screen.getByText(/Bench work/)).toBeTruthy();
    expect(screen.getAllByText('Heuristic').length).toBeGreaterThan(0);
  });

  it('says that the jig is the smart one', () => {
    const state = buildFixture();
    const jig = Object.values(state.project.jigs)[0];
    render(<JigPanel jig={jig} />);
    expect(screen.getByText(/Smart jig/)).toBeTruthy();
  });

  it('shows the warnings of the board', () => {
    const state = buildFixture();
    const jig = Object.values(state.project.jigs)[0];
    render(<JigPanel jig={jig} />);
    expect(screen.getByText(/Warnings/)).toBeTruthy();
    for (const warning of jig.warnings ?? []) {
      expect(screen.getByText(warning)).toBeTruthy();
    }
  });

  it('registers itself in the sidebar of the panel registry', () => {
    registerPanel(jigPanel);
    const sidebar = panelsFor('sidebar').filter((panel) => panel.id === 'jig');
    expect(sidebar).toHaveLength(1);
    expect(sidebar[0].region).toBe('sidebar');
  });

  it('never changes the document by itself', () => {
    const state = buildFixture();
    install(state);
    const before = useAppStore.getState().doc.commands.length;
    const jig = Object.values(useAppStore.getState().doc.project.jigs)[0] as JigBoard;
    render(<JigPanel jig={jig} />);
    fireEvent.click(screen.getByText('▾ Peg schedule'));
    expect(useAppStore.getState().doc.commands).toHaveLength(before);
  });
});
