import { describe, expect, it } from 'vitest';
import {
  beadPassableWireMaxMm,
  componentBoundsMm,
  componentCentreMm,
  componentFootprintMm,
  findingDefaultSizeMm,
  isComponentObject,
  outlinePoints,
  stoneSeatClearanceMm,
  stoneSeatRequiredWidthMm,
  validateComponent,
  validateOutline,
  type BeadObject,
  type ComponentOutlineCurve,
  type ComponentObject,
  type StoneObject
} from '../src/domain/components';
import {
  BEAD_SEEDS,
  JEWELLERY_GAUGE_LABELS,
  RESIN_POUR_DEFAULTS,
  WIRE_GAUGE_DIAMETER_MM,
  WIRE_GAUGE_SPECS
} from '../src/domain/catalogueSeeds';
import { BEND_RADIUS_FACTOR } from '../src/domain/wireMechanics';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { parseCommandLine } from '../src/app/commandLine';

const AT = '2026-12-05T00:00:00.000Z';

function stone(overrides: Partial<StoneObject> = {}): StoneObject {
  return {
    type: 'stone',
    id: 'cmp_stone',
    name: 'Stone',
    position: { x: 0, y: 0 },
    widthMm: 8,
    heightMm: 6,
    depthMm: 4,
    facetCount: 8,
    settingType: 'wire-wrap',
    confidence: 'Preview',
    ...overrides
  };
}

function bead(overrides: Partial<BeadObject> = {}): BeadObject {
  return {
    type: 'bead',
    id: 'cmp_bead',
    name: 'Bead',
    position: { x: 0, y: 0 },
    outerDiameterMm: 4,
    holeDiameterMm: 1,
    opacity: 0.6,
    confidence: 'Preview',
    ...overrides
  };
}

/** Parse a command line and return the command, failing loudly when it does not parse. */
function parsedCommand(text: string): any {
  const parsed = parseCommandLine(text, AT);
  if (!parsed.ok) throw new Error(`Expected "${text}" to parse, got: ${parsed.error}`);
  return parsed.command as any;
}

function closedTriangle(): ComponentOutlineCurve[] {
  return [
    { id: 'o1', segment: { type: 'line', start: { x: -5, y: -5 }, end: { x: 5, y: -5 } } },
    { id: 'o2', segment: { type: 'line', start: { x: 5, y: -5 }, end: { x: 0, y: 5 } } },
    { id: 'o3', segment: { type: 'line', start: { x: 0, y: 5 }, end: { x: -5, y: -5 } } }
  ];
}

