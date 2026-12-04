import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { SketchView } from '../src/app/SketchView';
import { ComponentInspector } from '../src/app/ComponentInspector';
import { projectComponents } from '../src/app/componentRendering';
import { pickComponent } from '../src/app/canvas/hitTest';
import { applyMarqueeWithComponents } from '../src/app/canvas/selection';
import { useAppStore } from '../src/app/store';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';
import { createDocument, dispatch } from '../src/document/store';
import type { ComponentObject } from '../src/domain/components';

const SIZE = { width: 800, height: 600 };
const AT = '2026-12-05T00:00:00.000Z';

const stone: ComponentObject = {
  type: 'stone',
  id: 'cmp_stone',
  name: 'Amethyst',
  position: { x: 0, y: 0 },
  widthMm: 8,
  heightMm: 6,
  depthMm: 4,
  facetCount: 8,
  settingType: 'wire-wrap',
  confidence: 'Preview'
};

const bead: ComponentObject = {
  type: 'bead',
  id: 'cmp_bead',
  name: 'Amber',
  position: { x: 30, y: 0 },
  outerDiameterMm: 4,
  holeDiameterMm: 1,
  opacity: 0.6,
  confidence: 'Preview'
};

function resetStoreWithComponents() {
  const doc = createDocument('E21 UI');
  let state = doc;
  const projectId = doc.project.id;
  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_stone',
    featureId: 'feat_stone',
    spec: { kind: 'stone', name: 'Amethyst', widthMm: 8, heightMm: 6, depthMm: 4 },
    at: AT
  });
  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_bead',
    featureId: 'feat_bead',
    spec: { kind: 'bead', name: 'Amber', outerDiameterMm: 4, holeDiameterMm: 1 },
    at: AT
  });
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds: [],
      tool: 'select',
      view: { ...DEFAULT_VIEW },
      canvasSize: { ...SIZE },
      activeSketchId: undefined,
      status: 'Ready'
    });
  });
  return state;
}

const pointerDown = (el: Element, props: Record<string, unknown>) =>
  fireEvent.pointerDown(el, { pointerId: 1, isPrimary: true, ...props });
const pointerUp = (el: Element, props: Record<string, unknown>) =>
  fireEvent.pointerUp(el, { pointerId: 1, isPrimary: true, ...props });

beforeEach(() => cleanup());

describe('component canvas rendering', () => {
  it('draws components as ghost shapes under the wire', () => {
    resetStoreWithComponents();
    const components = projectComponents([stone, bead]);
    const { container } = render(<SketchView curves={[]} components={components} canvasSize={SIZE} />);
    const layer = container.querySelector('[data-testid="component-layer"]')!;
    expect(layer.querySelectorAll('g.sketch-component')).toHaveLength(2);
    // Two outer silhouettes (stone girdle, bead) plus two inner details (girdle + bore).
    expect(layer.querySelectorAll('polygon')).toHaveLength(4);
    expect(container.querySelector('[data-component-id="cmp_stone"]')).toBeTruthy();
    expect(container.querySelector('[data-component-kind="bead"]')).toBeTruthy();
  });

  it('selects a component when it is clicked', () => {
    resetStoreWithComponents();
    const components = projectComponents([stone, bead]);
    const { container } = render(<SketchView curves={[]} components={components} canvasSize={SIZE} />);
    const svg = container.querySelector('svg.sketch-svg')!;
    const view = useAppStore.getState().view;
    const screenX = SIZE.width / 2 + (stone.position.x - view.centerX) * view.scale;
    const screenY = SIZE.height / 2 - (stone.position.y - view.centerY) * view.scale;
    pointerDown(svg, { clientX: screenX, clientY: screenY });
    pointerUp(svg, { clientX: screenX, clientY: screenY });
    expect(useAppStore.getState().selectedCurveIds).toEqual(['cmp_stone']);
  });

  it('picks the topmost component under the pointer', () => {
    const components = projectComponents([stone, bead]);
    expect(pickComponent(components, { x: 0, y: 0 }, 1)?.id).toBe('cmp_stone');
    expect(pickComponent(components, { x: 30, y: 0 }, 1)?.id).toBe('cmp_bead');
    expect(pickComponent(components, { x: 100, y: 100 }, 1)).toBeUndefined();
  });

  it('marquees curves and components together', () => {
    const components = projectComponents([stone, bead]);
    const hits = applyMarqueeWithComponents([], [], components, { minX: -10, minY: -10, maxX: 10, maxY: 10 }, false);
    expect(hits).toEqual(['cmp_stone']);
  });
});

