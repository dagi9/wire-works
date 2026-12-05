import { describe, expect, it } from 'vitest';
import {
  CHECKS,
  CHECK_IDS,
  checkById,
  countWouldBlock,
  effectiveSeverity,
  findingRequiresPhysicalTest,
  makeabilityContext,
  runMakeability,
  summariseFindings,
  type CheckFinding
} from '../src/domain/makeability';
import {
  JOINT_ACCESS_RADIUS_FACTOR,
  MIN_BOARD_THICKNESS_MM,
  MIN_PEG_DIAMETER_MM,
  MIN_PEG_SPACING_MM,
  WRAP_POST_DIAMETER_FACTOR
} from '../src/domain/checks';
import { buildGoldenStoneWrap, GOLDEN_FRAME_SEGMENTS } from './golden/stone-wrap.fixture';
import { dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { parseCommandLine } from '../src/app/commandLine';
import type { CurveSegment } from '../src/geometry/curves';
import type { Project } from '../src/domain/project';
import type { SketchObject } from '../src/domain/objects';
import type { ComponentObject } from '../src/domain/components';

const AT = '2026-12-05T00:00:00.000Z';

/** A fresh copy of the golden project; tests mutate it freely. */
function goldenProject(): Project {
  return structuredClone(buildGoldenStoneWrap().state.project);
}

function addCurve(project: Project, sketchId: string, curveId: string, segment: CurveSegment, closed = false): void {
  const sketch = project.objects[sketchId] as SketchObject;
  sketch.curveIds.push(curveId);
  sketch.curves[curveId] = { id: curveId, kind: segment.type, closed, segment };
}

function addComponent(project: Project, component: ComponentObject): void {
  project.objects[component.id] = component;
  project.objectIds.push(component.id);
}

function findingsFor(project: Project, only?: string[]): CheckFinding[] {
  return runMakeability(project, only ? { only } : {});
}

function firstFinding(project: Project, checkId: string): CheckFinding | undefined {
  return findingsFor(project, [checkId])[0];
}

describe('E22 makeability engine', () => {
  it('registers the ten rules of the roadmap appendix plus the weave rule', () => {
    expect(CHECK_IDS).toEqual([
      'minBendRadius',
      'wireLengthShortfall',
      'stoneClearance',
      'beadHolePassability',
      'resinCavityConfinement',
      'componentCollision',
      'symmetryMismatch',
      'noSolderJointAccess',
      'wrapFeasibility',
      'pegBoardFeasibility',
      'weaveUnverified'
    ]);
  });

  it('keeps the documented severity default of every rule', () => {
    const expected: Record<string, string> = {
      minBendRadius: 'block',
      wireLengthShortfall: 'warn',
      stoneClearance: 'block',
      beadHolePassability: 'block',
      resinCavityConfinement: 'warn',
      componentCollision: 'block',
      symmetryMismatch: 'warn',
      noSolderJointAccess: 'warn',
      wrapFeasibility: 'warn',
      pegBoardFeasibility: 'warn',
      weaveUnverified: 'warn'
    };
    for (const check of CHECKS) expect(check.severity).toBe(expected[check.id]);
  });

  it('gives every rule a title, a scope and a unique id', () => {
    const ids = new Set<string>();
    for (const check of CHECKS) {
      expect(check.title.length).toBeGreaterThan(3);
      expect(['wire', 'component', 'project']).toContain(check.scope);
      expect(ids.has(check.id)).toBe(false);
      ids.add(check.id);
    }
  });

  it('looks a rule up by its registry id', () => {
    expect(checkById('minBendRadius')?.title).toBe('Minimum bend radius');
    expect(checkById('nope')).toBeUndefined();
  });

  it('is a pure function over the project', () => {
    const project = goldenProject();
    const before = JSON.stringify(project);
    runMakeability(project);
    expect(JSON.stringify(project)).toBe(before);
  });

  it('returns the same findings on every run', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_tight', {
      type: 'arc',
      center: { x: 0, y: 0 },
      radiusMm: 0.3,
      startAngleRad: 0,
      sweepAngleRad: Math.PI / 2
    });
    expect(findingsFor(project)).toEqual(findingsFor(project));
  });

  it('sorts findings with the most severe first', () => {
    const project = goldenProject();
    project.materials.mat_g04.stockLengthMm = 1;
    addCurve(project, 'sk_g04_frame', 'crv_tight', {
      type: 'arc',
      center: { x: 0, y: 0 },
      radiusMm: 0.3,
      startAngleRad: 0,
      sweepAngleRad: Math.PI / 2
    });
    const findings = findingsFor(project);
    expect(findings.length).toBeGreaterThan(1);
    expect(findings[0].severity).toBe('warn');
    expect(findings[0].policySeverity).toBe('block');
  });

  it('runs only the requested rules', () => {
    const project = goldenProject();
    project.materials.mat_g04.stockLengthMm = 1;
    const findings = findingsFor(project, ['wireLengthShortfall']);
    expect(findings).toHaveLength(1);
    expect(findings[0].checkId).toBe('wireLengthShortfall');
  });

  it('ships in advisory mode: a blocking rule is shown as a warning', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_tight', {
      type: 'arc',
      center: { x: 0, y: 0 },
      radiusMm: 0.3,
      startAngleRad: 0,
      sweepAngleRad: Math.PI / 2
    });
    const advisory = findingsFor(project, ['minBendRadius']);
    expect(advisory[0].severity).toBe('warn');
    expect(advisory[0].policySeverity).toBe('block');
  });

  it('applies the rule severity in enforced mode', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_tight', {
      type: 'arc',
      center: { x: 0, y: 0 },
      radiusMm: 0.3,
      startAngleRad: 0,
      sweepAngleRad: Math.PI / 2
    });
    const enforced = runMakeability(project, { only: ['minBendRadius'], enforcement: 'enforced' });
    expect(enforced[0].severity).toBe('block');
    expect(enforced[0].policySeverity).toBe('block');
  });

  it('maps policy severities through the enforcement mode', () => {
    expect(effectiveSeverity('block', 'advisory')).toBe('warn');
    expect(effectiveSeverity('block', 'enforced')).toBe('block');
    expect(effectiveSeverity('warn', 'advisory')).toBe('warn');
    expect(effectiveSeverity('info', 'enforced')).toBe('info');
  });

  it('counts findings by severity and by policy', () => {
    const project = goldenProject();
    project.materials.mat_g04.stockLengthMm = 1;
    const findings = findingsFor(project);
    const counts = summariseFindings(findings);
    expect(counts.warn).toBe(findings.filter((f) => f.severity === 'warn').length);
    expect(counts.block).toBe(0);
    expect(countWouldBlock(findings)).toBeGreaterThanOrEqual(0);
  });

  it('marks heuristic findings as needing a physical test piece', () => {
    const project = goldenProject();
    const post = project.objects.cmp_g04_finding as ComponentObject;
    if (post.type !== 'finding') throw new Error('expected a finding');
    post.holeDiameterMm = 3;
    const finding = firstFinding(project, 'wrapFeasibility');
    expect(finding).toBeDefined();
    expect(finding!.confidence).toBe('Heuristic');
    expect(findingRequiresPhysicalTest(finding!)).toBe(true);
    const heuristic: CheckFinding = {
      checkId: 'x',
      severity: 'warn',
      policySeverity: 'warn',
      entityId: null,
      entityKind: 'project',
      title: 'x',
      message: 'x',
      confidence: 'Heuristic'
    };
    expect(findingRequiresPhysicalTest(heuristic)).toBe(true);
    expect(findingRequiresPhysicalTest({ ...heuristic, confidence: 'Exact' })).toBe(false);
  });

  it('builds a context with the evaluated project parameters', () => {
    const context = makeabilityContext(goldenProject());
    expect(context.wireDiameterMm).toBe(0.8);
    expect(context.batch?.id).toBe('mat_g04');
    expect(context.calibration?.id).toBe('cal_g04');
  });
});

