import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument, type DocumentState } from '../src/document/store';
import { analysePath } from '../src/jig/pathAnalysis';
import {
  cornerPegPosition,
  mergePegs,
  pegDiameterForBendRadius,
  planPegs,
  wrapPostDiameterMm,
  type PlannedPeg
} from '../src/jig/pegPlanner';
import { advisoryForWire, benchStepsForSection, solveWrap, wrapConsumptionMm } from '../src/jig/benchWork';
import { layoutBoard, minimumPegSpacingMm } from '../src/jig/boardLayout';
import { buildOperationSequence } from '../src/jig/ops';
import { cutListBySection, stockRecommendation } from '../src/jig/cutList';
import { generateJigV2, DEFAULT_JIG_V2_OPTIONS } from '../src/jig/jigGenerator';
import { parseCommandLine } from '../src/app/commandLine';
import type { SketchObject } from '../src/domain/objects';
import type { StoneObject } from '../src/domain/components';

/**
 * E25 — smart jig v2.
 *
 * The tests cover the path analysis (T1), the peg planner (T2), the bench
 * work (T3), the board layout (T4), the operation sequence (T5), the cut
 * list (T6) and the command entry point (T8).
 */

const AT = '2026-12-05T00:00:00.000Z';

interface Fixture {
  state: DocumentState;
  ids: {
    projectId: string;
    sketchId: string;
    lineId: string;
    arcId: string;
    line2Id: string;
    stoneId: string;
    groupId: string;
  };
}

/**
 * A hook: a run, a bend of R 3 mm and a run with a 90° corner at the end of
 * the bend. One stone sits on the path.
 */
function buildFixture(): Fixture {
  let state = createDocument('E25 jig v2');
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
    type: 'curve.setWireDiameter',
    projectId,
    sketchId: 'sk_hook',
    curveId: 'crv_line1',
    diameterMm: 0.8,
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
    type: 'curve.setWireDiameter',
    projectId,
    sketchId: 'sk_hook',
    curveId: 'crv_arc1',
    diameterMm: 0.8,
    at: AT
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId: 'sk_hook',
    curveId: 'crv_line2',
    kind: 'line',
    segment: { type: 'line', start: { x: 3, y: 3 }, end: { x: 10, y: 3 } },
    at: AT
  });
  state = dispatch(state, {
    type: 'curve.setWireDiameter',
    projectId,
    sketchId: 'sk_hook',
    curveId: 'crv_line2',
    diameterMm: 0.8,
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
    groupId: 'grp_hook',
    name: 'earring hook',
    memberIds: ['crv_line1', 'crv_arc1', 'crv_line2', 'cmp_stone'],
    at: AT
  });
  return {
    state,
    ids: {
      projectId,
      sketchId: 'sk_hook',
      lineId: 'crv_line1',
      arcId: 'crv_arc1',
      line2Id: 'crv_line2',
      stoneId: 'cmp_stone',
      groupId: 'grp_hook'
    }
  };
}

function sketchOf(state: DocumentState, sketchId: string): SketchObject {
  const sketch = state.project.objects[sketchId];
  if (!sketch || sketch.type !== 'sketch') throw new Error('missing sketch');
  return sketch;
}

const PLAN_OPTIONS = {
  wireDiameterMm: 0.8,
  minBendRadiusMm: 1.6,
  exposedLengthMm: 18,
  boardThicknessMm: 12,
  allowanceMm: 3,
  defaultPegDiameterMm: 6
};