describe('component object model', () => {
  it('recognises the four component kinds and rejects everything else', () => {
    expect(isComponentObject(stone())).toBe(true);
    expect(isComponentObject(bead())).toBe(true);
    expect(isComponentObject({ type: 'resin' })).toBe(true);
    expect(isComponentObject({ type: 'finding' })).toBe(true);
    expect(isComponentObject({ type: 'sketch' })).toBe(false);
    expect(isComponentObject(null)).toBe(false);
    expect(isComponentObject('stone')).toBe(false);
  });

  it('derives the primitive footprint of every kind', () => {
    expect(componentFootprintMm(stone())).toEqual({ widthMm: 8, heightMm: 6 });
    expect(componentFootprintMm(bead())).toEqual({ widthMm: 4, heightMm: 4 });
    expect(
      componentFootprintMm({
        type: 'finding',
        id: 'cmp_f',
        name: 'Hook',
        position: { x: 0, y: 0 },
        findingType: 'earring-hook',
        wireDiameterMm: 0.8,
        lengthMm: 20,
        confidence: 'Preview'
      })
    ).toEqual({ widthMm: 20, heightMm: 0.8 });
  });

  it('computes millimetre bounds around the component position', () => {
    const bounds = componentBoundsMm(stone({ position: { x: 10, y: 5 } } as never));
    expect(bounds).toEqual({ minX: 6, minY: 2, maxX: 14, maxY: 8 });
  });

  it('prefers the traced outline over the primitive footprint', () => {
    const withOutline = stone({ outline: { id: 'cmp_outline_1', curves: closedTriangle() } } as never);
    const bounds = componentBoundsMm(withOutline);
    expect(bounds.minX).toBeCloseTo(-5, 6);
    expect(bounds.maxX).toBeCloseTo(5, 6);
    expect(bounds.maxY).toBeCloseTo(5, 6);
    expect(outlinePoints(withOutline.outline!).length).toBeGreaterThan(3);
  });

  it('reports the centre of a component', () => {
    expect(componentCentreMm(stone({ position: { x: 3, y: -2 } } as never))).toEqual({ x: 3, y: -2 });
  });

  it('validates a stone', () => {
    expect(() => validateComponent(stone())).not.toThrow();
    expect(() => validateComponent(stone({ widthMm: 0 } as never))).toThrow(/positive finite/);
    expect(() => validateComponent(stone({ name: '   ' } as never))).toThrow(/name is required/);
    expect(() => validateComponent(stone({ position: { x: Number.NaN, y: 0 } } as never))).toThrow(/finite/);
  });

  it('validates a bead: the bore must be smaller than the bead', () => {
    expect(() => validateComponent(bead())).not.toThrow();
    expect(() => validateComponent(bead({ holeDiameterMm: 4 } as never))).toThrow(/smaller than the bead outer diameter/);
    expect(() => validateComponent(bead({ holeDiameterMm: 6 } as never))).toThrow(/smaller than the bead outer diameter/);
    expect(() => validateComponent(bead({ opacity: 2 } as never))).toThrow(/between 0 and 1/);
  });

  it('validates a resin region', () => {
    const resin: ComponentObject = {
      type: 'resin',
      id: 'cmp_resin',
      name: 'Backdrop',
      position: { x: 0, y: 0 },
      widthMm: 20,
      heightMm: 14,
      depthMm: 3,
      layerCount: 2,
      confidence: 'Preview'
    };
    expect(() => validateComponent(resin)).not.toThrow();
    expect(() => validateComponent({ ...resin, layerCount: 0 })).toThrow(/positive integer/);
    expect(() => validateComponent({ ...resin, depthMm: -1 })).toThrow(/positive finite/);
  });

  it('validates a finding', () => {
    const finding: ComponentObject = {
      type: 'finding',
      id: 'cmp_finding',
      name: 'Jump ring',
      position: { x: 0, y: 0 },
      findingType: 'jump-ring',
      wireDiameterMm: 0.8,
      lengthMm: 5,
      holeDiameterMm: 3.4,
      confidence: 'Preview'
    };
    expect(() => validateComponent(finding)).not.toThrow();
    expect(() => validateComponent({ ...finding, findingType: 'sparkle' as never })).toThrow(/Unsupported finding type/);
    expect(() => validateComponent({ ...finding, holeDiameterMm: 6 })).toThrow(/smaller than the finding length/);
  });
});

describe('component outlines', () => {
  it('requires at least three curves', () => {
    expect(() => validateOutline(closedTriangle().slice(0, 2))).toThrow(/at least 3 curves/);
  });

  it('rejects an outline that does not close', () => {
    const open = closedTriangle();
    open[2] = { id: 'o3', segment: { type: 'line', start: { x: 0, y: 5 }, end: { x: 0, y: 0 } } };
    expect(() => validateOutline(open)).toThrow(/closed loop/);
  });

  it('accepts a closed loop', () => {
    expect(() => validateOutline(closedTriangle())).not.toThrow();
  });

  it('rejects duplicate curve ids', () => {
    const duplicate = closedTriangle();
    duplicate[2] = { ...duplicate[2], id: 'o1' };
    expect(() => validateOutline(duplicate)).toThrow(/Duplicate component outline curve id/);
  });
});

describe('component helpers', () => {
  it('computes the stone seat clearance from the seat wire', () => {
    expect(stoneSeatClearanceMm(stone(), 0.8)).toBeCloseTo(1.0, 9);
    expect(stoneSeatClearanceMm(stone(), 0.8, 0.5)).toBeCloseTo(1.3, 9);
    expect(() => stoneSeatClearanceMm(stone(), 0)).toThrow(/positive finite/);
  });

  it('computes the width a stone seat needs', () => {
    expect(stoneSeatRequiredWidthMm(stone(), 0.8)).toBeCloseTo(10, 9);
  });

  it('computes the largest wire that passes through a bead bore', () => {
    expect(beadPassableWireMaxMm(1)).toBeCloseTo(0.9, 9);
    expect(beadPassableWireMaxMm(1, 0.2)).toBeCloseTo(0.8, 9);
    expect(beadPassableWireMaxMm(0.05)).toBe(0);
    expect(() => beadPassableWireMaxMm(0)).toThrow(/positive finite/);
  });

  it('offers catalogue defaults for every finding type', () => {
    for (const type of ['earring-hook', 'jump-ring', 'head-pin', 'eye-pin', 'clasp', 'bail', 'connector'] as const) {
      const size = findingDefaultSizeMm(type);
      expect(size.lengthMm).toBeGreaterThan(0);
      expect(size.wireDiameterMm).toBeGreaterThan(0);
    }
    const jumpRing = findingDefaultSizeMm('jump-ring');
    expect(jumpRing.holeDiameterMm).toBeCloseTo(jumpRing.lengthMm - 2 * jumpRing.wireDiameterMm, 9);
  });
});

