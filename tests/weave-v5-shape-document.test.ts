import { describe, expect, it } from 'vitest';
import { parseCommandLine } from '../src/app/commandLine';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import type { WeaveObject } from '../src/domain/objects';
import {
  applyOverridePatch,
  buildRecipe,
  emptyOverrides,
  solveRecipe,
  strandKeyMap,
  type WeaveOverrides,
  type WeaveRecipeParams
} from '../src/features/weave/engine/recipe';
import type { ShapeOutline } from '../src/features/weave/engine/geometry/outline';
import { pathSample } from '../src/features/weave/engine/geometry/path3d';

const AT = '2026-12-08T00:00:00.000Z';

const OUTLINE: ShapeOutline = {
  segments: [{ kind: 'arc', center: { x: 0, y: 0 }, radiusMm: 20, startAngleRad: 0, sweepAngleRad: Math.PI * 2 }]
};

const RECTANGLE: ShapeOutline = {
  segments: [
    { kind: 'line', from: { x: -20, y: -15 }, to: { x: 20, y: -15 } },
    { kind: 'line', from: { x: 20, y: -15 }, to: { x: 20, y: 15 } },
    { kind: 'line', from: { x: 20, y: 15 }, to: { x: -20, y: 15 } },
    { kind: 'line', from: { x: -20, y: 15 }, to: { x: -20, y: -15 } }
  ]
};

const PARAMS: WeaveRecipeParams = {
  widthMm: 40,
  heightMm: 30,
  endCount: 3,
  pickCount: 12,
  baseWireMm: 1,
  weaveWireMm: 0.8,
  bendFactor: 2,
  clearanceMm: 0.05,
  tailMm: 4,
  allowBow: true,
  cylinderRadiusMm: null,
  technique: 'shape',
  shapeMode: 'threading',
  outline: OUTLINE
};

function shapeRecipe(params: Partial<WeaveRecipeParams> = {}) {
  return buildRecipe({ kind: 'library', patternId: 'plain' }, { ...PARAMS, ...params });
}