describe('E25 path analysis', () => {
  it('reads a straight run', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    expect(analysis.runs.length).toBeGreaterThanOrEqual(2);
    const first = analysis.runs.find((run) => run.curveId === ids.lineId)!;
    expect(first.lengthMm).toBeCloseTo(10, 6);
  });

  it('reads an arc as a bend with its radius and sweep', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    const bend = analysis.bends.find((b) => b.curveId === ids.arcId)!;
    expect(bend.radiusMm).toBeCloseTo(3, 6);
    expect(bend.sweepDeg).toBeCloseTo(90, 6);
  });

  it('finds the corner between two runs', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    const corner = analysis.bends.find((b) => b.cornerAngleDeg !== undefined)!;
    expect(corner.cornerAngleDeg).toBeCloseTo(90, 3);
  });

  it('reports the free ends with their tail length', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    expect(analysis.terminals).toHaveLength(2);
    expect(analysis.terminals[0].tailLengthMm).toBeCloseTo(10, 6);
  });

  it('reads a closed path as a wrap', () => {
    let state = createDocument('wrap');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'sketch.add',
      projectId,
      sketchId: 'sk_loop',
      featureId: 'feat_loop',
      name: 'Loop',
      at: AT
    });
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId: 'sk_loop',
      curveId: 'crv_loop',
      kind: 'arc',
      closed: true,
      segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 4, startAngleRad: 0, sweepAngleRad: Math.PI * 2 },
      at: AT
    });
    const analysis = analysePath(sketchOf(state, 'sk_loop'));
    expect(analysis.wraps).toHaveLength(1);
    expect(analysis.wraps[0].radiusMm).toBeCloseTo(4, 6);
  });

  it('sums the length of the path', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    // 10 mm + a quarter circle of R 3 (4.712 mm) + 7 mm
    expect(analysis.totalLengthMm).toBeCloseTo(10 + (Math.PI * 3) / 2 + 7, 3);
  });

  it('is deterministic', () => {
    const { state, ids } = buildFixture();
    const sketch = sketchOf(state, ids.sketchId);
    expect(JSON.stringify(analysePath(sketch))).toBe(JSON.stringify(analysePath(sketch)));
  });
});