describe('component commands', () => {
  it('creates a stone object and a matching feature', () => {
    let state = createDocument('Components');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'stone', name: 'Amethyst', widthMm: 8, heightMm: 6, depthMm: 4 },
      at: AT
    });
    const componentId = state.project.objectIds[0];
    expect(componentId).toMatch(/^cmp_/);
    const component = state.project.objects[componentId] as ComponentObject;
    expect(component.type).toBe('stone');
    expect(component.name).toBe('Amethyst');
    expect(component.type === 'stone' && component.facetCount).toBe(1);
    expect(component.type === 'stone' && component.settingType).toBe('wire-wrap');
    const feature = Object.values(state.project.features)[0];
    expect(feature.kind).toBe('stone');
    expect(feature.objectId).toBe(componentId);
    expect(feature.confidence).toBe('Preview');
  });

  it('creates beads, resin regions and findings', () => {
    let state = createDocument('Components');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'bead', name: 'Amber', outerDiameterMm: 4, holeDiameterMm: 1 },
      at: AT
    });
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'resin', name: 'Backdrop', widthMm: 20, heightMm: 14, depthMm: 3 },
      at: AT
    });
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'finding', name: 'Hook', findingType: 'earring-hook', wireDiameterMm: 0.8, lengthMm: 20 },
      at: AT
    });
    const kinds = state.project.objectIds.map((id) => state.project.objects[id].type);
    expect(kinds).toEqual(['bead', 'resin', 'finding']);
    expect(Object.values(state.project.features).map((f) => f.kind)).toEqual(['bead', 'resin', 'finding']);
  });

  it('seeds deterministic ids so a replay reproduces the project exactly', () => {
    let state = createDocument('Components');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'stone', name: 'Amethyst', widthMm: 8, heightMm: 6, depthMm: 4 },
      at: AT
    });
    const command = state.commands[0].command as any;
    expect(command.componentId).toBe(`cmp_${projectId}_1`);
    expect(command.featureId).toBe(`feat_${projectId}_1`);
    const reopened = parseDocument(serializeDocument(state));
    expect(reopened.project).toEqual(state.project);
  });

  it('rejects a duplicate component id', () => {
    let state = createDocument('Components');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      componentId: 'cmp_fixed',
      spec: { kind: 'stone', name: 'A', widthMm: 8, heightMm: 6, depthMm: 4 },
      at: AT
    });
    expect(() =>
      dispatch(state, {
        type: 'component.add',
        projectId,
        componentId: 'cmp_fixed',
        spec: { kind: 'stone', name: 'B', widthMm: 8, heightMm: 6, depthMm: 4 },
        at: AT
      })
    ).toThrow(/Object id already exists/);
  });

  it('rejects invalid dimensions with an explicit message', () => {
    const state = createDocument('Components');
    expect(() =>
      dispatch(state, {
        type: 'component.add',
        projectId: state.project.id,
        spec: { kind: 'stone', name: 'Bad', widthMm: 0, heightMm: 6, depthMm: 4 },
        at: AT
      })
    ).toThrow(/Stone width must be a positive finite number/);
  });

  it('updates a dimension and keeps the feature name in sync', () => {
    let state = createDocument('Components');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'bead', name: 'Amber', outerDiameterMm: 4, holeDiameterMm: 1 },
      at: AT
    });
    const componentId = state.project.objectIds[0];
    state = dispatch(state, {
      type: 'component.update',
      projectId,
      componentId,
      changes: { kind: 'bead', name: 'Amber large', holeDiameterMm: 1.2 },
      at: AT
    });
    const component = state.project.objects[componentId] as ComponentObject;
    expect(component.type === 'bead' && component.holeDiameterMm).toBe(1.2);
    expect(component.name).toBe('Amber large');
    expect(Object.values(state.project.features)[0].name).toBe('Amber large');
  });

  it('rejects an update whose kind does not match the component', () => {
    let state = createDocument('Components');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'stone', name: 'A', widthMm: 8, heightMm: 6, depthMm: 4 },
      at: AT
    });
    const componentId = state.project.objectIds[0];
    expect(() =>
      dispatch(state, {
        type: 'component.update',
        projectId,
        componentId,
        changes: { kind: 'bead', holeDiameterMm: 1 },
        at: AT
      })
    ).toThrow(/is a stone, not a bead/);
  });

  it('rejects an update that would break the makeability rules', () => {
    let state = createDocument('Components');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'bead', name: 'Amber', outerDiameterMm: 4, holeDiameterMm: 1 },
      at: AT
    });
    const componentId = state.project.objectIds[0];
    expect(() =>
      dispatch(state, {
        type: 'component.update',
        projectId,
        componentId,
        changes: { kind: 'bead', holeDiameterMm: 5 },
        at: AT
      })
    ).toThrow(/smaller than the bead outer diameter/);
  });

  it('removes a component and its feature', () => {
    let state = createDocument('Components');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'stone', name: 'A', widthMm: 8, heightMm: 6, depthMm: 4 },
      at: AT
    });
    const componentId = state.project.objectIds[0];
    state = dispatch(state, { type: 'component.remove', projectId, componentId, at: AT });
    expect(state.project.objects[componentId]).toBeUndefined();
    expect(state.project.objectIds).toHaveLength(0);
    expect(state.project.featureIds).toHaveLength(0);
    expect(Object.keys(state.project.features)).toHaveLength(0);
  });

  it('sets a traced outline and lets it drive the bounds', () => {
    let state = createDocument('Components');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'stone', name: 'A', widthMm: 8, heightMm: 6, depthMm: 4 },
      at: AT
    });
    const componentId = state.project.objectIds[0];
    state = dispatch(state, {
      type: 'component.setOutline',
      projectId,
      componentId,
      curves: closedTriangle(),
      at: AT
    });
    const component = state.project.objects[componentId] as ComponentObject;
    expect(component.outline?.id).toBe(`cmp_outline_${projectId}_2`);
    expect(component.outline?.curves).toHaveLength(3);
    const bounds = componentBoundsMm(component);
    expect(bounds.maxX).toBeCloseTo(5, 6);
  });

  it('rejects an outline that is not a closed loop', () => {
    let state = createDocument('Components');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'stone', name: 'A', widthMm: 8, heightMm: 6, depthMm: 4 },
      at: AT
    });
    const componentId = state.project.objectIds[0];
    const open = closedTriangle();
    open[2] = { id: 'o3', segment: { type: 'line', start: { x: 0, y: 5 }, end: { x: 0, y: 0 } } };
    expect(() =>
      dispatch(state, { type: 'component.setOutline', projectId, componentId, curves: open, at: AT })
    ).toThrow(/closed loop/);
  });

  it('replays a component document byte-identically after save and reopen', () => {
    let state = createDocument('Components');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      spec: { kind: 'stone', name: 'A', widthMm: 8, heightMm: 6, depthMm: 4 },
      at: AT
    });
    const componentId = state.project.objectIds[0];
    state = dispatch(state, {
      type: 'component.setOutline',
      projectId,
      componentId,
      curves: closedTriangle(),
      at: AT
    });
    state = dispatch(state, {
      type: 'component.update',
      projectId,
      componentId,
      changes: { kind: 'stone', name: 'A cut' },
      at: AT
    });
    const reopened = parseDocument(serializeDocument(state));
    expect(reopened.project).toEqual(state.project);
    expect(JSON.stringify(reopened.project)).toBe(JSON.stringify(state.project));
  });
});

