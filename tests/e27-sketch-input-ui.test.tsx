import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { SketchView } from '../src/app/SketchView';
import { ComponentInspector } from '../src/app/ComponentInspector';
import { projectCurves } from '../src/app/sketchGeometry';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';
import { underlayRecordFor } from '../src/app/underlay';
import { useAppStore } from '../src/app/store';
import { createDocument, dispatch, type DocumentState } from '../src/document/store';
import type { ComponentObject } from '../src/domain/components';
import type { SketchObject } from '../src/domain/objects';

const AT = '2026-12-05T00:00:00.000Z';
const SIZE = { width: 800, height: 600 };

function fixture(): DocumentState {
  let state = createDocument('E27 UI');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'sketch.add',
    projectId,
    sketchId: 'sk_1',
    featureId: 'feat_sk_1',
    name: 'Sketch',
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
  return state;
}

function componentOf(state: DocumentState): ComponentObject {
  return state.project.objects['cmp_stone'] as ComponentObject;
}

function install(state: DocumentState, tool: 'select' | 'stroke' = 'select') {
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: [],
      tool,
      view: { ...DEFAULT_VIEW },
      canvasSize: { ...SIZE },
      activeSketchId: 'sk_1',
      status: 'Ready'
    });
  });
  return useAppStore.getState();
}

beforeEach(() => cleanup());

describe('E27 canvas', () => {
  it('draws the reference picture under the sketch', () => {
    const record = underlayRecordFor('data:image/png;base64,AAAA', 1000, 800);
    const { container } = render(<SketchView curves={[]} underlay={record} canvasSize={SIZE} />);
    const image = container.querySelector('[data-testid="underlay-image"]');
    expect(image).toBeTruthy();
    expect(image?.getAttribute('href')).toBe('data:image/png;base64,AAAA');
  });

  it('places the picture at the known scale', () => {
    const record = { ...underlayRecordFor('data:image/png;base64,AAAA', 1000, 800), originMm: { x: 5, y: 7 } };
    const { container } = render(<SketchView curves={[]} underlay={record} canvasSize={SIZE} />);
    const image = container.querySelector('[data-testid="underlay-image"]')!;
    expect(image.getAttribute('x')).toBe('5');
    expect(image.getAttribute('y')).toBe('-7');
    expect(image.getAttribute('width')).toBe('100');
    expect(image.getAttribute('height')).toBe('80');
  });

  it('draws no picture when there is no underlay', () => {
    const { container } = render(<SketchView curves={[]} canvasSize={SIZE} />);
    expect(container.querySelector('[data-testid="underlay-image"]')).toBeNull();
  });

  it('turns a freehand gesture into one command', () => {
    const state = fixture();
    install(state, 'stroke');
    const project = useAppStore.getState().doc.project;
    const sketches = project.objectIds
      .map((id) => project.objects[id])
      .filter((object): object is SketchObject => !!object && object.type === 'sketch');
    const { container } = render(<SketchView curves={projectCurves(sketches)} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const before = useAppStore.getState().doc.commands.length;
    fireEvent.pointerDown(svg, { clientX: 100, clientY: 300, button: 0 });
    fireEvent.pointerMove(svg, { clientX: 200, clientY: 280, button: 0, buttons: 1 });
    fireEvent.pointerMove(svg, { clientX: 300, clientY: 300, button: 0, buttons: 1 });
    fireEvent.pointerUp(svg, { clientX: 300, clientY: 300, button: 0 });
    const after = useAppStore.getState().doc.commands;
    expect(after.length).toBe(before + 1);
    expect(after[after.length - 1].command.type).toBe('stroke.add');
    const sketch = useAppStore.getState().doc.project.objects['sk_1'] as SketchObject;
    expect(sketch.curveIds.length).toBeGreaterThan(0);
  });

  it('shows the live trail while the hand moves', () => {
    const state = fixture();
    install(state, 'stroke');
    const { container } = render(<SketchView curves={[]} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    fireEvent.pointerDown(svg, { clientX: 100, clientY: 300, button: 0 });
    fireEvent.pointerMove(svg, { clientX: 200, clientY: 280, button: 0, buttons: 1 });
    expect(container.querySelector('[data-testid="stroke-ghost"]')).toBeTruthy();
    fireEvent.pointerUp(svg, { clientX: 200, clientY: 280, button: 0 });
  });
});

describe('E27 component inspector', () => {
  it('offers the trace entry point', () => {
    const state = fixture();
    render(
      <ComponentInspector
        component={componentOf(state)}
        projectId={state.project.id}
        dispatchCommand={() => true}
        traceSources={[]}
      />
    );
    expect(screen.getByTestId('component-trace')).toBeTruthy();
    expect(screen.getByText('Select a drawn curve to trace it into this outline.')).toBeTruthy();
  });

  it('traces the selected curve into the outline', () => {
    const state = fixture();
    const commands: any[] = [];
    render(
      <ComponentInspector
        component={componentOf(state)}
        projectId={state.project.id}
        dispatchCommand={(command) => {
          commands.push(command);
          return true;
        }}
        traceSources={[
          {
            id: 'crv_1',
            sketchId: 'sk_1',
            kind: 'cubic',
            closed: false,
            points: [],
            lengthMm: 0,
            segment: { type: 'cubic', p0: { x: 0, y: 0 }, p1: { x: 1, y: 0 }, p2: { x: 2, y: 0 }, p3: { x: 3, y: 0 } }
          }
        ]}
      />
    );
    fireEvent.click(screen.getByTestId('trace-curve'));
    expect(commands).toHaveLength(1);
    expect(commands[0].type).toBe('component.trace');
    expect(commands[0].source).toEqual({ kind: 'curve', curveId: 'crv_1' });
  });

  it('offers the picture trace when there is a reference image', () => {
    const state = fixture();
    render(
      <ComponentInspector
        component={componentOf(state)}
        projectId={state.project.id}
        dispatchCommand={() => true}
        traceSources={[]}
        underlay={underlayRecordFor('data:image/png;base64,AAAA', 100, 100)}
      />
    );
    expect(screen.getByTestId('trace-picture')).toBeTruthy();
  });
});