describe('component inspector', () => {
  it('shows the selected component and its dimensions', () => {
    resetStoreWithComponents();
    render(
      <ComponentInspector
        component={stone}
        projectId={useAppStore.getState().doc.project.id}
        dispatchCommand={useAppStore.getState().dispatchCommand}
      />
    );
    expect(screen.getByTestId('component-inspector')).toBeTruthy();
    expect((screen.getByLabelText('Width') as HTMLInputElement).value).toBe('8');
    expect((screen.getByLabelText('Height') as HTMLInputElement).value).toBe('6');
    expect(screen.getByText('primitive (no traced outline)')).toBeTruthy();
  });

  it('dispatches a component.update when a dimension changes', () => {
    const state = resetStoreWithComponents();
    render(
      <ComponentInspector
        component={state.project.objects.cmp_stone as ComponentObject}
        projectId={state.project.id}
        dispatchCommand={useAppStore.getState().dispatchCommand}
      />
    );
    const width = screen.getByLabelText('Width');
    fireEvent.change(width, { target: { value: '10' } });
    fireEvent.blur(width);
    const updated = useAppStore.getState().doc.project.objects.cmp_stone as ComponentObject;
    expect(updated.type === 'stone' && updated.widthMm).toBe(10);
    expect(useAppStore.getState().doc.commands.at(-1)?.command.type).toBe('component.update');
  });

  it('rejects an invalid value inline instead of clamping it', () => {
    const state = resetStoreWithComponents();
    render(
      <ComponentInspector
        component={state.project.objects.cmp_bead as ComponentObject}
        projectId={state.project.id}
        dispatchCommand={useAppStore.getState().dispatchCommand}
      />
    );
    const hole = screen.getByLabelText('Hole Ø');
    fireEvent.change(hole, { target: { value: '9' } });
    fireEvent.blur(hole);
    expect(screen.getByText('Hole Ø must be smaller than the outer Ø')).toBeTruthy();
    const unchanged = useAppStore.getState().doc.project.objects.cmp_bead as ComponentObject;
    expect(unchanged.type === 'bead' && unchanged.holeDiameterMm).toBe(1);
  });

  it('deletes a component through the document command log', () => {
    const state = resetStoreWithComponents();
    render(
      <ComponentInspector
        component={state.project.objects.cmp_stone as ComponentObject}
        projectId={state.project.id}
        dispatchCommand={useAppStore.getState().dispatchCommand}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(useAppStore.getState().doc.project.objects.cmp_stone).toBeUndefined();
    expect(useAppStore.getState().doc.commands.at(-1)?.command.type).toBe('component.remove');
  });

  it('duplicates a component with an offset', () => {
    const state = resetStoreWithComponents();
    render(
      <ComponentInspector
        component={state.project.objects.cmp_stone as ComponentObject}
        projectId={state.project.id}
        dispatchCommand={useAppStore.getState().dispatchCommand}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    const objects = Object.values(useAppStore.getState().doc.project.objects).filter(
      (object) => object.type === 'stone'
    );
    expect(objects).toHaveLength(2);
  });
});

describe('component command line in the app', () => {
  it('creates a stone from the command line', () => {
    resetStoreWithComponents();
    act(() => {
      useAppStore.getState().runCommandLine('stone add 8 6 3 Ruby');
    });
    const stones = Object.values(useAppStore.getState().doc.project.objects).filter((object) => object.type === 'stone');
    expect(stones.some((object) => object.name === 'Ruby')).toBe(true);
  });
});
