import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument, type DocumentState } from '../src/document/store';
import {
  BEAD_HOLE_GAUGE_RULES,
  LIBRARY_BEAD_SEEDS,
  LIBRARY_FINDING_SEEDS,
  LIBRARY_GAUGE_SEEDS,
  builtinLibraryEntries,
  componentParams,
  componentSpecFromEntry,
  gaugeFitsHole,
  libraryEntryMatches,
  libraryTags,
  maxGaugeForHoleMm,
  recipeParams,
  recipeTimeMin,
  validateLibraryEntry,
  workshopGaugeForHoleMm,
  type LibraryEntry
} from '../src/domain/library';
import {
  RECIPES,
  RESIN_TYPE_SEEDS,
  buildRecipe,
  calculateCureSchedule,
  calculateMeniscusHeightMm,
  circleArcs,
  recipeById,
  recipesByTag
} from '../src/domain/recipes';
import { WIRE_GAUGE_DIAMETER_MM, WIRE_GAUGE_SPECS } from '../src/domain/catalogueSeeds';
import { LIBRARY_KEY, LibraryStorage, parseLibrary, serializeLibrary } from '../src/platform/libraryStorage';
import { parseCommandLine } from '../src/app/commandLine';
import { isGroupObject } from '../src/domain/groups';
import { isComponentObject } from '../src/domain/components';
import { runMakeability } from '../src/domain/makeability';

/**
 * E26 — the component library and the technique toolbox.
 *
 * The tests cover the model and the seeds (T1, T2), the techniques (T3), the
 * commands (T4), the persistence (T5) and the command line (T4/T5). The panel
 * has its own file (e26-library-ui.test.tsx).
 */

const AT = '2026-12-05T00:00:00.000Z';

const PROJECT = 'E26 library';

/** A key-value storage that keeps the values in memory. */
function memoryStorage(): { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void; removeItem: (key: string) => void; data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    }
  };
}