describe('E22 minBendRadius', () => {
  it('reports a bend tighter than the temper allows', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_tight', {
      type: 'arc',
      center: { x: 0, y: 0 },
      radiusMm: 0.3,
      startAngleRad: 0,
      sweepAngleRad: Math.PI / 2
    });
    const finding = firstFinding(project, 'minBendRadius');
    expect(finding).toBeDefined();
    expect(finding!.entityId).toBe('crv_tight');
    expect(finding!.entityKind).toBe('curve');
    expect(finding!.measure).toBeCloseTo(0.3, 6);
    expect(finding!.expected).toBeCloseTo(0.8, 6);
    expect(finding!.unit).toBe('mm');
  });

  it('stays silent for a generous bend', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_wide', {
      type: 'arc',
      center: { x: 0, y: 0 },
      radiusMm: 4,
      startAngleRad: 0,
      sweepAngleRad: Math.PI / 2
    });
    expect(firstFinding(project, 'minBendRadius')).toBeUndefined();
  });

  it('never reports straight wire', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_line', {
      type: 'line',
      start: { x: -20, y: -20 },
      end: { x: 20, y: -20 }
    });
    expect(firstFinding(project, 'minBendRadius')).toBeUndefined();
  });

  it('carries the confidence of the shared mechanics prediction', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_tight', {
      type: 'arc',
      center: { x: 0, y: 0 },
      radiusMm: 0.3,
      startAngleRad: 0,
      sweepAngleRad: Math.PI / 2
    });
    const finding = firstFinding(project, 'minBendRadius');
    expect(['Measured', 'Interpolated', 'Heuristic', 'Extrapolated']).toContain(finding!.confidence);
  });

  it('reuses the springback prediction instead of a second copy of the maths', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_tight', {
      type: 'arc',
      center: { x: 0, y: 0 },
      radiusMm: 0.3,
      startAngleRad: 0,
      sweepAngleRad: Math.PI / 2
    });
    const finding = firstFinding(project, 'minBendRadius');
    expect(finding!.note).toContain('Springback');
  });

  it('lets a closed wrap pass: it is coiled around a mandrel, not bent over a peg', () => {
    const project = goldenProject();
    addCurve(
      project,
      'sk_g04_frame',
      'crv_ring',
      {
        type: 'arc',
        center: { x: 0, y: 0 },
        radiusMm: 1.5,
        startAngleRad: 0,
        sweepAngleRad: Math.PI * 2
      },
      true
    );
    // A wrap of Ø0.8 mm wire around a mandrel of Ø3 mm: the temper rule of a
    // free bend does not apply to it.
    expect(firstFinding(project, 'minBendRadius')).toBeUndefined();
  });

  it('blocks a loop the wire cannot fit into', () => {
    const project = goldenProject();
    addCurve(
      project,
      'sk_g04_frame',
      'crv_tiny_ring',
      {
        type: 'arc',
        center: { x: 0, y: 0 },
        radiusMm: 0.2,
        startAngleRad: 0,
        sweepAngleRad: Math.PI * 2
      },
      true
    );
    const finding = firstFinding(project, 'minBendRadius');
    expect(finding).toBeDefined();
    expect(finding!.measure).toBeCloseTo(0.2, 6);
    expect(finding!.expected).toBeCloseTo(0.4, 6);
    expect(finding!.message).toContain('cannot be coiled');
  });
});