describe('catalogue seeds', () => {
  it('keeps the gauge table monotonic: thicker gauge, smaller diameter', () => {
    for (let i = 1; i < WIRE_GAUGE_SPECS.length; i++) {
      const previous = WIRE_GAUGE_SPECS[i - 1];
      const current = WIRE_GAUGE_SPECS[i];
      expect(current.diameterMm).toBeLessThan(previous.diameterMm);
    }
  });

  it('derives the minimum bend radius per temper from the shared factors', () => {
    const spec = WIRE_GAUGE_SPECS.find((g) => g.gauge === '20')!;
    expect(spec.diameterMm).toBeCloseTo(0.81, 6);
    expect(spec.minBendRadiusMm['dead-soft']).toBeCloseTo(spec.diameterMm * BEND_RADIUS_FACTOR['dead-soft'], 9);
    expect(spec.minBendRadiusMm['half-hard']).toBeCloseTo(spec.diameterMm * BEND_RADIUS_FACTOR['half-hard'], 9);
    expect(spec.minBendRadiusMm['full-hard']).toBeCloseTo(spec.diameterMm * BEND_RADIUS_FACTOR['full-hard'], 9);
  });

  it('exposes the jewellery gauge range used by the catalogue', () => {
    for (const gauge of JEWELLERY_GAUGE_LABELS) {
      expect(WIRE_GAUGE_DIAMETER_MM[gauge]).toBeGreaterThan(0);
    }
    expect(JEWELLERY_GAUGE_LABELS).toContain('20');
  });

  it('gives every bead seed a bore smaller than the bead', () => {
    for (const seed of BEAD_SEEDS) {
      expect(seed.holeDiameterMm).toBeGreaterThan(0);
      expect(seed.holeDiameterMm).toBeLessThan(seed.outerDiameterMm);
      expect(seed.opacity).toBeGreaterThanOrEqual(0);
      expect(seed.opacity).toBeLessThanOrEqual(1);
    }
  });

  it('keeps every bead bore passable for at least 0.3 mm wire', () => {
    for (const seed of BEAD_SEEDS) {
      expect(beadPassableWireMaxMm(seed.holeDiameterMm)).toBeGreaterThanOrEqual(0.3);
    }
  });

  it('keeps the common bores passable for 0.8 mm wire', () => {
    for (const seed of BEAD_SEEDS) {
      if (seed.holeDiameterMm < 0.9) continue;
      expect(beadPassableWireMaxMm(seed.holeDiameterMm)).toBeGreaterThanOrEqual(0.8);
    }
    // The 2 mm spacer is a thin-wire part: its 0.6 mm bore only passes 0.5 mm wire.
    const spacer = BEAD_SEEDS.find((seed) => seed.id === 'bead-2mm-spacer')!;
    expect(beadPassableWireMaxMm(spacer.holeDiameterMm)).toBeCloseTo(0.5, 9);
  });

  it('keeps the resin defaults inside the pour limits', () => {
    expect(RESIN_POUR_DEFAULTS.defaultDepthMm).toBeLessThanOrEqual(RESIN_POUR_DEFAULTS.maxDepthMm);
    expect(RESIN_POUR_DEFAULTS.defaultDepthMm / RESIN_POUR_DEFAULTS.defaultLayerCount).toBeGreaterThanOrEqual(
      RESIN_POUR_DEFAULTS.minLayerThicknessMm
    );
    expect(RESIN_POUR_DEFAULTS.shrinkageFactor).toBeGreaterThan(0);
  });
});