describe('E25 peg planner', () => {
  it('derives the peg diameter from the bend radius', () => {
    // The wire bends around the peg: R = peg Ø / 2 + wire Ø / 2.
    expect(pegDiameterForBendRadius(3, 0.8)).toBeCloseTo(5.2, 6);
  });

  it('makes a wrap post at least six wire diameters', () => {
    expect(wrapPostDiameterMm(0.8)).toBeCloseTo(4.8, 6);
    expect(wrapPostDiameterMm(1.2)).toBeCloseTo(7.2, 6);
  });

  it('puts a form peg on the centre of a bend', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    const plan = planPegs(analysis, [], 'test', PLAN_OPTIONS);
    const form = plan.pegs.find((peg) => peg.role === 'form')!;
    expect(form).toBeTruthy();
    // The arc has its centre at (0, 3).
    expect(form.xMm).toBeCloseTo(0, 3);
    expect(form.yMm).toBeCloseTo(3, 3);
    expect(form.bendRadiusMm).toBeCloseTo(3, 6);
    expect(form.sourceCurveId).toBe(ids.arcId);
  });

  it('puts a form peg on the centre of a clockwise bend', () => {
    // A clockwise arc turns the other way: its centre is on the other side
    // of the wire, so the peg must follow the turn.
    let state = createDocument('clockwise');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'sketch.add',
      projectId,
      sketchId: 'sk_cw',
      featureId: 'feat_cw',
      name: 'CW',
      at: AT
    });
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId: 'sk_cw',
      curveId: 'crv_cw',
      kind: 'arc',
      segment: {
        type: 'arc',
        center: { x: 0, y: 3 },
        radiusMm: 3,
        startAngleRad: Math.PI / 2,
        sweepAngleRad: -Math.PI / 2
      },
      at: AT
    });
    const analysis = analysePath(sketchOf(state, 'sk_cw'));
    expect(analysis.bends[0].sweepDeg).toBeCloseTo(90, 6);
    expect(analysis.bends[0].sweepRad).toBeCloseTo(-Math.PI / 2, 6);
    const plan = planPegs(analysis, [], 'test', PLAN_OPTIONS);
    const form = plan.pegs.find((peg) => peg.role === 'form')!;
    expect(form).toBeTruthy();
    expect(form.xMm).toBeCloseTo(0, 3);
    expect(form.yMm).toBeCloseTo(3, 3);
  });

  it('puts a corner peg on the bisector of the corner', () => {
    const vertex = { x: 0, y: 0 };
    // The wire comes in along +x and leaves along +y: the bend centre is up
    // and to the left, on the inside of the turn.
    const position = cornerPegPosition(vertex, { x: 1, y: 0 }, { x: 0, y: 1 }, 1.6);
    expect(position.x).toBeCloseTo(-1.6 / Math.SQRT2, 6);
    expect(position.y).toBeCloseTo(1.6 / Math.SQRT2, 6);
  });

  it('makes a corner peg for a sharp corner', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    const plan = planPegs(analysis, [], 'test', PLAN_OPTIONS);
    const corner = plan.pegs.find((peg) => peg.role === 'corner')!;
    expect(corner).toBeTruthy();
    expect(corner.angleDeg).toBeCloseTo(90, 3);
    expect(corner.bendRadiusMm).toBeCloseTo(PLAN_OPTIONS.minBendRadiusMm, 6);
  });

  it('makes a wrap post and a depth gauge for a wrap', () => {
    let state = createDocument('wrap');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'sketch.add',
      projectId,
      sketchId: 'sk_loop',
      featureId: 'feat_loop',
      name: 'Loop',
      at: AT
    });
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId: 'sk_loop',
      curveId: 'crv_loop',
      kind: 'arc',
      closed: true,
      segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 4, startAngleRad: 0, sweepAngleRad: Math.PI * 2 },
      at: AT
    });
    state = dispatch(state, {
      type: 'curve.setWireDiameter',
      projectId,
      sketchId: 'sk_loop',
      curveId: 'crv_loop',
      diameterMm: 0.8,
      at: AT
    });
    const analysis = analysePath(sketchOf(state, 'sk_loop'));
    const plan = planPegs(analysis, [], 'test', PLAN_OPTIONS);
    const post = plan.pegs.find((peg) => peg.role === 'wrapPost')!;
    const depth = plan.pegs.find((peg) => peg.role === 'depth')!;
    expect(post.diameterMm).toBeGreaterThanOrEqual(0.8 * 6 - 1e-9);
    expect(depth).toBeTruthy();
    expect(post.requiresBenchWork).toBe(true);
  });

  it('makes a mandrel for a stone', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    const stone = state.project.objects[ids.stoneId] as StoneObject;
    const plan = planPegs(analysis, [stone], 'test', PLAN_OPTIONS);
    const mandrel = plan.pegs.find((peg) => peg.role === 'mandrel')!;
    expect(mandrel.diameterMm).toBeCloseTo(8, 6);
    expect(mandrel.xMm).toBeCloseTo(0, 6);
  });

  it('anchors the free ends of the path', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    const plan = planPegs(analysis, [], 'test', PLAN_OPTIONS);
    expect(plan.pegs.filter((peg) => peg.role === 'anchor')).toHaveLength(2);
  });

  it('records the cut length of the nails', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    const plan = planPegs(analysis, [], 'test', PLAN_OPTIONS);
    for (const peg of plan.pegs) {
      expect(peg.cutLengthMm).toBeCloseTo(18 + 12 + 3, 6);
      expect(peg.exposedLengthMm).toBeCloseTo(18, 6);
    }
  });

  it('merges two pegs on the same spot and keeps the stronger role', () => {
    const pegs: PlannedPeg[] = [
      {
        id: 'peg_a',
        role: 'anchor',
        xMm: 0,
        yMm: 0,
        diameterMm: 6,
        exposedLengthMm: 18,
        cutLengthMm: 33
      },
      {
        id: 'peg_b',
        role: 'form',
        xMm: 0.5,
        yMm: 0,
        diameterMm: 8,
        exposedLengthMm: 18,
        cutLengthMm: 33
      }
    ];
    const merged = mergePegs(pegs);
    expect(merged).toHaveLength(1);
    expect(merged[0].role).toBe('form');
  });

  it('never merges a nail into a post', () => {
    // A mandrel is a seat in the board, not a nail: the two may stand close
    // to each other without being the same object.
    const pegs: PlannedPeg[] = [
      { id: 'peg_a', role: 'anchor', xMm: 0, yMm: 0, diameterMm: 6, exposedLengthMm: 18, cutLengthMm: 33 },
      { id: 'peg_b', role: 'mandrel', xMm: 1, yMm: 0, diameterMm: 8, exposedLengthMm: 18, cutLengthMm: 33 }
    ];
    expect(mergePegs(pegs)).toHaveLength(2);
  });

  it('keeps two pegs that are far enough apart', () => {
    const pegs: PlannedPeg[] = [
      { id: 'peg_a', role: 'anchor', xMm: 0, yMm: 0, diameterMm: 6, exposedLengthMm: 18, cutLengthMm: 33 },
      { id: 'peg_b', role: 'anchor', xMm: 30, yMm: 0, diameterMm: 6, exposedLengthMm: 18, cutLengthMm: 33 }
    ];
    expect(mergePegs(pegs)).toHaveLength(2);
  });
});