describe('E22 wireLengthShortfall', () => {
  it('reports when the design needs more wire than the stock carries', () => {
    const project = goldenProject();
    project.materials.mat_g04.stockLengthMm = 10;
    const finding = firstFinding(project, 'wireLengthShortfall');
    expect(finding).toBeDefined();
    expect(finding!.entityKind).toBe('project');
    expect(finding!.measure!).toBeGreaterThan(10);
    expect(finding!.expected).toBe(10);
  });

  it('stays silent when the stock is long enough', () => {
    const project = goldenProject();
    project.materials.mat_g04.stockLengthMm = 5000;
    expect(firstFinding(project, 'wireLengthShortfall')).toBeUndefined();
  });

  it('stays silent when the batch does not record a stock length', () => {
    const project = goldenProject();
    delete project.materials.mat_g04.stockLengthMm;
    expect(firstFinding(project, 'wireLengthShortfall')).toBeUndefined();
  });
});

describe('E22 stoneClearance', () => {
  it('reports a wire that runs through the stone', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_through', {
      type: 'line',
      start: { x: -6, y: 0 },
      end: { x: 6, y: 0 }
    });
    const finding = firstFinding(project, 'stoneClearance');
    expect(finding).toBeDefined();
    expect(finding!.entityId).toBe('crv_through');
    expect(finding!.measure!).toBeGreaterThan(0);
    expect(finding!.confidence).toBe('Exact');
  });

  it('stays silent when the wire stays outside the stone', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_beside', {
      type: 'line',
      start: { x: -6, y: 4.5 },
      end: { x: 6, y: 4.5 }
    });
    expect(firstFinding(project, 'stoneClearance')).toBeUndefined();
  });

  it('mentions the seat clearance the setting needs', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_through', {
      type: 'line',
      start: { x: -6, y: 0 },
      end: { x: 6, y: 0 }
    });
    expect(firstFinding(project, 'stoneClearance')!.note).toContain('clearance');
  });
});