describe('weave — shape in the engine', () => {
  it('solves a bundle of hoops with a weaving wire at every station', () => {
    const solved = solveRecipe(shapeRecipe());
    expect(solved.weave.technique).toBe('shape');
    const base = solved.weave.strands.filter((strand) => strand.role === 'base');
    const weft = solved.weave.strands.filter((strand) => strand.role === 'weft');
    expect(base).toHaveLength(3);
    expect(weft).toHaveLength(12);
    expect(solved.weave.crossings).toHaveLength(36);
    expect(solved.weave.outlineLengthMm).toBeGreaterThan(125);
    expect(solved.weave.stationPitchMm).toBeCloseTo(solved.weave.outlineLengthMm! / 12, 9);
    expect(solved.weave.stations).toHaveLength(12);
    expect(solved.weave.stations!.every((station) => station.enabled)).toBe(true);
  });

  it('switches a station off and closes the gap up again', () => {
    const overrides: WeaveOverrides = applyOverridePatch(emptyOverrides(), {
      kind: 'setStation',
      station: 0,
      enabled: false
    });
    expect(overrides.stationOff).toEqual([0]);
    const solved = solveRecipe(shapeRecipe(), overrides);
    const weft = solved.weave.strands.filter((strand) => strand.role === 'weft');
    expect(weft).toHaveLength(11);
    // The remaining weaving wires divide the outline evenly again.
    expect(solved.weave.stationPitchMm).toBeCloseTo(solved.weave.outlineLengthMm! / 11, 9);
    // The station is still there — it is just bare.
    expect(solved.weave.stations!.filter((station) => !station.enabled)).toHaveLength(1);
  });

  it('numbers the weaving wires by their station, not by their order', () => {
    const overrides = applyOverridePatch(emptyOverrides(), { kind: 'setStation', station: 2, enabled: false });
    const map = strandKeyMap(shapeRecipe(), overrides);
    // The first station is the first weaving wire.
    expect(map.get('weft:0')).toEqual({ role: 'weft', index: 0 });
    // The third station is off, so the fourth one is the third wire.
    expect(map.get('weft:3')).toEqual({ role: 'weft', index: 2 });
    expect(map.get('weft:2')).toBeUndefined();
    // The base wires keep their numbers.
    expect(map.get('base:2')).toEqual({ role: 'base', index: 2 });
  });

  it('puts a loop into a base wire and keeps it after a rebuild', () => {
    const overrides = applyOverridePatch(emptyOverrides(), {
      kind: 'shapeWire',
      op: { end: 1, kind: 'loop', t: 0.25, radiusMm: 2 }
    });
    const solved = solveRecipe(shapeRecipe(), overrides);
    const base = solved.weave.strands.filter((strand) => strand.role === 'base');
    expect(base[1].handShaped).toBe(true);
    expect(base[0].handShaped).toBeUndefined();
    // The loop makes the wire longer than the plain outline.
    expect(base[1].lengthMm).toBeGreaterThan(base[0].lengthMm);
    // A second solve keeps the loop: the op is a delta, not a finished wire.
    const again = solveRecipe(shapeRecipe(), overrides);
    expect(again.weave.strands[1].lengthMm).toBeCloseTo(base[1].lengthMm, 9);
  });

  it('ripples a base wire with a wave', () => {
    const overrides = applyOverridePatch(emptyOverrides(), {
      kind: 'shapeWire',
      op: { end: 0, kind: 'wave', t: 0.5, amplitudeMm: 1.5, spanMm: 20 }
    });
    const solved = solveRecipe(shapeRecipe(), overrides);
    const base = solved.weave.strands.filter((strand) => strand.role === 'base');
    expect(base[0].handShaped).toBe(true);
    expect(base[0].lengthMm).toBeGreaterThan(base[1].lengthMm);
  });

  it('lets the maker replace a base wire with a path of their own', () => {
    const overrides = applyOverridePatch(emptyOverrides(), {
      kind: 'replaceWirePath',
      end: 2,
      path: { elements: [], lengthMm: 0 }
    });
    const solved = solveRecipe(shapeRecipe(), overrides);
    const base = solved.weave.strands.filter((strand) => strand.role === 'base');
    expect(base[2].handShaped).toBe(true);
    expect(base[2].path.elements).toHaveLength(0);
  });

  it('crosses the nested rings when the mode is switched', () => {
    const solved = solveRecipe(shapeRecipe({ shapeMode: 'crossing' }));
    expect(solved.weave.bundleWidthMm).toBeGreaterThan(0);
    const base = solved.weave.strands.filter((strand) => strand.role === 'base');
    // Every ring is further out and higher than the one before it.
    const heights = base.map((strand) => {
      const points = pathSample(strand.path, 40);
      return points.reduce((sum, point) => sum + point.z, 0) / points.length;
    });
    expect(heights[1]).toBeGreaterThan(heights[0]);
    expect(heights[2]).toBeGreaterThan(heights[1]);
  });

  it('refuses a shape without an outline', () => {
    const recipe = buildRecipe({ kind: 'library', patternId: 'plain' }, { ...PARAMS, outline: undefined });
    expect(() => solveRecipe(recipe)).toThrow(/outline/i);
  });
});