describe('E25 bench work', () => {
  it('closes a closed loop at the bench', () => {
    let state = createDocument('wrap');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'sketch.add',
      projectId,
      sketchId: 'sk_loop',
      featureId: 'feat_loop',
      name: 'Loop',
      at: AT
    });
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId: 'sk_loop',
      curveId: 'crv_loop',
      kind: 'arc',
      closed: true,
      segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 4, startAngleRad: 0, sweepAngleRad: Math.PI * 2 },
      at: AT
    });
    const analysis = analysePath(sketchOf(state, 'sk_loop'));
    const steps = benchStepsForSection('grp', 'jump ring', analysis, [], PLAN_OPTIONS, 'test');
    expect(steps).toHaveLength(1);
    expect(steps[0].title).toBe('Close the loop');
    expect(steps[0].confidence).toBe('Heuristic');
  });

  it('wraps a stone by hand', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    const stone = state.project.objects[ids.stoneId] as StoneObject;
    const steps = benchStepsForSection('grp', 'stone frame', analysis, [stone], PLAN_OPTIONS, 'test');
    expect(steps.some((step) => step.title.includes('Wrap the wire around'))).toBe(true);
  });

  it('threads a bead onto the wire', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    const bead = {
      id: 'cmp_bead',
      type: 'bead' as const,
      name: 'Amber',
      position: { x: 0, y: 0 },
      outerDiameterMm: 6,
      holeDiameterMm: 1.2,
      opacity: 1,
      confidence: 'Preview' as const
    };
    const steps = benchStepsForSection('grp', 'bead section', analysis, [bead], PLAN_OPTIONS, 'test');
    expect(steps.some((step) => step.title.includes('Thread the bead'))).toBe(true);
  });

  it('attaches a purchased finding', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    const finding = {
      id: 'cmp_hook',
      type: 'finding' as const,
      name: 'Ear hook',
      position: { x: 0, y: 0 },
      findingType: 'earring-hook' as const,
      wireDiameterMm: 0.8,
      lengthMm: 18,
      confidence: 'Preview' as const
    };
    const steps = benchStepsForSection('grp', 'hook', analysis, [finding], PLAN_OPTIONS, 'test');
    expect(steps.some((step) => step.title.includes('Attach the earring hook'))).toBe(true);
  });

  it('computes the wire a wrap consumes', () => {
    // One turn of wire around a post wraps the post and the wire itself.
    expect(wrapConsumptionMm(0.8, 4.8, 3)).toBeCloseTo(3 * Math.PI * 5.6, 6);
  });

  it('solves a wrap around a post', () => {
    const solution = solveWrap({ id: 'peg_1', xMm: 0, yMm: 0, diameterMm: 4.8 }, 0.8, 3, ['peg_1', 'peg_2']);
    expect(solution.wirePath.length).toBeGreaterThan(8);
    expect(solution.releaseOrder).toEqual(['peg_2', 'peg_1']);
    expect(solution.toolNotes[0]).toContain('3 turn');
  });

  it('gives every wire a verdict', () => {
    const { state, ids } = buildFixture();
    const analysis = analysePath(sketchOf(state, ids.sketchId));
    const advisory = advisoryForWire('grp', 'earring hook', analysis, PLAN_OPTIONS);
    expect(['freehand', 'jig-recommended', 'jig-required']).toContain(advisory.verdict);
    expect(advisory.reason).toBeTruthy();
    expect(advisory.confidence).toBe('Heuristic');
    expect(advisory.pegCount).toBeGreaterThan(0);
  });

  it('asks for a jig when the bend is tighter than the wire can hold', () => {
    const analysis = {
      bends: [{ kind: 'bend' as const, curveId: 'c', t: 0, position: { x: 0, y: 0 }, lengthMm: 1, radiusMm: 0.5 }],
      wraps: [],
      terminals: [],
      runs: [],
      features: [],
      totalLengthMm: 1,
      curveIds: ['c']
    };
    const advisory = advisoryForWire('grp', 'tight wire', analysis, PLAN_OPTIONS);
    expect(advisory.verdict).toBe('jig-required');
    expect(advisory.jigType).toBe('multi-level');
  });

  it('leaves a simple straight wire to the hand', () => {
    const analysis = {
      bends: [],
      wraps: [],
      terminals: [],
      runs: [],
      features: [],
      totalLengthMm: 10,
      curveIds: ['c']
    };
    const advisory = advisoryForWire('grp', 'straight wire', analysis, PLAN_OPTIONS);
    expect(advisory.verdict).toBe('freehand');
  });
});