describe('E26 — the library model and the seeds', () => {
  it('keeps the gauge diameters monotonic: a lower gauge is a thicker wire', () => {
    const ordered = [...WIRE_GAUGE_SPECS].sort((a, b) => Number(a.gauge) - Number(b.gauge));
    for (let i = 1; i < ordered.length; i += 1) {
      expect(ordered[i].diameterMm).toBeLessThan(ordered[i - 1].diameterMm);
    }
  });

  it('offers the gauges of Appendix G with their typical use', () => {
    const gauges = LIBRARY_GAUGE_SEEDS.map((seed) => seed.gauge);
    expect(gauges).toContain('28');
    expect(gauges).toContain('20');
    expect(gauges).toContain('12');
    for (const seed of LIBRARY_GAUGE_SEEDS) {
      expect(seed.diameterMm).toBeCloseTo(WIRE_GAUGE_DIAMETER_MM[seed.gauge], 6);
      expect(seed.use.length).toBeGreaterThan(0);
    }
  });

  it('keeps every bead bore smaller than the bead', () => {
    for (const bead of LIBRARY_BEAD_SEEDS) {
      expect(bead.holeDiameterMm).toBeGreaterThan(0);
      expect(bead.holeDiameterMm).toBeLessThan(bead.outerDiameterMm);
    }
  });

  it('keeps every finding inside its own gauge rule', () => {
    for (const finding of LIBRARY_FINDING_SEEDS) {
      expect(finding.wireDiameterMm).toBeCloseTo(WIRE_GAUGE_DIAMETER_MM[finding.gauge], 6);
      if (finding.holeDiameterMm !== undefined) {
        expect(finding.holeDiameterMm).toBeGreaterThan(0);
      }
    }
  });

  it('sells jump rings in 10–18 g only', () => {
    const rings = LIBRARY_FINDING_SEEDS.filter((finding) => finding.findingType === 'jump-ring');
    expect(rings.length).toBeGreaterThan(0);
    for (const ring of rings) {
      expect(Number(ring.gauge)).toBeGreaterThanOrEqual(10);
      expect(Number(ring.gauge)).toBeLessThanOrEqual(18);
    }
  });

  it('gives a jump ring the bore its outer diameter implies', () => {
    const ring = LIBRARY_FINDING_SEEDS.find((finding) => finding.findingType === 'jump-ring');
    expect(ring).toBeDefined();
    const hole = ring!.holeDiameterMm!;
    expect(hole).toBeCloseTo(ring!.lengthMm - 2 * ring!.wireDiameterMm, 6);
  });

  it('answers the bead-hole rule of Appendix G', () => {
    for (const rule of BEAD_HOLE_GAUGE_RULES) {
      // The rule of the workshop is reproduced by the seeded table.
      expect(workshopGaugeForHoleMm(rule.holeMm)).toBe(rule.gaugeLimit);
      // The exact answer measures the wire and always fits.
      const safe = maxGaugeForHoleMm(rule.holeMm);
      expect(gaugeFitsHole(safe, rule.holeMm)).toBe(true);
    }
  });

  it('knows the one tight row of the workshop rule', () => {
    // A 0.8 mm bore and a 20 g wire (0.81 mm) do not quite fit: the rule is a
    // rule of thumb, the app measures the wire and says 22 g.
    expect(gaugeFitsHole('20', 0.8)).toBe(false);
    expect(maxGaugeForHoleMm(0.8)).toBe('22');
  });

  it('never lets a wire through a bore that is too small', () => {
    expect(gaugeFitsHole('20', 0.8)).toBe(false);
    expect(gaugeFitsHole('28', 0.8)).toBe(true);
    expect(maxGaugeForHoleMm(0.3)).toBe('28');
    expect(gaugeFitsHole(maxGaugeForHoleMm(0.3), 0.3)).toBe(false);
  });

  it('validates an entry and refuses an incomplete one', () => {
    const entry: LibraryEntry = {
      id: 'lib_test',
      kind: 'stone',
      name: 'Test stone',
      tags: ['test'],
      params: { widthMm: 8 },
      source: 'user',
      componentKind: 'stone'
    };
    expect(() => validateLibraryEntry(entry)).not.toThrow();
    expect(() => validateLibraryEntry({ ...entry, name: '  ' })).toThrow(/name/);
    expect(() => validateLibraryEntry({ ...entry, kind: 'cable' as never })).toThrow(/kind/);
    expect(() => validateLibraryEntry({ ...entry, componentKind: undefined })).toThrow(/component kind/);
  });

  it('turns an entry back into a live component spec', () => {
    const entry: LibraryEntry = {
      id: 'lib_bead',
      kind: 'bead',
      name: 'Amber',
      tags: ['bead'],
      params: { outerDiameterMm: 8, holeDiameterMm: 1.2, material: 'amber' },
      source: 'user',
      componentKind: 'bead'
    };
    const spec = componentSpecFromEntry(entry, { outerDiameterMm: 10 }, { x: 3, y: 4 });
    expect(spec.kind).toBe('bead');
    if (spec.kind !== 'bead') throw new Error('expected a bead');
    expect(spec.outerDiameterMm).toBe(10);
    expect(spec.holeDiameterMm).toBe(1.2);
    expect(spec.position).toEqual({ x: 3, y: 4 });
  });

  it('reads the parameters of a component back into an entry', () => {
    const params = componentParams({
      type: 'stone',
      name: 'Amethyst',
      widthMm: 9,
      heightMm: 7,
      depthMm: 5,
      facetCount: 8,
      settingType: 'bezel'
    });
    expect(params.widthMm).toBe(9);
    expect(params.settingType).toBe('bezel');
  });

  it('searches the library by name, tag and parameter', () => {
    const entries = builtinLibraryEntries();
    expect(libraryEntryMatches(entries[0], entries[0].name.slice(0, 4))).toBe(true);
    expect(libraryEntryMatches(entries[0], 'zzz-not-there')).toBe(false);
    expect(libraryTags(entries).length).toBeGreaterThan(0);
  });
});

