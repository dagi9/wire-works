import { describe, expect, it } from 'vitest';
import { parseCommandLine } from '../src/app/commandLine';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import type { WeaveObject } from '../src/domain/objects';
import { solveCord } from '../src/features/weave/engine/geometry/cord';
import { solveWhip } from '../src/features/weave/engine/geometry/whip';
import { weaveAssemblySteps, weaveCutList } from '../src/features/weave/engine/instructions';
import { measurementsForTechnique, predictWeaveMeasurement } from '../src/features/weave/engine/measurements';
import { solveRecipe, buildRecipe, emptyOverrides } from '../src/features/weave/engine/recipe';

const AT = '2026-12-05T00:00:00.000Z';

const CORD = {
  strandCount: 3,
  strandWireMm: 0.8,
  coreWireMm: 0,
  layLengthMm: 12,
  lengthMm: 60,
  direction: 1 as const,
  clearanceMm: 0.05,
  bendFactor: 2,
  tailMm: 10
};

const WHIP = {
  coreWireMm: 1.2,
  whipWireMm: 0.3,
  pitchMm: 0.5,
  turns: 12,
  coreTailMm: 10,
  tailMm: 8,
  clearanceMm: 0.05,
  bendFactor: 2
};

/** The distance between two points of a path, sampled from the first strand. */
function pointAt(path: { elements: { kind: string }[] }, index: number): { x: number; y: number; z: number } {
  const element = path.elements[index] as any;
  if (element.kind === 'line') return element.from;
  return element.center;
}

describe('weave — twisted cord', () => {
  it('lays the strands around each other so they touch', () => {
    const cord = solveCord(CORD);
    expect(cord.technique).toBe('cord');
    expect(cord.strands).toHaveLength(3);
    // The strands form a ring of touching wires.
    const radius = (CORD.strandWireMm + CORD.clearanceMm) / (2 * Math.sin(Math.PI / 3));
    expect(cord.helixRadiusMm).toBeCloseTo(radius, 9);
    expect(cord.cordDiameterMm).toBeCloseTo(2 * radius + CORD.strandWireMm, 9);
    // The neighbouring strands are exactly one wire plus the clearance apart.
    const chord = 2 * radius * Math.sin(Math.PI / 3);
    expect(chord).toBeCloseTo(CORD.strandWireMm + CORD.clearanceMm, 9);
  });

  it('follows a helix of the right length', () => {
    const cord = solveCord(CORD);
    const rate = (2 * Math.PI) / CORD.layLengthMm;
    const straight = CORD.lengthMm + 2 * CORD.tailMm;
    const expected = straight * Math.sqrt(1 + (cord.helixRadiusMm! * rate) ** 2);
    const strand = cord.strands.find((entry) => entry.role === 'weft')!;
    // The path is a polyline, so it is a hair shorter than the true helix.
    expect(Math.abs(strand.lengthMm - expected)).toBeLessThan(0.05);
  });

  it('bends the strand around the bundle without kinking it', () => {
    const cord = solveCord(CORD);
    // A lay of 12 mm on a 2.4 mm cord is a comfortable bend.
    expect(cord.transitionBendFactor).toBeGreaterThan(1.5);
    expect(cord.diagnostics.filter((entry) => entry.severity === 'error')).toHaveLength(0);
  });

  it('refuses a lay that is shorter than the wire', () => {
    const cord = solveCord({ ...CORD, layLengthMm: 0.4 });
    const error = cord.diagnostics.find((entry) => entry.code === 'cord-lay-too-short');
    expect(error?.severity).toBe('error');
    expect(error?.fix).toBeTruthy();
  });

  it('warns when the bend around the bundle is too tight', () => {
    // Six thick strands with a short lay: the wire is wrapped hard.
    const cord = solveCord({
      ...CORD,
      strandCount: 6,
      strandWireMm: 2,
      layLengthMm: 6,
      lengthMm: 20
    });
    const tight = cord.diagnostics.find(
      (entry) => entry.code === 'cord-bend-impossible' || entry.code === 'cord-bend-tight'
    );
    expect(tight).toBeDefined();
    expect(['error', 'warning']).toContain(tight?.severity);
    expect(tight?.fix).toBeTruthy();
  });

  it('warns about a lay that is too steep for the cord', () => {
    const cord = solveCord({ ...CORD, layLengthMm: 4 });
    expect(cord.diagnostics.some((entry) => entry.code === 'cord-lay-steep')).toBe(true);
  });

  it('puts a core into the cut list when there is one', () => {
    const cord = solveCord({ ...CORD, coreWireMm: 1 });
    const list = weaveCutList(cord);
    expect(list).toHaveLength(2);
    expect(list.find((entry) => entry.role === 'base')?.label).toBe('Core wire');
    expect(list.find((entry) => entry.role === 'weft')?.label).toBe('Cord strand');
    expect(list.find((entry) => entry.role === 'base')?.count).toBe(1);
  });

  it('lays the strands left- or right-handed', () => {
    const right = solveCord(CORD);
    const left = solveCord({ ...CORD, direction: -1 });
    const first = (cord: typeof right) => pointAt(cord.strands[0].path, 0);
    expect(first(right).y).toBeCloseTo(first(left).y, 9);
    expect(first(right).z).toBeCloseTo(-first(left).z, 9);
  });
});