describe('E25 board layout', () => {
  it('computes the spacing two pegs need', () => {
    expect(minimumPegSpacingMm(6, 4)).toBeCloseTo(14, 6);
  });

  it('grows the board with the pegs', () => {
    const small = layoutBoard([
      { id: 'peg_1', role: 'form', xMm: 0, yMm: 0, diameterMm: 6, exposedLengthMm: 18, cutLengthMm: 33 }
    ]);
    const large = layoutBoard([
      { id: 'peg_1', role: 'form', xMm: 0, yMm: 0, diameterMm: 6, exposedLengthMm: 18, cutLengthMm: 33 },
      { id: 'peg_2', role: 'form', xMm: 350, yMm: 250, diameterMm: 6, exposedLengthMm: 18, cutLengthMm: 33 }
    ]);
    expect(large.widthMm).toBeGreaterThan(small.widthMm);
  });

  it('warns when two pegs are too close', () => {
    const layout = layoutBoard([
      { id: 'peg_1', role: 'form', xMm: 0, yMm: 0, diameterMm: 6, exposedLengthMm: 18, cutLengthMm: 33 },
      { id: 'peg_2', role: 'form', xMm: 8, yMm: 0, diameterMm: 6, exposedLengthMm: 18, cutLengthMm: 33 }
    ]);
    expect(layout.warnings.some((warning) => warning.includes('they need'))).toBe(true);
  });

  it('names the pegs in the warnings in the words of the maker', () => {
    const layout = layoutBoard([
      { id: 'peg_1', role: 'form', xMm: 0, yMm: 0, diameterMm: 6, exposedLengthMm: 18, cutLengthMm: 33 },
      { id: 'peg_2', role: 'mandrel', xMm: 1, yMm: 0, diameterMm: 8, exposedLengthMm: 18, cutLengthMm: 33 }
    ]);
    // The maker reads the schedule by hand: the warning names the role and
    // the number of the peg, not an id.
    expect(layout.warnings.some((warning) => warning.includes('form peg 1'))).toBe(true);
    expect(layout.warnings.some((warning) => warning.includes('mandrel peg 2'))).toBe(true);
    expect(layout.warnings.some((warning) => warning.includes('peg_1'))).toBe(false);
  });

  it('warns when MDF cannot hold the peg', () => {
    const layout = layoutBoard(
      [{ id: 'peg_1', role: 'form', xMm: 0, yMm: 0, diameterMm: 1.2, exposedLengthMm: 18, cutLengthMm: 33 }],
      { material: 'MDF' }
    );
    expect(layout.warnings.some((warning) => warning.includes('MDF cannot hold'))).toBe(true);
  });

  it('says nothing about a steel board that can hold the peg', () => {
    const layout = layoutBoard(
      [{ id: 'peg_1', role: 'form', xMm: 0, yMm: 0, diameterMm: 1.2, exposedLengthMm: 18, cutLengthMm: 33 }],
      { material: 'steel' }
    );
    expect(layout.warnings.some((warning) => warning.includes('MDF cannot hold'))).toBe(false);
  });
});