describe('weave — shape in the document', () => {
  function shapeProject() {
    let state = createDocument('Shape');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      technique: 'shape',
      weaveId: 'wv_shape',
      featureId: 'feat_shape',
      name: 'Woven shape',
      widthMm: 0,
      heightMm: 0,
      warpCount: 3,
      weftCount: 12,
      wireDiameterMm: 1,
      pattern: 'plain',
      layout: 'outline',
      baseWireMm: 1,
      weaveWireMm: 0.8,
      at: AT
    });
    return state;
  }

  function objectOf(state: ReturnType<typeof shapeProject>, id = 'wv_shape'): WeaveObject {
    const weave = state.project.objects[id];
    if (!weave || weave.type !== 'weave') throw new Error('no weave');
    return weave;
  }

  function convertedPlainShape() {
    let state = createDocument('Converted plain shape');
    state = dispatch(state, {
      type: 'sketch.add',
      projectId: state.project.id,
      sketchId: 'sk_square',
      featureId: 'feat_sk_square',
      name: 'Square source',
      at: AT
    });
    const points = [
      { x: -20, y: -15 },
      { x: 20, y: -15 },
      { x: 20, y: 15 },
      { x: -20, y: 15 }
    ];
    points.forEach((point, index) => {
      state = dispatch(state, {
        type: 'curve.add',
        projectId: state.project.id,
        sketchId: 'sk_square',
        curveId: `crv_square_${index + 1}`,
        kind: 'line',
        closed: false,
        segment: { type: 'line', start: point, end: points[(index + 1) % points.length] },
        at: AT
      });
    });
    state = dispatch(state, {
      type: 'weave.convert',
      projectId: state.project.id,
      sourceSketchId: 'sk_square',
      curveIds: ['crv_square_1', 'crv_square_2', 'crv_square_3', 'crv_square_4'],
      weaveId: 'wv_converted_plain',
      featureId: 'feat_converted_plain',
      sketchId: 'wsk_converted_plain',
      name: 'Converted plain shape',
      warpCount: 3,
      weftCount: 12,
      wireDiameterMm: 1,
      baseWireMm: 1,
      weaveWireMm: 0.8,
      pattern: 'plain',
      layout: 'outline',
      at: AT
    });
    return state;
  }

  it('stores the outline in the recipe and the wires in the object', () => {
    const state = shapeProject();
    const weave = objectOf(state);
    expect(weave.recipe?.params.technique).toBe('shape');
    expect(weave.recipe?.params.outline?.segments.length).toBeGreaterThan(0);
    expect(weave.strands).toHaveLength(15);
    expect(weave.widthMm).toBeGreaterThan(100);
    expect(weave.heightMm).toBeGreaterThan(1);
  });

  it('records the requested plain pattern when converting a drawing', () => {
    const state = convertedPlainShape();
    const weave = objectOf(state, 'wv_converted_plain');
    expect(weave.recipe?.source).toEqual({ kind: 'library', patternId: 'plain' });
    expect(weave.pattern).toBe('plain');
    expect(weave.recipe?.matrix.rows[0]).toBe('UDU');
  });

  it('switches a station off from the document', () => {
    let state = shapeProject();
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_shape',
      patch: { kind: 'setStation', station: 3, enabled: false },
      at: AT
    });
    const weave = objectOf(state);
    expect(weave.overrides?.stationOff).toEqual([3]);
    expect(weave.strands?.filter((strand) => strand.role === 'weft')).toHaveLength(11);
  });

  it('replays a woven shape byte for byte', () => {
    const state = shapeProject();
    const json = serializeDocument(state);
    expect(() => parseDocument(json)).not.toThrow();
    expect(JSON.stringify(parseDocument(json).project)).toBe(JSON.stringify(state.project));
  });

  it('makes a woven shape from the command line', () => {
    const parsed = parseCommandLine(
      'weave technique=shape shape=circle r=20 bases=3 stations=24 base=1 weave=0.8 name="Woven shape"'
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const command = parsed.command as unknown as Record<string, unknown>;
    expect(command.technique).toBe('shape');
    expect(command.warpCount).toBe(3);
    expect(command.weftCount).toBe(24);
    expect(command.baseWireMm).toBe(1);
    expect(command.weaveWireMm).toBe(0.8);
    expect((command.outline as ShapeOutline).segments.length).toBeGreaterThan(0);
  });

  it('switches the mode of a woven shape from the command line', () => {
    const parsed = parseCommandLine('weave param wv_shape mode=crossing stackpitch=3');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const command = parsed.command as unknown as Record<string, Record<string, unknown>>;
    expect(command.changes.shapeMode).toBe('crossing');
    expect(command.changes.stackPitchMm).toBe(3);
  });

  it('turns a station off from the command line', () => {
    const parsed = parseCommandLine('weave edit wv_shape station=4 on=false');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const command = parsed.command as unknown as Record<string, Record<string, unknown>>;
    expect(command.patch.kind).toBe('setStation');
    expect(command.patch.station).toBe(4);
    expect(command.patch.enabled).toBe(false);
  });
});