describe('weave — whip-stitch', () => {
  it('coils the whipping wire around the core', () => {
    const whip = solveWhip(WHIP);
    expect(whip.technique).toBe('whip');
    expect(whip.strands).toHaveLength(2);
    const radius = WHIP.coreWireMm / 2 + WHIP.whipWireMm / 2 + WHIP.clearanceMm;
    expect(whip.coilRadiusMm).toBeCloseTo(radius, 9);
    expect(whip.coilDiameterMm).toBeCloseTo(2 * radius + WHIP.whipWireMm, 9);
    expect(whip.whippedLengthMm).toBeCloseTo(WHIP.turns * WHIP.pitchMm, 9);
    expect(whip.turns).toBe(WHIP.turns);
  });

  it('refuses a pitch that is shorter than the whipping wire', () => {
    const whip = solveWhip({ ...WHIP, pitchMm: 0.2 });
    const error = whip.diagnostics.find((entry) => entry.code === 'whip-pitch-impossible');
    expect(error?.severity).toBe('error');
    expect(error?.fix).toBeTruthy();
  });

  it('refuses a whipping wire that is thicker than the core allows', () => {
    // A thick wire cannot be coiled tightly around a thin core.
    const whip = solveWhip({ ...WHIP, coreWireMm: 0.3, whipWireMm: 1 });
    const error = whip.diagnostics.find((entry) => entry.code === 'whip-bend-impossible');
    expect(error?.severity).toBe('error');
    expect(error?.fix).toBeTruthy();
  });

  it('warns when there are too few coils to hold anything', () => {
    const whip = solveWhip({ ...WHIP, turns: 1 });
    expect(whip.diagnostics.some((entry) => entry.code === 'whip-too-few-turns')).toBe(true);
  });

  it('cuts the core and the whipping wire', () => {
    const whip = solveWhip(WHIP);
    const list = weaveCutList(whip);
    expect(list.find((entry) => entry.role === 'base')?.label).toBe('Core wire');
    expect(list.find((entry) => entry.role === 'weft')?.label).toBe('Whipping wire');
    // The whipping wire is longer than the section it covers.
    const whipping = list.find((entry) => entry.role === 'weft')!;
    expect(whipping.lengthMm).toBeGreaterThan(WHIP.turns * WHIP.pitchMm);
  });
});