describe('E25 operation sequence', () => {
  it('derives the sequence from the design', () => {
    const { state, ids } = buildFixture();
    const generated = generateJigV2(state.project, 'jig_test', DEFAULT_JIG_V2_OPTIONS, ids.sketchId);
    const tools = generated.operations.map((operation) => operation.tool);
    expect(tools[0]).toBe('saw');
    expect(tools).toContain('drill');
    expect(tools).toContain('hammer');
    expect(tools).toContain('hand-form');
    expect(tools[tools.length - 1]).toBe('pliers');
  });

  it('numbers the operations in order', () => {
    const { state, ids } = buildFixture();
    const generated = generateJigV2(state.project, 'jig_test', DEFAULT_JIG_V2_OPTIONS, ids.sketchId);
    generated.operations.forEach((operation, index) => {
      expect(operation.seq).toBe(index + 1);
    });
  });

  it('merges the bench steps into the sequence', () => {
    const { state, ids } = buildFixture();
    const generated = generateJigV2(state.project, 'jig_test', DEFAULT_JIG_V2_OPTIONS, ids.sketchId);
    const withBench = generated.operations.find((operation) => operation.benchStepIds?.length);
    expect(withBench).toBeTruthy();
    expect(withBench!.benchStepIds).toEqual(generated.benchSteps.map((step) => step.id));
  });

  it('names the pegs of the drilling step', () => {
    const { state, ids } = buildFixture();
    const generated = generateJigV2(state.project, 'jig_test', DEFAULT_JIG_V2_OPTIONS, ids.sketchId);
    const drill = generated.operations.find((operation) => operation.tool === 'drill')!;
    expect(drill.pegIds).toHaveLength(generated.pegs.length);
  });

  it('builds a sequence without a layout', () => {
    const { operations } = buildOperationSequence('x', {
      jigName: 'x',
      benchSteps: [],
      advisories: [],
      pegs: [],
      layout: { widthMm: 300, heightMm: 200, sheetLabel: 'sheet', material: 'MDF', placements: [], warnings: [], unplacedPegIds: [] }
    });
    expect(operations.length).toBeGreaterThan(3);
  });
});