describe('E26 — the technique toolbox', () => {
  it('carries the twelve techniques of the roadmap', () => {
    expect(RECIPES.length).toBe(12);
    const names = RECIPES.map((recipe) => recipe.name);
    expect(names).toContain('Bezel stone');
    expect(names).toContain('Prong stone');
    expect(names).toContain('Wrapped stone');
    expect(names).toContain('Bail for a bead');
    expect(names).toContain('Bead on a head pin');
    expect(names).toContain('Eye pin loop');
    expect(names).toContain('Jump ring');
    expect(names).toContain('Coil');
    expect(names).toContain('Spiral');
    expect(names).toContain('Ear wire and jump ring');
    expect(names).toContain('Cuff');
    expect(names).toContain('Finger ring');
  });

  it('gives every technique steps, materials and a confidence', () => {
    for (const recipe of RECIPES) {
      expect(recipe.steps.length).toBeGreaterThan(0);
      expect(recipe.description.length).toBeGreaterThan(0);
      expect(recipe.confidence).toBe('Heuristic');
      expect(recipeTimeMin(recipe)).toBeGreaterThan(0);
      for (const step of recipe.steps) {
        expect(step.title.length).toBeGreaterThan(0);
        expect(step.description.length).toBeGreaterThan(0);
      }
    }
  });

  it('fills the numbers of a technique and refuses the ones it does not know', () => {
    const recipe = recipeById('rcp_bezel_stone')!;
    const params = recipeParams(recipe, { stoneWidthMm: 10 });
    expect(params.stoneWidthMm).toBe(10);
    expect(params.stoneHeightMm).toBe(6);
    expect(() => recipeParams(recipe, { nonsense: 1 })).toThrow(/Unknown recipe parameter/);
    expect(() => recipeParams(recipe, { stoneWidthMm: -5 })).toThrow(/at least/);
  });

  it('builds real components, real wire paths and real relations', () => {
    for (const recipe of RECIPES) {
      const instance = buildRecipe(recipe, recipeParams(recipe));
      // Every technique puts real content into the document: parts the maker
      // buys, wire the maker forms, or both.
      expect(instance.components.length + instance.paths.length).toBeGreaterThan(0);
      expect(instance.groupName.length).toBeGreaterThan(0);
      for (const path of instance.paths) {
        expect(path.segments.length).toBeGreaterThan(0);
        expect(path.wireDiameterMm).toBeGreaterThan(0);
      }
      for (const relation of instance.relations) {
        expect(relation.type).toBe('wrapAround');
        expect(instance.components.some((component) => component.id === relation.driver)).toBe(true);
        expect(instance.paths.some((path) => path.id === relation.target)).toBe(true);
      }
    }
  });

  it('makes a wrap frame that clears the stone it wraps', () => {
    const recipe = recipeById('rcp_bezel_stone')!;
    const instance = buildRecipe(recipe, recipeParams(recipe, { stoneWidthMm: 8, wireDiameterMm: 0.8, clearanceMm: 0.2 }));
    const stone = instance.components[0].spec;
    const frame = instance.paths[0];
    expect(stone.kind).toBe('stone');
    if (stone.kind !== 'stone') throw new Error('expected a stone');
    const xs = frame.segments.flatMap((segment) =>
      segment.type === 'line' ? [segment.start.x, segment.end.x] : []
    );
    // The frame stands further out than the plain gap: the corner of the frame
    // is a bend, and a bend of the wire needs room the plain gap does not have.
    const width = Math.max(...xs) - Math.min(...xs);
    expect(width).toBeGreaterThan(8 + 2 * (0.4 + 0.2));
    expect(width).toBeLessThan(8 + 2 * (0.4 + 0.2) + 4);
  });

  it('gives the corners of a frame a bend the wire can hold', () => {
    const recipe = recipeById('rcp_bezel_stone')!;
    const instance = buildRecipe(recipe, recipeParams(recipe, { stoneWidthMm: 8, wireDiameterMm: 0.8 }));
    const relation = instance.relations[0];
    // The temper of the wire is unknown in a recipe: the conservative factor
    // (3 × wire Ø) is the one the makeability engine uses without a batch.
    expect(relation.cornerRadiusMm).toBeCloseTo(3 * 0.8, 6);
  });

  it('keeps the wire of a prong outside the stone it holds', () => {
    const recipe = recipeById('rcp_prong_stone')!;
    const instance = buildRecipe(recipe, recipeParams(recipe, { stoneWidthMm: 8, stoneHeightMm: 6, wireDiameterMm: 0.6 }));
    const stone = instance.components[0].spec;
    if (stone.kind !== 'stone') throw new Error('expected a stone');
    for (const prong of instance.paths) {
      for (const segment of prong.segments) {
        if (segment.type !== 'line') throw new Error('expected a straight prong');
        // Every prong stands beside the stone, never inside it.
        expect(Math.abs(segment.start.x)).toBeGreaterThan(stone.widthMm / 2);
        expect(Math.abs(segment.end.x)).toBeGreaterThan(stone.widthMm / 2);
      }
    }
  });

  it('draws a ring as one closed circle', () => {
    const segments = circleArcs({ x: 0, y: 0 }, 5);
    expect(segments.length).toBe(1);
    expect(segments[0].type).toBe('arc');
    if (segments[0].type !== 'arc') throw new Error('expected an arc');
    expect(Math.abs(segments[0].sweepAngleRad)).toBeCloseTo(2 * Math.PI, 6);
  });

  it('finds the techniques by their tag', () => {
    expect(recipesByTag('bead').length).toBeGreaterThanOrEqual(2);
    expect(recipesByTag('jump-ring').length).toBeGreaterThanOrEqual(1);
  });

  it('carries the resin recipe of the prototype', () => {
    expect(RESIN_TYPE_SEEDS.length).toBe(4);
    const epoxy = RESIN_TYPE_SEEDS.find((resin) => resin.id === 'epoxy-coat')!;
    expect(epoxy.worksWithCopper).toBe(true);
    expect(epoxy.cureDepthMm).toBe(1.5);
  });

  it('computes the meniscus of a resin in a round cavity', () => {
    const height = calculateMeniscusHeightMm(31.4);
    expect(height).toBeGreaterThan(0);
    expect(height).toBeLessThan(1);
    expect(() => calculateMeniscusHeightMm(0)).toThrow();
  });

  it('splits a deep pour into layers the lamp can cure', () => {
    const schedule = calculateCureSchedule(6, 2);
    expect(schedule.length).toBeGreaterThan(1);
    for (const step of schedule) {
      expect(step.thicknessMm).toBeLessThanOrEqual(2);
      expect(step.uvTimeSec).toBeGreaterThan(0);
    }
    const shallow = calculateCureSchedule(1, 2.5);
    expect(shallow.length).toBe(1);
  });
});