describe('E22 beadHolePassability', () => {
  it('reports a wire that does not pass the bore', () => {
    const project = goldenProject();
    project.parameters.par_g04_wire.expression = '1.2';
    const finding = firstFinding(project, 'beadHolePassability');
    expect(finding).toBeDefined();
    expect(finding!.entityId).toBe('cmp_g04_bead');
    expect(finding!.expected).toBeCloseTo(0.9, 6);
  });

  it('stays silent when the wire passes the bore', () => {
    const project = goldenProject();
    project.parameters.par_g04_wire.expression = '0.8';
    expect(firstFinding(project, 'beadHolePassability')).toBeUndefined();
  });

  it('uses the largest passable wire of the E21 helper', () => {
    const project = goldenProject();
    project.parameters.par_g04_wire.expression = '0.9';
    const finding = firstFinding(project, 'beadHolePassability');
    // 0.9 mm is exactly the bore minus the 0.1 mm clearance: it still passes.
    expect(finding).toBeUndefined();
    project.parameters.par_g04_wire.expression = '0.91';
    expect(firstFinding(project, 'beadHolePassability')).toBeDefined();
  });
});

describe('E22 resinCavityConfinement', () => {
  it('reports a wire that crosses the cavity boundary', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_outside', {
      type: 'line',
      start: { x: -20, y: 0 },
      end: { x: 20, y: 0 }
    });
    const finding = firstFinding(project, 'resinCavityConfinement');
    expect(finding).toBeDefined();
    expect(finding!.entityId).toBe('crv_outside');
    expect(finding!.confidence).toBe('Exact');
  });

  it('stays silent when the wire stays inside the cavity', () => {
    const project = goldenProject();
    expect(firstFinding(project, 'resinCavityConfinement')).toBeUndefined();
  });
});

describe('E22 componentCollision', () => {
  it('reports two components that overlap', () => {
    const project = goldenProject();
    const bead = project.objects.cmp_g04_bead as ComponentObject;
    bead.position = { x: 2, y: 0 };
    const finding = firstFinding(project, 'componentCollision');
    expect(finding).toBeDefined();
    expect(finding!.entityKind).toBe('component');
    expect(finding!.measure!).toBeGreaterThan(0);
  });

  it('stays silent when the components are apart', () => {
    const project = goldenProject();
    expect(firstFinding(project, 'componentCollision')).toBeUndefined();
  });

  it('lets a resin cavity contain a stone', () => {
    const project = goldenProject();
    // The resin bed (30 × 20) fully contains the 8 × 6 stone.
    expect(firstFinding(project, 'componentCollision')).toBeUndefined();
  });
});