describe('E25 cut list', () => {
  it('lists the wire of every named section', () => {
    const { state } = buildFixture();
    const entries = cutListBySection(state.project);
    expect(entries).toHaveLength(1);
    expect(entries[0].name).toBe('earring hook');
    expect(entries[0].centrelineLengthMm).toBeCloseTo(10 + (Math.PI * 3) / 2 + 7, 3);
  });

  it('adds the trim allowance to the cut length', () => {
    const { state } = buildFixture();
    const entry = cutListBySection(state.project)[0];
    expect(entry.trimAllowanceMm).toBeGreaterThan(0);
    expect(entry.cutLengthMm).toBeCloseTo(entry.centrelineLengthMm + entry.trimAllowanceMm, 6);
    expect(entry.prediction.confidence).toBe('Heuristic');
  });

  it('recommends the stock to buy', () => {
    const { state } = buildFixture();
    const entries = cutListBySection(state.project);
    const stock = stockRecommendation(entries);
    expect(stock).toHaveLength(1);
    expect(stock[0].stockLengthMm).toBeGreaterThanOrEqual(stock[0].totalLengthMm);
    expect(stock[0].confidence).toBe('Heuristic');
  });

  it('does not count the wrap twice', () => {
    // The drawn closed path *is* the wire of the wrap: the consumption is
    // reported, but it is not added to the cut length again.
    let state = createDocument('wrap');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'sketch.add',
      projectId,
      sketchId: 'sk_loop',
      featureId: 'feat_loop',
      name: 'Loop',
      at: AT
    });
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId: 'sk_loop',
      curveId: 'crv_loop',
      kind: 'arc',
      closed: true,
      segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 4, startAngleRad: 0, sweepAngleRad: Math.PI * 2 },
      at: AT
    });
    state = dispatch(state, {
      type: 'group.add',
      projectId,
      groupId: 'grp_ring',
      name: 'jump ring',
      memberIds: ['crv_loop'],
      at: AT
    });
    const entry = cutListBySection(state.project)[0];
    const circumference = 2 * Math.PI * 4;
    expect(entry.centrelineLengthMm).toBeCloseTo(circumference, 3);
    expect(entry.wrapConsumptionMm).toBeGreaterThan(0);
    expect(entry.cutLengthMm).toBeCloseTo(entry.centrelineLengthMm + entry.trimAllowanceMm, 6);
  });

  it('notes a wrap that does not show the whole wrap', () => {
    // A small drawn ring cannot be the three turns a wrap needs — the maker
    // has to know before cutting the wire.
    let state = createDocument('wrap');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'sketch.add',
      projectId,
      sketchId: 'sk_loop',
      featureId: 'feat_loop',
      name: 'Loop',
      at: AT
    });
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId: 'sk_loop',
      curveId: 'crv_loop',
      kind: 'arc',
      closed: true,
      segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 1, startAngleRad: 0, sweepAngleRad: Math.PI * 2 },
      at: AT
    });
    state = dispatch(state, {
      type: 'group.add',
      projectId,
      groupId: 'grp_ring',
      name: 'jump ring',
      memberIds: ['crv_loop'],
      at: AT
    });
    const entry = cutListBySection(state.project)[0];
    expect(entry.notes.length).toBeGreaterThan(0);
    expect(entry.notes[0]).toContain('check that the path shows the whole wrap');
  });
});

