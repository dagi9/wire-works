import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { SketchView } from '../src/app/SketchView';
import { CurveInspector } from '../src/app/CurveInspector';
import { ComponentInspector } from '../src/app/ComponentInspector';
import { DesignHealth } from '../src/app/DesignHealth';
import { healthMarkers, severityColour } from '../src/app/healthMarkers';
import { panelsFor, registerPanel } from '../src/app/panels/registry';
import { designHealthPanel } from '../src/app/panels/designHealthPanel';
import { projectComponents } from '../src/app/componentRendering';
import { renderSketch } from '../src/app/sketchGeometry';
import { useAppStore } from '../src/app/store';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';
import { createDocument, dispatch } from '../src/document/store';
import { runMakeability, type CheckFinding } from '../src/domain/makeability';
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

function resetStore() {
  const doc = createDocument('E22 UI');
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

function finding(overrides: Partial<CheckFinding> = {}): CheckFinding {
  return {
    checkId: 'minBendRadius',
    severity: 'warn',
    policySeverity: 'block',
    entityId: 'crv_1',
    entityKind: 'curve',
    title: 'Bend radius too tight',
    message: 'Earring: a Ø0.8 mm bend needs at least 0.80 mm radius',
    measure: 0.3,
    expected: 0.8,
    unit: 'mm',
    confidence: 'Heuristic',
    ...overrides
  };
}

beforeEach(() => cleanup());

describe('E22 design health strip', () => {
  it('says so when the design is healthy', () => {
    render(<DesignHealth findings={[]} />);
    expect(screen.getByTestId('design-health')).toBeTruthy();
    expect(screen.getByText('All clear')).toBeTruthy();
  });

  it('counts the findings of the project', () => {
    render(<DesignHealth findings={[finding(), finding({ checkId: 'wireLengthShortfall', policySeverity: 'warn' })]} />);
    const counts = screen.getByTestId('design-health-counts');
    expect(counts.textContent).toContain('1 would block');
    expect(counts.textContent).toContain('2 warnings');
  });

  it('expands the list of findings on demand', () => {
    render(<DesignHealth findings={[finding()]} />);
    expect(screen.queryByTestId('design-health-list')).toBeNull();
    fireEvent.click(screen.getByTestId('design-health-toggle'));
    expect(screen.getByTestId('design-health-list')).toBeTruthy();
    expect(screen.getAllByTestId('design-health-item')).toHaveLength(1);
  });

  it('hands the clicked finding back to the caller', () => {
    const clicked: CheckFinding[] = [];
    render(<DesignHealth findings={[finding()]} onSelect={(f) => clicked.push(f)} />);
    fireEvent.click(screen.getByTestId('design-health-toggle'));
    fireEvent.click(screen.getByTestId('design-health-item'));
    expect(clicked).toHaveLength(1);
    expect(clicked[0].checkId).toBe('minBendRadius');
  });

  it('registers itself in the sidebar of the panel registry', () => {
    registerPanel(designHealthPanel);
    const sidebar = panelsFor('sidebar').filter((panel) => panel.id === 'design-health');
    expect(sidebar).toHaveLength(1);
    expect(sidebar[0].region).toBe('sidebar');
  });
});

describe('E22 canvas markers', () => {
  it('marks the offending curve with the severity colour', () => {
    resetStore();
    const sketch = {
      type: 'sketch' as const,
      id: 'sk_1',
      name: 'Earring',
      curveIds: ['crv_1'],
      curves: {
        crv_1: {
          id: 'crv_1',
          kind: 'line' as const,
          closed: false,
          segment: { type: 'line' as const, start: { x: -5, y: 0 }, end: { x: 5, y: 0 } }
        }
      },
      confidence: 'Preview' as const
    };
    const curves = renderSketch(sketch);
    const { container } = render(<SketchView curves={curves} findings={[finding()]} canvasSize={SIZE} />);
    const marker = container.querySelector('[data-testid="health-layer"] [data-entity-id="crv_1"]');
    expect(marker).toBeTruthy();
    expect(marker!.getAttribute('data-severity')).toBe('warn');
    expect(marker!.getAttribute('stroke')).toBe(severityColour('warn'));
  });

  it('marks an offending component as well', () => {
    resetStore();
    const components = projectComponents([stone]);
    const { container } = render(
      <SketchView
        curves={[]}
        components={components}
        findings={[finding({ entityId: 'cmp_stone', entityKind: 'component', checkId: 'componentCollision' })]}
        canvasSize={SIZE}
      />
    );
    const marker = container.querySelector('[data-testid="health-layer"] [data-entity-id="cmp_stone"]');
    expect(marker).toBeTruthy();
    expect(marker!.getAttribute('data-finding-id')).toBe('componentCollision');
  });

  it('draws nothing when there is no finding', () => {
    resetStore();
    const { container } = render(<SketchView curves={[]} findings={[]} canvasSize={SIZE} />);
    expect(container.querySelector('[data-testid="health-layer"]')).toBeNull();
  });

  it('keeps one marker per entity, with the most severe finding', () => {
    const markers = healthMarkers([
      finding({ severity: 'warn', checkId: 'minBendRadius' }),
      finding({ severity: 'block', checkId: 'stoneClearance' })
    ]);
    expect(markers).toHaveLength(1);
    expect(markers[0].finding.checkId).toBe('stoneClearance');
  });
});

describe('E22 always-on numbers', () => {
  it('shows the makeability numbers of a curve', () => {
    resetStore();
    const sketch = {
      type: 'sketch' as const,
      id: 'sk_1',
      name: 'Earring',
      curveIds: ['crv_1'],
      curves: {
        crv_1: {
          id: 'crv_1',
          kind: 'arc' as const,
          closed: false,
          segment: {
            type: 'arc' as const,
            center: { x: 0, y: 0 },
            radiusMm: 3,
            startAngleRad: 0,
            sweepAngleRad: Math.PI / 2
          }
        }
      },
      confidence: 'Preview' as const
    };
    const curve = renderSketch(sketch)[0];
    render(<CurveInspector curve={curve} />);
    expect(screen.getByTestId('curve-wire-diameter').textContent).toContain('0.8');
    expect(screen.getByTestId('curve-bend-radius').textContent).toContain('3');
    // Without a material batch the temper is unknown: the shared mechanics layer
    // falls back to the ×3.0 factor and says so with its confidence label.
    expect(screen.getByTestId('curve-min-bend-radius').textContent).toContain('2.4');
    expect(screen.getByTestId('curve-min-bend-radius').textContent).toContain('Unavailable');
    expect(screen.getByTestId('curve-wrap-allowance').textContent).toContain('Heuristic');
  });

  it('shows the size and the clearance of a component', () => {
    resetStore();
    render(
      <ComponentInspector
        component={stone}
        projectId={useAppStore.getState().doc.project.id}
        dispatchCommand={useAppStore.getState().dispatchCommand}
      />
    );
    expect(screen.getByTestId('component-size').textContent).toContain('8.00 × 6.00 × 4.00');
    expect(screen.getByTestId('component-seat-clearance').textContent).toContain('Heuristic');
    expect(screen.getByTestId('component-seat-width').textContent).toContain('10.00');
  });
});

describe('E22 app integration', () => {
  it('finds the problems of the project that is open', () => {
    const state = resetStore();
    const findings = runMakeability(state.project);
    expect(findings).toEqual([]);
    expect(screen.queryByTestId('design-health')).toBeNull();
  });
});