describe('E22 symmetryMismatch', () => {
  it('stays silent for an exact mirrored pair', () => {
    const { state } = buildGoldenStoneWrap();
    const mirrored = dispatch(state, {
      type: 'sketch.mirrorX',
      projectId: state.project.id,
      sourceSketchId: 'sk_g04_frame',
      name: 'Mirrored frame',
      at: AT
    });
    expect(firstFinding(mirrored.project, 'symmetryMismatch')).toBeUndefined();
  });

  it('reports a mirrored pair that drifted apart', () => {
    const { state } = buildGoldenStoneWrap();
    const mirrored = dispatch(state, {
      type: 'sketch.mirrorX',
      projectId: state.project.id,
      sourceSketchId: 'sk_g04_frame',
      name: 'Mirrored frame',
      at: AT
    });
    const project = structuredClone(mirrored.project);
    const target = project.objectIds.map((id) => project.objects[id]).find((o) => o.type === 'sketch' && o.mirroredFrom);
    expect(target).toBeDefined();
    const sketch = target as SketchObject;
    const curve = sketch.curves[sketch.curveIds[0]];
    curve.segment = { type: 'line', start: { x: -3, y: 9 }, end: { x: 3, y: 9 } };
    const finding = firstFinding(project, 'symmetryMismatch');
    expect(finding).toBeDefined();
    expect(finding!.entityId).toBe(sketch.id);
    expect(finding!.measure!).toBeGreaterThan(project.tolerances.fabricationMm);
  });
});

describe('E22 noSolderJointAccess', () => {
  it('reports a joint without room for pliers', () => {
    const project = goldenProject();
    addCurve(project, 'sk_g04_frame', 'crv_joint_a', { type: 'line', start: { x: -5, y: 0 }, end: { x: 0, y: 0 } });
    addCurve(project, 'sk_g04_frame', 'crv_joint_b', { type: 'line', start: { x: 0.2, y: 0 }, end: { x: 5, y: 0 } });
    addCurve(project, 'sk_g04_frame', 'crv_joint_c', { type: 'line', start: { x: -5, y: 0.5 }, end: { x: 5, y: 0.5 } });
    const finding = firstFinding(project, 'noSolderJointAccess');
    expect(finding).toBeDefined();
    expect(finding!.entityId).toBe('crv_joint_a');
    expect(finding!.expected).toBeCloseTo(JOINT_ACCESS_RADIUS_FACTOR * 0.8, 6);
    expect(finding!.confidence).toBe('Heuristic');
  });

  it('does not treat a continuous frame as a row of joints', () => {
    const project = goldenProject();
    expect(firstFinding(project, 'noSolderJointAccess')).toBeUndefined();
  });
});

describe('E22 wrapFeasibility', () => {
  it('reports a post that is too thin for the wrap', () => {
    const project = goldenProject();
    const finding = project.objects.cmp_g04_finding as ComponentObject;
    if (finding.type !== 'finding') throw new Error('expected a finding');
    finding.holeDiameterMm = 3;
    const result = firstFinding(project, 'wrapFeasibility');
    expect(result).toBeDefined();
    expect(result!.expected).toBeCloseTo(WRAP_POST_DIAMETER_FACTOR * 0.8, 6);
    expect(result!.confidence).toBe('Heuristic');
  });

  it('stays silent for a post that carries the wrap', () => {
    const project = goldenProject();
    expect(firstFinding(project, 'wrapFeasibility')).toBeUndefined();
  });
});