describe('E26 — the commands', () => {
  it('saves a part as a library entry', () => {
    let state = createDocument(PROJECT);
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'library.add',
      projectId,
      libraryId: 'lib_mine',
      kind: 'stone',
      name: 'My stone',
      tags: ['mine'],
      params: { widthMm: 10, heightMm: 8, depthMm: 5 },
      componentKind: 'stone',
      at: AT
    });
    const entry = state.project.library.lib_mine;
    expect(entry).toBeDefined();
    expect(entry.name).toBe('My stone');
    expect(entry.source).toBe('user');
    expect(entry.params.widthMm).toBe(10);
  });

  it('refuses two entries with the same id', () => {
    let state = createDocument(PROJECT);
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'library.add', projectId, libraryId: 'lib_one', kind: 'bead', name: 'A',
      params: { outerDiameterMm: 4, holeDiameterMm: 1 }, componentKind: 'bead', at: AT
    });
    expect(() =>
      dispatch(state, {
        type: 'library.add', projectId, libraryId: 'lib_one', kind: 'bead', name: 'B',
        params: { outerDiameterMm: 4, holeDiameterMm: 1 }, componentKind: 'bead', at: AT
      })
    ).toThrow(/already exists/);
  });

  it('removes an entry again', () => {
    let state = createDocument(PROJECT);
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'library.add', projectId, libraryId: 'lib_one', kind: 'bead', name: 'A',
      params: { outerDiameterMm: 4, holeDiameterMm: 1 }, componentKind: 'bead', at: AT
    });
    state = dispatch(state, { type: 'library.remove', projectId, libraryId: 'lib_one', at: AT });
    expect(state.project.library.lib_one).toBeUndefined();
    expect(() => dispatch(state, { type: 'library.remove', projectId, libraryId: 'lib_one', at: AT })).toThrow(
      /Unknown library entry/
    );
  });

  it('inserts a technique as real content', () => {
    let state = createDocument(PROJECT);
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'recipe.insert',
      projectId,
      recipeId: 'rcp_bezel_stone',
      params: { stoneWidthMm: 8, stoneHeightMm: 6 },
      position: { x: 10, y: 20 },
      at: AT
    });
    const objects = Object.values(state.project.objects);
    const stone = objects.find((object) => object.type === 'stone');
    expect(stone).toBeDefined();
    if (!stone || stone.type !== 'stone') throw new Error('expected a stone');
    expect(stone.position).toEqual({ x: 10, y: 20 });
    expect(stone.widthMm).toBe(8);
    const group = objects.find((object) => isGroupObject(object));
    expect(group).toBeDefined();
    if (!group || !isGroupObject(group)) throw new Error('expected a group');
    expect(group.name).toBe('bezel stone');
    expect(group.memberIds.length).toBeGreaterThan(1);
  });

  it('keeps the wire of a wrap on the stone', () => {
    let state = createDocument(PROJECT);
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'recipe.insert', projectId, recipeId: 'rcp_wrap_stone', at: AT
    });
    const relations = Object.values(state.project.relations);
    expect(relations.length).toBe(1);
    const relation = relations[0];
    expect(relation.type).toBe('wrapAround');
    if (relation.type !== 'wrapAround') throw new Error('expected a wrap');
    expect(relation.generatedCurveIds?.length).toBeGreaterThan(1);
  });

  it('leaves the inserted technique editable', () => {
    let state = createDocument(PROJECT);
    const projectId = state.project.id;
    state = dispatch(state, { type: 'recipe.insert', projectId, recipeId: 'rcp_jump_ring', at: AT });
    const sketch = Object.values(state.project.objects).find((object) => object.type === 'sketch');
    expect(sketch).toBeDefined();
    if (!sketch || sketch.type !== 'sketch') throw new Error('expected a sketch');
    const curveId = sketch.curveIds[0];
    state = dispatch(state, {
      type: 'curve.setSegments',
      projectId,
      sketchId: sketch.id,
      segments: [
        {
          curveId,
          segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 7, startAngleRad: 0, sweepAngleRad: 2 * Math.PI }
        }
      ],
      at: AT
    });
    const updated = state.project.objects[sketch.id];
    if (!updated || updated.type !== 'sketch') throw new Error('expected a sketch');
    const record = updated.curves[curveId];
    expect(record.segment.type).toBe('arc');
    if (record.segment.type !== 'arc') throw new Error('expected an arc');
    expect(record.segment.radiusMm).toBe(7);
  });

  it('runs the checks of the project on an inserted technique', () => {
    let state = createDocument(PROJECT);
    const projectId = state.project.id;
    state = dispatch(state, { type: 'recipe.insert', projectId, recipeId: 'rcp_bezel_stone', at: AT });
    const findings = runMakeability(state.project);
    expect(Array.isArray(findings)).toBe(true);
    // Nothing is physically impossible: the wrap clears the stone.
    expect(findings.filter((finding) => finding.severity === 'block')).toHaveLength(0);
  });

  it('inserts every technique without a physically impossible state', () => {
    for (const recipe of RECIPES) {
      let state = createDocument(PROJECT);
      state = dispatch(state, {
        type: 'recipe.insert',
        projectId: state.project.id,
        recipeId: recipe.id,
        at: AT
      });
      const findings = runMakeability(state.project, { enforcement: 'enforced' });
      const blocking = findings
        .filter((finding) => finding.severity === 'block')
        .map((finding) => `${finding.checkId}: ${finding.message}`);
      expect(blocking).toEqual([]);
    }
  });

  it('keeps the advisories of a technique heuristic', () => {
    // The eye pin and the ear wire carry a bore that is thin for a wrap: the
    // app says so, as a heuristic advisory — never as a block.
    let state = createDocument(PROJECT);
    state = dispatch(state, {
      type: 'recipe.insert',
      projectId: state.project.id,
      recipeId: 'rcp_eye_pin_loop',
      at: AT
    });
    const findings = runMakeability(state.project, { enforcement: 'enforced' });
    const advisories = findings.filter((finding) => finding.checkId === 'wrapFeasibility');
    expect(advisories.length).toBeGreaterThan(0);
    for (const advisory of advisories) {
      expect(advisory.severity).toBe('warn');
      expect(advisory.confidence).toBe('Heuristic');
    }
  });

  it('refuses a technique it does not know', () => {
    const state = createDocument(PROJECT);
    expect(() =>
      dispatch(state, { type: 'recipe.insert', projectId: state.project.id, recipeId: 'rcp_nope', at: AT })
    ).toThrow(/Unknown recipe/);
  });

  it('replays to exactly the same document', () => {
    let state = createDocument(PROJECT);
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'library.add', projectId, libraryId: 'lib_mine', kind: 'bead', name: 'Mine',
      params: { outerDiameterMm: 6, holeDiameterMm: 1.1 }, componentKind: 'bead', at: AT
    });
    state = dispatch(state, { type: 'recipe.insert', projectId, recipeId: 'rcp_bail_for_bead', at: AT });
    const parsed = parseDocument(serializeDocument(state));
    expect(parsed.project).toEqual(state.project);
    expect(parsed.commands.length).toBe(state.commands.length);
  });

  it('gives every entry and every technique a deterministic id', () => {
    let state = createDocument(PROJECT);
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'library.add', projectId, kind: 'bead', name: 'Mine',
      params: { outerDiameterMm: 6, holeDiameterMm: 1.1 }, componentKind: 'bead', at: AT
    });
    state = dispatch(state, { type: 'recipe.insert', projectId, recipeId: 'rcp_coil', at: AT });
    const ids = Object.keys(state.project.library);
    expect(ids[0].startsWith('lib_')).toBe(true);
    const group = Object.values(state.project.objects).find((object) => isGroupObject(object));
    expect(group?.id.startsWith('grp_')).toBe(true);
    const curves = Object.values(state.project.objects).find((object) => object.type === 'sketch');
    if (!curves || curves.type !== 'sketch') throw new Error('expected a sketch');
    expect(curves.curveIds[0].startsWith('rcp_')).toBe(true);
  });
});

