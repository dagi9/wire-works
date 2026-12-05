import { arcLengthMm, sampleCurve, type Curve } from '../geometry/curves';
import type {
  BenchStep,
  JigOperation,
  Peg,
  PlannedPegRole,
  SketchObject
} from '../domain/objects';
import type { Vec2 } from '../math/vector';
import type { Project } from '../domain/project';
import { groupComponentIds, groupCurveIds, namedWireSections } from '../domain/groups';
import type { GroupObject } from '../domain/objects';
import { isComponentObject, type ComponentObject } from '../domain/components';
import { analysePath, type PathAnalysis } from './pathAnalysis';
import { planPegs, type PegPlan } from './pegPlanner';
import { advisoryForWire, benchStepsForSection, type JigAdvisory } from './benchWork';
import { layoutBoard, type BoardLayout } from './boardLayout';
import { buildOperationSequence } from './ops';
import { cutListBySection, stockRecommendation, type CutListEntry, type StockRecommendation } from './cutList';

export interface JigOptions {
  marginMm: number;
  pegSpacingMm: number;
  boardThicknessMm: number;
  pegDiameterMm: number;
  exposedLengthMm: number;
  allowanceMm: number;
}

export const DEFAULT_JIG_OPTIONS: JigOptions = {
  marginMm: 15,
  pegSpacingMm: 15,
  boardThicknessMm: 12,
  pegDiameterMm: 6,
  exposedLengthMm: 18,
  allowanceMm: 3
};

export interface GeneratedJig {
  widthMm: number;
  heightMm: number;
  pegs: Peg[];
  operations: JigOperation[];
}

/**
 * Generate an explainable MDF + nail jig from sketch curves. Pegs are placed
 * along each curve at roughly the requested spacing; duplicates closer than
 * half the spacing are removed so 6 mm nails never overlap.
 */
export function generateJigFromSketch(sketch: SketchObject, idPrefix: string, options: JigOptions = DEFAULT_JIG_OPTIONS): GeneratedJig {
  const points: Vec2[] = [];
  for (const curveId of sketch.curveIds) {
    const record = sketch.curves[curveId];
    const curve: Curve = { id: record.id, kind: record.kind, closed: record.closed, segment: record.segment };
    const length = arcLengthMm(curve);
    const samples = Math.max(1, Math.ceil(length / options.pegSpacingMm));
    for (const p of sampleCurve(curve, samples)) points.push(p);
  }

  const kept: Vec2[] = [];
  const minDist = options.pegSpacingMm * 0.5;
  for (const p of points) {
    if (kept.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= minDist)) kept.push(p);
  }
  if (kept.length === 0) kept.push({ x: 0, y: 0 });

  const minX = Math.min(...kept.map((p) => p.x));
  const maxX = Math.max(...kept.map((p) => p.x));
  const minY = Math.min(...kept.map((p) => p.y));
  const maxY = Math.max(...kept.map((p) => p.y));
  const widthMm = maxX - minX + options.marginMm * 2;
  const heightMm = maxY - minY + options.marginMm * 2;

  const cutLengthMm = Math.min(60, Math.max(20, options.exposedLengthMm + options.boardThicknessMm + options.allowanceMm));
  const pegs: Peg[] = kept.map((p, index) => ({
    id: `peg_${idPrefix}_${index + 1}`,
    role: 'form',
    xMm: p.x,
    yMm: p.y,
    diameterMm: options.pegDiameterMm,
    exposedLengthMm: options.exposedLengthMm,
    cutLengthMm
  }));

  const operations: JigOperation[] = [
    { id: `op_${idPrefix}_1`, seq: 1, description: `Cut ${widthMm.toFixed(1)} × ${heightMm.toFixed(1)} mm board from 12 mm MDF; mark datum at lower-left.`, tool: 'saw' },
    {
      id: `op_${idPrefix}_2`,
      seq: 2,
      description: `Mark and drill ${pegs.length} × 6 mm holes at the peg schedule (coordinates in project/jig record).`,
      tool: 'drill',
      pegIds: pegs.map((p) => p.id)
    },
    { id: `op_${idPrefix}_3`, seq: 3, description: `Insert 6 mm nails and cut to the recorded cut length; leave the recorded exposed length above the board.`, tool: 'hammer', pegIds: pegs.map((p) => p.id) },
    { id: `op_${idPrefix}_4`, seq: 4, description: `Form the strand around the pegs in curve order; keep the wire on the outside of each bend.`, tool: 'hand-form', pegIds: pegs.map((p) => p.id) },
    { id: `op_${idPrefix}_5`, seq: 5, description: 'Lift the finished strand off the pegs with pliers; do not lever against the MDF.', tool: 'pliers' }
  ];

  return { widthMm, heightMm, pegs, operations };
}