describe('E22 pegBoardFeasibility', () => {
  it('stays silent for a generated jig', () => {
    const { state } = buildGoldenStoneWrap();
    const withJig = dispatch(state, {
      type: 'jig.generate',
      projectId: state.project.id,
      sketchId: 'sk_g04_frame',
      name: 'Frame jig',
      at: AT
    });
    expect(firstFinding(withJig.project, 'pegBoardFeasibility')).toBeUndefined();
  });

  it('reports a board that is too thin for MDF', () => {
    const { state } = buildGoldenStoneWrap();
    const withJig = dispatch(state, {
      type: 'jig.generate',
      projectId: state.project.id,
      sketchId: 'sk_g04_frame',
      name: 'Frame jig',
      at: AT
    });
    const project = structuredClone(withJig.project);
    const jig = Object.values(project.jigs)[0];
    jig.boardThicknessMm = 3;
    const finding = firstFinding(project, 'pegBoardFeasibility');
    expect(finding).toBeDefined();
    expect(finding!.expected).toBe(MIN_BOARD_THICKNESS_MM);
  });

  it('reports a peg that is too thin for MDF', () => {
    const { state } = buildGoldenStoneWrap();
    const withJig = dispatch(state, {
      type: 'jig.generate',
      projectId: state.project.id,
      sketchId: 'sk_g04_frame',
      name: 'Frame jig',
      at: AT
    });
    const project = structuredClone(withJig.project);
    const jig = Object.values(project.jigs)[0];
    const peg = Object.values(jig.pegs)[0];
    peg.diameterMm = 0.8;
    const finding = firstFinding(project, 'pegBoardFeasibility');
    expect(finding).toBeDefined();
    expect(finding!.expected).toBe(MIN_PEG_DIAMETER_MM);
  });

  it('reports two pegs that are drilled too close together', () => {
    const { state } = buildGoldenStoneWrap();
    const withJig = dispatch(state, {
      type: 'jig.generate',
      projectId: state.project.id,
      sketchId: 'sk_g04_frame',
      name: 'Frame jig',
      at: AT
    });
    const project = structuredClone(withJig.project);
    const jig = Object.values(project.jigs)[0];
    const pegs = Object.values(jig.pegs);
    pegs[1].xMm = pegs[0].xMm + 1;
    pegs[1].yMm = pegs[0].yMm;
    const finding = firstFinding(project, 'pegBoardFeasibility');
    expect(finding).toBeDefined();
    expect(finding!.expected).toBe(MIN_PEG_SPACING_MM);
  });
});

describe('E22 golden project G04 — stone and wrapped wire', () => {
  it('is a healthy design: no rule reports anything', () => {
    const project = goldenProject();
    expect(findingsFor(project)).toEqual([]);
  });

  it('keeps the frame clear of the stone', () => {
    for (const segment of GOLDEN_FRAME_SEGMENTS) {
      expect(segment.type).toBeDefined();
    }
    const project = goldenProject();
    expect(firstFinding(project, 'stoneClearance')).toBeUndefined();
  });

  it('replays byte-identically after save and reopen', () => {
    const { state } = buildGoldenStoneWrap();
    const reopened = parseDocument(serializeDocument(state));
    expect(reopened.project).toEqual(state.project);
    expect(findingsFor(reopened.project)).toEqual([]);
  });

  it('stays healthy when the checks run again on the reopened project', () => {
    const { state } = buildGoldenStoneWrap();
    const reopened = parseDocument(serializeDocument(state));
    expect(runMakeability(reopened.project)).toHaveLength(0);
  });
});

describe('E22 command line', () => {
  it('records the purchased stock length on a material batch', () => {
    const parsed = parseCommandLine(
      'material supplier=ACME product=CU-ETP lot=L1 alloy=Cu temper=dead-soft surface=bare nominal=0.8 stock=5000',
      AT
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const command = parsed.command as { type: string; batch: { stockLengthMm?: number } };
    expect(command.type).toBe('material.batch.add');
    expect(command.batch.stockLengthMm).toBe(5000);
  });

  it('rejects a stock length that is not positive', () => {
    const parsed = parseCommandLine(
      'material supplier=ACME product=CU-ETP lot=L1 alloy=Cu temper=dead-soft surface=bare nominal=0.8 stock=0',
      AT
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toContain('stock');
  });
});