describe('E26 — the persistence', () => {
  it('writes and reads the library of the maker', () => {
    const storage = memoryStorage();
    const library = new LibraryStorage(storage, LIBRARY_KEY);
    const entries: LibraryEntry[] = [
      {
        id: 'lib_mine',
        kind: 'finding',
        name: 'My ear wire',
        tags: ['finding'],
        params: { findingType: 'earring-hook', wireDiameterMm: 0.81, lengthMm: 22 },
        source: 'user',
        componentKind: 'finding'
      }
    ];
    library.save(entries);
    expect(storage.data.has(LIBRARY_KEY)).toBe(true);
    expect(library.load()).toEqual(entries);
  });

  it('reads a broken library as an empty one instead of crashing', () => {
    const storage = memoryStorage();
    storage.setItem(LIBRARY_KEY, '{not json');
    const library = new LibraryStorage(storage, LIBRARY_KEY);
    expect(library.load()).toEqual([]);
  });

  it('drops the entries it cannot read', () => {
    const json = JSON.stringify({
      version: 1,
      entries: [
        { id: 'lib_ok', kind: 'bead', name: 'Good', tags: [], params: {}, source: 'user', componentKind: 'bead' },
        { id: 'lib_bad', kind: 'cable', name: 'Bad', tags: [], params: {}, source: 'user' },
        { kind: 'bead', name: 'No id', tags: [], params: {}, source: 'user', componentKind: 'bead' }
      ]
    });
    const entries = parseLibrary(json);
    expect(entries.length).toBe(1);
    expect(entries[0].id).toBe('lib_ok');
  });

  it('serialises the library as a readable file', () => {
    const entries = builtinLibraryEntries();
    const json = serializeLibrary(entries);
    expect(json).toContain('"version": 1');
    expect(parseLibrary(json).length).toBe(entries.length);
  });

  it('empties the library on request', () => {
    const storage = memoryStorage();
    const library = new LibraryStorage(storage, LIBRARY_KEY);
    library.save([]);
    expect(storage.data.has(LIBRARY_KEY)).toBe(true);
    library.clear();
    expect(storage.data.has(LIBRARY_KEY)).toBe(false);
  });
});