describe('weave — shape fill counts, sources and overrides in the document', () => {
  it('passes the command source into an outline weave and rejects draft/seed for fill', () => {
    let state = createDocument('Shape source');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      technique: 'shape',
      weaveId: 'wv_outline_seed',
      featureId: 'feat_outline_seed',
      name: 'Outline seeded',
      widthMm: 0,
      heightMm: 0,
      warpCount: 3,
      weftCount: 12,
      wireDiameterMm: 1,
      pattern: 'twill2',
      layout: 'outline',
      shapeMode: 'threading',
      seed: 7,
      outline: OUTLINE,
      at: AT
    });
    const outlined = state.project.objects.wv_outline_seed;
    expect(outlined.type).toBe('weave');
    if (outlined.type !== 'weave') return;
    expect(outlined.recipe?.source).toEqual({ kind: 'random', seed: 7 });

    expect(() => dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      technique: 'shape',
      weaveId: 'wv_fill_seed',
      featureId: 'feat_fill_seed',
      name: 'Fill seeded',
      widthMm: 0,
      heightMm: 0,
      warpCount: 3,
      weftCount: 12,
      wireDiameterMm: 1,
      pattern: 'twill2',
      layout: 'fill',
      shapeMode: 'threading',
      seed: 7,
      outline: OUTLINE,
      at: AT
    })).toThrow(/draft or seed is not supported for a filled shape/);
  });

  it('derives fill counts, keeps them honest through setOverride and resolve, and survives a cell flip', () => {
    let state = createDocument('Filled overrides');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      technique: 'shape',
      weaveId: 'wv_fill_override',
      featureId: 'feat_fill_override',
      name: 'Filled override',
      widthMm: 40,
      heightMm: 30,
      warpCount: 3,
      weftCount: 12,
      wireDiameterMm: 1.2,
      baseWireMm: 1.2,
      weaveWireMm: 1.2,
      nestStepMm: 2,
      pattern: 'twill2',
      layout: 'fill',
      shapeMode: 'threading',
      outline: RECTANGLE,
      at: AT
    });
    const created = state.project.objects.wv_fill_override;
    expect(created.type).toBe('weave');
    if (created.type !== 'weave') return;
    expect(created.recipe?.params.endCount).toBe(15);
    expect(created.recipe?.params.pickCount).toBe(20);
    expect(created.warpCount).toBe(15);
    expect(created.weftCount).toBe(20);
    expect(created.strands).toHaveLength(35);

    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_fill_override',
      patch: { kind: 'flipCell', pick: 0, end: 0, state: 'D' },
      at: AT
    });
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_fill_override',
      patch: {
        kind: 'addPath',
        addition: {
          id: 'add_extra',
          role: 'weft',
          wireDiameterMm: 1.2,
          path: {
            elements: [{ kind: 'line', from: { x: -10, y: 0, z: 0 }, to: { x: 10, y: 0, z: 0 } }],
            lengthMm: 20
          }
        }
      },
      at: AT
    });
    state = dispatch(state, {
      type: 'weave.resolve',
      projectId: state.project.id,
      weaveId: 'wv_fill_override',
      at: AT
    });
    const resolved = state.project.objects.wv_fill_override;
    expect(resolved.type).toBe('weave');
    if (resolved.type !== 'weave') return;
    // The recipe counts, not the strand list (which now includes the addition).
    expect(resolved.recipe?.params.endCount).toBe(15);
    expect(resolved.recipe?.params.pickCount).toBe(20);
    expect(resolved.warpCount).toBe(15);
    expect(resolved.weftCount).toBe(20);
    expect(resolved.strands).toHaveLength(36);
    expect(resolved.crossings['x_wv_fill_override_0_0']?.over).toBe('weft');
  });
});