describe('component command line', () => {
  it('parses stone add', () => {
    const spec = parsedCommand('stone add 8 6 3 Amethyst').spec;
    expect(spec.kind).toBe('stone');
    expect(spec.widthMm).toBe(8);
    expect(spec.name).toBe('Amethyst');
  });

  it('parses bead add with an optional position', () => {
    const spec = parsedCommand('bead add 4 1 Amber x=10 y=-5').spec;
    expect(spec.kind).toBe('bead');
    expect(spec.position).toEqual({ x: 10, y: -5 });
  });

  it('parses resin add', () => {
    expect(parsedCommand('resin add 20 14 3 Backdrop').spec.kind).toBe('resin');
  });

  it('parses finding add and uses catalogue defaults', () => {
    const spec = parsedCommand('finding add jump-ring').spec;
    expect(spec.kind).toBe('finding');
    expect(spec.findingType).toBe('jump-ring');
    expect(spec.lengthMm).toBeCloseTo(findingDefaultSizeMm('jump-ring').lengthMm, 9);
  });

  it('explains an unknown finding type', () => {
    const parsed = parseCommandLine('finding add sparkle 5 0.8', AT);
    expect(parsed.ok).toBe(false);
    expect((parsed as { error: string }).error).toMatch(/Unknown finding type: sparkle/);
    expect((parsed as { error: string }).error).toMatch(/earring-hook/);
  });

  it('explains a wrong number of arguments', () => {
    const parsed = parseCommandLine('stone add 8 6', AT);
    expect(parsed.ok).toBe(false);
    expect((parsed as { error: string }).error).toMatch(/expects 3 numbers/);
  });

  it('parses component remove', () => {
    const command = parsedCommand('component remove cmp_1');
    expect(command.type).toBe('component.remove');
    expect(command.componentId).toBe('cmp_1');
  });
});