describe('E26 — the command line', () => {
  it('saves a part with `library add`', () => {
    const parsed = parseCommandLine('library add bead Amber outerDiameterMm=8 holeDiameterMm=1.2 tag=amber');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.command.type).toBe('library.add');
    const command = parsed.command as any;
    expect(command.kind).toBe('bead');
    expect(command.name).toBe('Amber');
    expect(command.params.outerDiameterMm).toBe(8);
    expect(command.tags).toContain('amber');
    expect(command.componentKind).toBe('bead');
  });

  it('refuses a library kind it does not know', () => {
    const parsed = parseCommandLine('library add cable Something');
    expect(parsed.ok).toBe(false);
  });

  it('removes an entry with `library remove`', () => {
    const parsed = parseCommandLine('library remove lib_mine');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.command.type).toBe('library.remove');
  });

  it('inserts a technique with `recipe`', () => {
    const parsed = parseCommandLine('recipe rcp_bezel_stone stoneWidthMm=10 x=5 y=6');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.command.type).toBe('recipe.insert');
    const command = parsed.command as any;
    expect(command.recipeId).toBe('rcp_bezel_stone');
    expect(command.params?.stoneWidthMm).toBe(10);
    expect(command.position).toEqual({ x: 5, y: 6 });
  });

  it('refuses a technique it does not know', () => {
    const parsed = parseCommandLine('recipe rcp_nope');
    expect(parsed.ok).toBe(false);
  });

  it('refuses a number that is not a number', () => {
    const parsed = parseCommandLine('recipe rcp_bezel_stone stoneWidthMm=wide');
    expect(parsed.ok).toBe(false);
  });
});

describe('E26 — the library and the document', () => {
  it('keeps the library of an old document empty instead of failing', () => {
    const state = createDocument(PROJECT);
    const json = serializeDocument(state);
    const parsed = parseDocument(json);
    expect(parsed.project.library).toEqual({});
  });

  it('counts a component the maker saved as a library part', () => {
    let state = createDocument(PROJECT);
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'component.add',
      projectId,
      componentId: 'cmp_stone',
      featureId: 'feat_stone',
      spec: { kind: 'stone', name: 'Amethyst', position: { x: 0, y: 0 }, widthMm: 8, heightMm: 6, depthMm: 4 },
      at: AT
    });
    const component = state.project.objects.cmp_stone;
    if (!component || component.type !== 'stone') throw new Error('expected a stone');
    const params = componentParams(component);
    expect(params.widthMm).toBe(8);
    state = dispatch(state, {
      type: 'library.add',
      projectId,
      libraryId: 'lib_amethyst',
      kind: 'stone',
      name: 'Amethyst',
      tags: ['stone'],
      params,
      componentKind: 'stone',
      at: AT
    });
    expect(Object.keys(state.project.library)).toEqual(['lib_amethyst']);
  });
});