/* -------------------------------------------------------------------------
 * E25 — smart jig v2.
 *
 * The v1 generator above stays untouched: `jig.generate` still defaults to
 * it. The v2 generator reads the *design*: the named sections of the piece
 * (E24), the bends, wraps, corners and free ends of every wire (path
 * analysis), the parts the wire carries (E21) and the temper of the wire
 * (the mechanics layer). What comes out is a peg board with real roles and
 * real sizes, a derived operation sequence and the bench work that does not
 * belong on the board.
 * ---------------------------------------------------------------------- */

export interface JigV2Options {
  /** The wire diameter of the piece (mm). */
  wireDiameterMm: number;
  /** The minimum bend radius of the wire in its temper (mm). */
  minBendRadiusMm: number;
  /** The exposed length of a peg above the board (mm). */
  exposedLengthMm: number;
  /** The board thickness (mm). */
  boardThicknessMm: number;
  /** The length of the nail above the board (mm). */
  allowanceMm: number;
  /** The diameter of the plain nails (mm). */
  defaultPegDiameterMm: number;
  /** The clearance between the pegs and the edge of the board (mm). */
  edgeMarginMm: number;
  /** The material of the board. */
  boardMaterial: 'MDF' | 'steel' | 'printed';
  /** The number of turns used for a wrapped loop. */
  wrapTurns: number;
}

export const DEFAULT_JIG_V2_OPTIONS: JigV2Options = {
  wireDiameterMm: 0.8,
  minBendRadiusMm: 1.6,
  exposedLengthMm: 18,
  boardThicknessMm: 12,
  allowanceMm: 3,
  defaultPegDiameterMm: 6,
  edgeMarginMm: 10,
  boardMaterial: 'MDF',
  wrapTurns: 3
};

/** One section of the piece and the pegs and bench steps it produced. */
export interface JigSectionResult {
  groupId: string;
  name: string;
  /** The wire paths of the section. */
  curveIds: string[];
  /** The classified path of the section. */
  analysis: PathAnalysis;
  /** The pegs of the section. */
  pegs: Peg[];
  /** The bench steps of the section. */
  benchSteps: BenchStep[];
  /** The advice for the wire of the section. */
  advisory: JigAdvisory;
  /** The cut list entry of the section. */
  cutList?: CutListEntry;
}

export interface GeneratedJigV2 {
  widthMm: number;
  heightMm: number;
  pegs: Peg[];
  operations: JigOperation[];
  benchSteps: BenchStep[];
  advisories: JigAdvisory[];
  sections: JigSectionResult[];
  layout: BoardLayout;
  cutList: CutListEntry[];
  stock: StockRecommendation[];
  warnings: string[];
}

/** The sketch that holds the curves of a section (or of the whole sketch). */
function sectionSketch(project: Project, group: GroupObject | undefined, sketchId?: string): SketchObject {
  const curves: SketchObject['curves'] = {};
  const curveIds: string[] = [];
  if (group) {
    for (const curveId of groupCurveIds(project, group)) {
      for (const object of Object.values(project.objects)) {
        if (object.type !== 'sketch') continue;
        const record = object.curves[curveId];
        if (!record) continue;
        curves[curveId] = record;
        curveIds.push(curveId);
        break;
      }
    }
  } else if (sketchId) {
    const sketch = project.objects[sketchId];
    if (sketch && sketch.type === 'sketch') {
      for (const curveId of sketch.curveIds) {
        curves[curveId] = sketch.curves[curveId];
        curveIds.push(curveId);
      }
    }
  }
  return {
    type: 'sketch',
    id: group ? group.id : (sketchId ?? 'section'),
    name: group ? group.name : 'section',
    curveIds,
    curves,
    confidence: 'Preview'
  };
}

/** The components a section carries. */
function sectionComponents(project: Project, group: GroupObject | undefined): ComponentObject[] {
  if (!group) return allComponents(project);
  return groupComponentIds(project, group)
    .map((id) => project.objects[id])
    .filter((object): object is ComponentObject => !!object && isComponentObject(object));
}

/** Every component of the project. */
function allComponents(project: Project): ComponentObject[] {
  return Object.values(project.objects).filter((object): object is ComponentObject => isComponentObject(object));
}

/**
 * Generate the smart jig of a project.
 *
 * The named sections of the piece are the unit: every section gets its own
 * pegs, its own bench steps and its own line in the cut list. A project
 * without a named section falls back to the whole sketch as one section.
 */