describe('E25 jig v2 entry point', () => {
  it('plans a peg for every feature of the section', () => {
    const { state, ids } = buildFixture();
    const generated = generateJigV2(state.project, 'jig_test', DEFAULT_JIG_V2_OPTIONS, ids.sketchId);
    expect(generated.sections).toHaveLength(1);
    expect(generated.pegs.length).toBeGreaterThan(3);
    const roles = new Set(generated.pegs.map((peg) => peg.role));
    expect(roles.has('form')).toBe(true);
    expect(roles.has('corner')).toBe(true);
    expect(roles.has('mandrel')).toBe(true);
    expect(roles.has('anchor')).toBe(true);
  });

  it('carries the purpose of every peg', () => {
    const { state, ids } = buildFixture();
    const generated = generateJigV2(state.project, 'jig_test', DEFAULT_JIG_V2_OPTIONS, ids.sketchId);
    for (const peg of generated.pegs) {
      expect(peg.purposeNote).toBeTruthy();
    }
  });

  it('gives every section an advisory', () => {
    const { state, ids } = buildFixture();
    const generated = generateJigV2(state.project, 'jig_test', DEFAULT_JIG_V2_OPTIONS, ids.sketchId);
    expect(generated.advisories).toHaveLength(1);
    expect(generated.advisories[0].name).toBe('earring hook');
  });

  it('keeps the bench work of a group that holds only parts', () => {
    const { state, ids } = buildFixture();
    // A second group holds the stone on its own: it is not a wire section,
    // but wrapping the stone is still bench work of the piece.
    const next = dispatch(state, {
      type: 'group.add',
      projectId: ids.projectId,
      groupId: 'grp_stone',
      name: 'stone frame',
      memberIds: [ids.stoneId],
      at: AT
    });
    const generated = generateJigV2(next.project, 'jig_test', DEFAULT_JIG_V2_OPTIONS, ids.sketchId);
    expect(generated.benchSteps.some((step) => step.title.includes('Wrap the wire around'))).toBe(true);
  });

  it('gives a part that no section carries a seat on the board', () => {
    const { state, ids } = buildFixture();
    const next = dispatch(state, {
      type: 'group.add',
      projectId: ids.projectId,
      groupId: 'grp_stone',
      name: 'stone frame',
      memberIds: [ids.stoneId],
      at: AT
    });
    const generated = generateJigV2(next.project, 'jig_test', DEFAULT_JIG_V2_OPTIONS, ids.sketchId);
    const mandrel = generated.pegs.find((peg) => peg.role === 'mandrel');
    expect(mandrel).toBeTruthy();
    expect(mandrel!.diameterMm).toBeCloseTo(8, 6);
  });

  it('takes the parts of the whole project when there is no group', () => {
    const { state, ids } = buildFixture();
    // Without a named section the whole sketch is one section — and the
    // parts of the project belong to it.
    let next = dispatch(state, {
      type: 'group.delete',
      projectId: ids.projectId,
      groupId: ids.groupId,
      at: AT
    });
    next = dispatch(next, {
      type: 'group.add',
      projectId: ids.projectId,
      groupId: 'grp_wire',
      name: 'wire only',
      memberIds: [ids.lineId, ids.arcId, ids.line2Id],
      at: AT
    });
    const generated = generateJigV2(next.project, 'jig_test', DEFAULT_JIG_V2_OPTIONS, ids.sketchId);
    expect(generated.sections).toHaveLength(1);
    expect(generated.benchSteps.some((step) => step.title.includes('Wrap the wire around'))).toBe(true);
  });

  it('generates the v2 jig through the command', () => {
    const { state, ids } = buildFixture();
    const next = dispatch(state, {
      type: 'jig.generate',
      projectId: ids.projectId,
      sketchId: ids.sketchId,
      mode: 'v2',
      at: AT
    });
    const jig = Object.values(next.project.jigs)[0];
    expect(jig.generator).toBe('v2');
    expect(jig.benchSteps?.length).toBeGreaterThan(0);
    expect(Object.values(jig.pegs).some((peg) => peg.role !== 'form')).toBe(true);
  });

  it('keeps the warnings of the board with the jig', () => {
    const { state, ids } = buildFixture();
    const next = dispatch(state, {
      type: 'jig.generate',
      projectId: ids.projectId,
      sketchId: ids.sketchId,
      mode: 'v2',
      at: AT
    });
    const jig = Object.values(next.project.jigs)[0];
    // The mandrel of the stone stands on the spot of the bend peg: the
    // warning has to survive into the document.
    expect(jig.warnings?.length).toBeGreaterThan(0);
    expect(jig.warnings?.join(' ')).toContain('they need');
  });

  it('keeps the v1 jig as the default', () => {
    const { state, ids } = buildFixture();
    const next = dispatch(state, {
      type: 'jig.generate',
      projectId: ids.projectId,
      sketchId: ids.sketchId,
      at: AT
    });
    const jig = Object.values(next.project.jigs)[0];
    expect(jig.generator).toBeUndefined();
    expect(jig.benchSteps).toBeUndefined();
    expect(Object.values(jig.pegs).every((peg) => peg.role === 'form')).toBe(true);
  });

  it('replays to exactly the same project', () => {
    const { state, ids } = buildFixture();
    const next = dispatch(state, {
      type: 'jig.generate',
      projectId: ids.projectId,
      sketchId: ids.sketchId,
      mode: 'v2',
      at: AT
    });
    const reopened = parseDocument(serializeDocument(next));
    expect(JSON.stringify(reopened.project)).toBe(JSON.stringify(next.project));
  });

  it('parses the jig v2 verb of the command line', () => {
    const parsed = parseCommandLine('jig v2 wire=0.8 radius=1.6 material=steel');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.command.type).toBe('jig.generate');
    expect((parsed.command as { mode?: string }).mode).toBe('v2');
    expect((parsed.command as { boardMaterial?: string }).boardMaterial).toBe('steel');
  });

  it('rejects a bad wire diameter on the command line', () => {
    expect(parseCommandLine('jig v2 wire=abc').ok).toBe(false);
    expect(parseCommandLine('jig v2 material=plastic').ok).toBe(false);
  });

  it('keeps the plain jig verb on v1', () => {
    const parsed = parseCommandLine('jig');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect((parsed.command as { mode?: string }).mode).toBeUndefined();
  });
});