describe('weave — techniques in the document', () => {
  function cordProject() {
    let state = createDocument('Cord');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      technique: 'cord',
      weaveId: 'wv_cord',
      featureId: 'feat_cord',
      name: 'Cord',
      widthMm: 60,
      heightMm: 0,
      warpCount: 3,
      weftCount: 1,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      strandCount: 3,
      strandWireMm: 0.8,
      layLengthMm: 12,
      lengthMm: 60,
      at: AT
    });
    return state;
  }

  function objectOf(state: ReturnType<typeof cordProject>, id = 'wv_cord'): WeaveObject {
    const weave = state.project.objects[id];
    if (!weave || weave.type !== 'weave') throw new Error('no weave');
    return weave;
  }

  it('stores the technique, the recipe and the solved strands', () => {
    const state = cordProject();
    const weave = objectOf(state);
    expect(weave.recipe?.params.technique).toBe('cord');
    expect(weave.strands).toHaveLength(3);
    expect(weave.strands?.[0].path.elements.length).toBeGreaterThan(10);
    // The object measures along its axis.
    expect(weave.widthMm).toBe(60);
    expect(weave.heightMm).toBeGreaterThan(1);
  });

  it('predicts the quantities of the cord that the maker can measure', () => {
    const state = cordProject();
    const metrics = objectOf(state).metrics!;
    expect(metrics.cordDiameterMm).toBeGreaterThan(1);
    expect(metrics.layLengthMm).toBe(12);
    expect(metrics.strandLengthMm).toBeGreaterThan(60);
    for (const entry of measurementsForTechnique('cord')) {
      const prediction = predictWeaveMeasurement(metrics, entry.kind);
      expect(prediction.value).toBeCloseTo(metrics[entry.kind] as number, 6);
      expect(prediction.confidence).toBe('Heuristic');
    }
  });

  it('re-solves the cord when a parameter changes', () => {
    let state = cordProject();
    const before = solveRecipe(objectOf(state).recipe!, emptyOverrides()).weave.transitionBendFactor!;
    state = dispatch(state, {
      type: 'weave.setParam',
      projectId: state.project.id,
      weaveId: 'wv_cord',
      changes: { layLengthMm: 6 },
      at: AT
    });
    expect(objectOf(state).metrics?.layLengthMm).toBe(6);
    // A steeper lay bends the wire harder.
    const solved = solveRecipe(objectOf(state).recipe!, emptyOverrides());
    expect(solved.weave.transitionBendFactor).toBeLessThan(before);
  });

  it('writes the bench steps of the cord', () => {
    const state = cordProject();
    const solved = solveRecipe(objectOf(state).recipe!, emptyOverrides());
    const steps = weaveAssemblySteps(solved.weave);
    expect(steps.length).toBeGreaterThan(3);
    const text = steps.map((step) => `${step.title}. ${step.detail}`).join(' ');
    expect(text).toContain('twist');
    expect(text).toContain('lay');
  });

  it('replays a cord byte for byte', () => {
    const state = cordProject();
    const json = serializeDocument(state);
    expect(() => parseDocument(json)).not.toThrow();
    expect(JSON.stringify(parseDocument(json).project)).toBe(JSON.stringify(state.project));
  });

  it('makes a whip-stitch from the command line', () => {
    const parsed = parseCommandLine(
      'weave technique=whip wire=0.3 core=1.2 pitch=0.5 turns=12 name="Whipped end"'
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const command = parsed.command as unknown as Record<string, unknown>;
    expect(command.type).toBe('weave.generate');
    expect(command.technique).toBe('whip');
    expect(command.whipWireMm).toBe(0.3);
    expect(command.coreWireMm).toBe(1.2);
    expect(command.pitchMm).toBe(0.5);
    expect(command.turns).toBe(12);
  });

  it('makes a cord from the command line', () => {
    const parsed = parseCommandLine('weave technique=cord wire=0.8 strands=4 lay=10 length=80');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const command = parsed.command as unknown as Record<string, unknown>;
    expect(command.technique).toBe('cord');
    expect(command.strandCount).toBe(4);
    expect(command.layLengthMm).toBe(10);
    expect(command.lengthMm).toBe(80);
  });

  it('changes the technique of an existing weave from the command line', () => {
    const parsed = parseCommandLine('weave param wv_cord technique=cord lay=9');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const command = parsed.command as unknown as { changes: Record<string, unknown> };
    expect(command.changes.technique).toBe('cord');
    expect(command.changes.layLengthMm).toBe(9);
  });

  it('refuses a cord with a single strand', () => {
    const parsed = parseCommandLine('weave technique=cord wire=0.8 strands=1 length=60');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const command = parsed.command as unknown as Record<string, unknown>;
    const state = createDocument('Bad cord');
    expect(() =>
      dispatch(state, {
        ...command,
        type: 'weave.generate',
        projectId: state.project.id,
        weaveId: 'wv_bad',
        featureId: 'feat_bad',
        at: AT
      } as never)
    ).toThrow(/at least two strands/);
  });
});

describe('weave — hand-drawn additions', () => {
  it('puts a drawn wire into the geometry of the weave', () => {
    const recipe = buildRecipe({ kind: 'library', patternId: 'plain' }, {
      widthMm: 20,
      heightMm: 10,
      endCount: 4,
      pickCount: 3,
      baseWireMm: 1,
      weaveWireMm: 0.8,
      bendFactor: 2,
      clearanceMm: 0.05,
      tailMm: 5,
      allowBow: true,
      cylinderRadiusMm: null
    });
    const solved = solveRecipe(recipe, {
      additions: [
        {
          id: 'hand_1',
          role: 'weft',
          wireDiameterMm: 0.8,
          path: {
            lengthMm: 10,
            elements: [{ kind: 'line', from: { x: 0, y: 0, z: 0 }, to: { x: 10, y: 0, z: 0 } }]
          }
        }
      ]
    });
    const added = solved.weave.strands.find((strand) => strand.id === 'hand_1');
    expect(added).toBeDefined();
    expect(added?.lengthMm).toBe(10);
    // It also shows up in the cut list.
    expect(weaveCutList(solved.weave).some((entry) => entry.role === 'weft')).toBe(true);
  });
});