export function generateJigV2(
  project: Project,
  jigId: string,
  options: JigV2Options = DEFAULT_JIG_V2_OPTIONS,
  sketchId?: string
): GeneratedJigV2 {
  const wireSections = namedWireSections(project);
  const sections: JigSectionResult[] = [];
  const pegs: Peg[] = [];
  const benchSteps: BenchStep[] = [];
  const advisories: JigAdvisory[] = [];
  /** The parts a wire section already carries. */
  const coveredComponents = new Set<string>();

  const sectionDefs: { group?: GroupObject; name: string }[] = wireSections.length
    ? wireSections.map((group) => ({ group, name: group.name }))
    : [{ name: 'Sketch' }];

  let pegIndex = 0;
  /** Turn a peg plan into the pegs of the document. */
  const appendPegs = (plan: PegPlan): Peg[] =>
    plan.pegs.map((peg) => ({
      id: `peg_${jigId}_${(pegIndex += 1)}`,
      role: peg.role,
      xMm: peg.xMm,
      yMm: peg.yMm,
      diameterMm: peg.diameterMm,
      exposedLengthMm: peg.exposedLengthMm,
      cutLengthMm: peg.cutLengthMm,
      sourceCurveId: peg.sourceCurveId,
      curveT: peg.curveT,
      bendRadiusMm: peg.bendRadiusMm,
      angleDeg: peg.angleDeg,
      purposeNote: peg.purposeNote,
      requiresBenchWork: peg.requiresBenchWork
    }));

  for (const definition of sectionDefs) {
    const sketch = sectionSketch(project, definition.group, sketchId);
    if (sketch.curveIds.length === 0) continue;
    const analysis = analysePath(sketch);
    const components = sectionComponents(project, definition.group);
    for (const component of components) coveredComponents.add(component.id);
    const plan: PegPlan = planPegs(analysis, components, `${jigId}_s${sections.length + 1}`, {
      wireDiameterMm: options.wireDiameterMm,
      minBendRadiusMm: options.minBendRadiusMm,
      exposedLengthMm: options.exposedLengthMm,
      boardThicknessMm: options.boardThicknessMm,
      allowanceMm: options.allowanceMm,
      defaultPegDiameterMm: options.defaultPegDiameterMm
    });
    const sectionPegs: Peg[] = appendPegs(plan);
    pegs.push(...sectionPegs);

    const steps = benchStepsForSection(
      definition.group?.id ?? sketch.id,
      definition.name,
      analysis,
      components,
      {
        minBendRadiusMm: options.minBendRadiusMm,
        wireDiameterMm: options.wireDiameterMm,
        wrapTurns: options.wrapTurns
      },
      `${jigId}_s${sections.length + 1}`
    );
    benchSteps.push(...steps);

    const advisory = advisoryForWire(definition.group?.id ?? sketch.id, definition.name, analysis, {
      minBendRadiusMm: options.minBendRadiusMm,
      wireDiameterMm: options.wireDiameterMm
    });
    advisories.push(advisory);

    sections.push({
      groupId: definition.group?.id ?? sketch.id,
      name: definition.name,
      curveIds: sketch.curveIds,
      analysis,
      pegs: sectionPegs,
      benchSteps: steps,
      advisory
    });
  }

  // The parts that no wire section carries still have to be worked: a stone
  // in its own group, or a finding that was never grouped, is bench work of
  // the piece.
  const uncovered = allComponents(project).filter((component) => !coveredComponents.has(component.id));
  if (uncovered.length > 0) {
    const emptyAnalysis: PathAnalysis = {
      bends: [],
      runs: [],
      wraps: [],
      terminals: [],
      features: [],
      totalLengthMm: 0,
      curveIds: []
    };
    const steps = benchStepsForSection(
      'project',
      'the piece',
      emptyAnalysis,
      uncovered,
      {
        minBendRadiusMm: options.minBendRadiusMm,
        wireDiameterMm: options.wireDiameterMm,
        wrapTurns: options.wrapTurns
      },
      `${jigId}_project`
    );
    benchSteps.push(...steps);
    // A part that no section carries still needs a seat on the board: the
    // mandrel holds it while the wire is wrapped around it.
    const plan = planPegs(emptyAnalysis, uncovered, `${jigId}_project`, {
      wireDiameterMm: options.wireDiameterMm,
      minBendRadiusMm: options.minBendRadiusMm,
      exposedLengthMm: options.exposedLengthMm,
      boardThicknessMm: options.boardThicknessMm,
      allowanceMm: options.allowanceMm,
      defaultPegDiameterMm: options.defaultPegDiameterMm
    });
    pegs.push(...appendPegs(plan));
  }

  const layout = layoutBoard(
    pegs.map((peg) => ({
      id: peg.id,
      role: peg.role as PlannedPegRole,
      xMm: peg.xMm,
      yMm: peg.yMm,
      diameterMm: peg.diameterMm,
      exposedLengthMm: peg.exposedLengthMm,
      cutLengthMm: peg.cutLengthMm
    })),
    {
      edgeMarginMm: options.edgeMarginMm,
      boardThicknessMm: options.boardThicknessMm,
      material: options.boardMaterial
    }
  );

  const { operations } = buildOperationSequence(jigId, {
    jigName: `${jigId} jig`,
    benchSteps,
    advisories,
    pegs,
    layout
  });

  const cutList = cutListBySection(project);
  for (const section of sections) {
    section.cutList = cutList.find((entry) => entry.groupId === section.groupId);
  }

  return {
    widthMm: layout.widthMm,
    heightMm: layout.heightMm,
    pegs,
    operations,
    benchSteps,
    advisories,
    sections,
    layout,
    cutList,
    stock: stockRecommendation(cutList),
    warnings: layout.warnings
  };
}

