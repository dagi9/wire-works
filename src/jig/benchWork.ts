import type { ObjectId } from '../domain/ids';
import type { BenchStep } from '../domain/objects';
import type { ComponentObject } from '../domain/components';
import type { PathAnalysis } from './pathAnalysis';
import { WRAP_TURN_MAX, WRAP_TURN_MIN } from '../domain/wireMechanics';
import type { Vec2 } from '../math/vector';

/**
 * E25 — bench work.
 *
 * Not every wire is peg work. A jump ring is closed at the bench, a stone is
 * wrapped by hand, an earring hook is bought and attached. The planner has to
 * say so, and the maker has to be able to disagree (D5).
 *
 * The verdict model comes from the prototype's jig builder
 * (`reference/prototype/src/jig-builder.ts`): every wire gets a verdict —
 * `freehand`, `jig-recommended` or `jig-required` — with a reason and the
 * number of pegs it needs. The logic is ported, the code is not.
 */

/** What the maker should do with a wire. */
export type JigVerdict = 'freehand' | 'jig-recommended' | 'jig-required';

/** The kind of jig the wire needs. */
export type JigType = 'peg-board' | 'multi-level';

export interface JigAdvisory {
  /** The wire, the section or the part the advice is about. */
  subjectId: ObjectId;
  /** A readable name for the subject. */
  name: string;
  verdict: JigVerdict;
  /** Why the maker gets this advice. */
  reason: string;
  jigType: JigType;
  /** How many pegs the advice needs on the board. */
  pegCount: number;
  /** The confidence of the rule that produced the advice. */
  confidence: 'Heuristic' | 'Exact' | 'Measured';
}

export interface BenchWorkOptions {
  /** The minimum bend radius of the wire in its temper (mm). */
  minBendRadiusMm: number;
  /** The wire diameter (mm). */
  wireDiameterMm: number;
  /** The number of turns used for a wrapped loop. */
  wrapTurns?: number;
}

export interface BenchWorkResult {
  /** The bench steps, in the order they have to be done. */
  steps: BenchStep[];
  /** The advice for every wire of the piece. */
  advisories: JigAdvisory[];
}

/** The wire length a wrap around a post of the given diameter consumes. */
export function wrapConsumptionMm(wireDiameterMm: number, postDiameterMm: number, turns = 3): number {
  return turns * Math.PI * (postDiameterMm + wireDiameterMm);
}

/**
 * The solution of a wrap around a post.
 *
 * Ported from the prototype's `solveWireWrap`: the centreline of the wrap
 * around the post, the length of every segment, the order in which the pegs
 * are released and the notes for the maker.
 */
export interface WrapSolution {
  /** The centreline of the wrap (mm, document space). */
  wirePath: Vec2[];
  /** The length of every segment of the path (mm). */
  segmentLengths: number[];
  /** The order in which the pegs are released. */
  releaseOrder: ObjectId[];
  /** The notes for the maker. */
  toolNotes: string[];
  /** The wire the wrap consumes (mm). */
  consumedLengthMm: number;
}

/**
 * Solve the wrap around a post.
 *
 * The wire wraps the post *and* itself, so one turn is π × (post Ø + wire Ø).
 */
export function solveWrap(
  post: { id: ObjectId; xMm: number; yMm: number; diameterMm: number },
  wireDiameterMm: number,
  turns = 3,
  releaseOrder: ObjectId[] = []
): WrapSolution {
  const radius = post.diameterMm / 2 + wireDiameterMm / 2;
  const path: Vec2[] = [];
  const samples = Math.max(8, turns * 8);
  for (let i = 0; i <= samples; i += 1) {
    const angle = (i / samples) * turns * 2 * Math.PI;
    path.push({ x: post.xMm + Math.cos(angle) * radius, y: post.yMm + Math.sin(angle) * radius });
  }
  const segmentLengths: number[] = [];
  for (let i = 1; i < path.length; i += 1) {
    segmentLengths.push(Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  }
  return {
    wirePath: path,
    segmentLengths,
    releaseOrder: [...releaseOrder].reverse(),
    toolNotes: [
      `Wrap ${turns} turn(s) around the Ø${post.diameterMm.toFixed(2)} mm post (workshop rule: ${WRAP_TURN_MIN}–${WRAP_TURN_MAX} turns)`
    ],
    consumedLengthMm: wrapConsumptionMm(wireDiameterMm, post.diameterMm, turns)
  };
}

/**
 * The bench steps of one section.
 *
 * Every rule produces a step with a reason and a confidence. The rules are
 * heuristics — they come from workshop practice, not from a measurement — so
 * the steps carry the `Heuristic` label and the maker can switch them off.
 */
export function benchStepsForSection(
  sectionId: ObjectId,
  sectionName: string,
  analysis: PathAnalysis,
  components: ComponentObject[],
  options: BenchWorkOptions,
  idPrefix: string
): BenchStep[] {
  const steps: BenchStep[] = [];
  let index = 0;
  const nextId = () => `bench_${idPrefix}_${(index += 1)}`;
  const addStep = (step: Omit<BenchStep, 'id' | 'seq' | 'confidence'> & { confidence?: BenchStep['confidence'] }) => {
    steps.push({
      ...step,
      id: nextId(),
      seq: steps.length + 1,
      confidence: step.confidence ?? 'Heuristic'
    });
  };

  // A closed loop of wire is closed at the bench, not on the board.
  const wrapTurns = options.wrapTurns ?? WRAP_TURN_MIN;
  for (const wrap of analysis.wraps) {
    addStep({
      title: 'Close the loop',
      description:
        `Close the loop of wire with two pliers (or loop-closers): overlap the ends by one wire diameter, open both ends sideways and bring them together. If the loop is a wrapped loop, wrap the tail ${wrapTurns} time(s) around the post (workshop rule: ${WRAP_TURN_MIN}–${WRAP_TURN_MAX}).`,
      reason: `The path ${sectionName} returns to its start — a closed loop has to be closed by hand.`,
      subjectId: wrap.curveId
    });
  }

  // Stones: the wire is wrapped around the stone by hand on the mandrel.
  for (const component of components) {
    if (component.type !== 'stone') continue;
    addStep({
      title: `Wrap the wire around ${component.name}`,
      description: `Hold the stone on the mandrel and wrap the wire around it, keeping the wire on the girdle and the turns tight.`,
      reason: `A stone of ${component.widthMm.toFixed(1)} × ${component.heightMm.toFixed(1)} mm cannot be peg-formed — it is wrapped by hand.`,
      subjectId: component.id
    });
  }

  // Beads: the wire passes through the bore.
  for (const component of components) {
    if (component.type !== 'bead') continue;
    addStep({
      title: `Thread the bead ${component.name}`,
      description: `Thread the wire through the Ø${component.holeDiameterMm.toFixed(2)} mm bore before the wire is formed.`,
      reason: `The wire passes through the bead — the bead has to be on the wire before the path is closed.`,
      subjectId: component.id
    });
  }

  // Findings: bought parts that are attached, not made.
  //
  // A piece often carries two of the same finding (a pair of ear wires). Two
  // bench steps that read the same are indistinguishable at the bench, so
  // every finding names itself: "Ear wire 20 g (2 of 2)".
  const findingTotals = new Map<string, number>();
  for (const component of components) {
    if (component.type !== 'finding') continue;
    findingTotals.set(component.findingType, (findingTotals.get(component.findingType) ?? 0) + 1);
  }
  const findingSeen = new Map<string, number>();
  for (const component of components) {
    if (component.type !== 'finding') continue;
    const seen = (findingSeen.get(component.findingType) ?? 0) + 1;
    findingSeen.set(component.findingType, seen);
    const total = findingTotals.get(component.findingType) ?? 1;
    const label = total > 1 ? `${component.name} (${seen} of ${total})` : component.name;
    if (component.findingType === 'jump-ring') {
      addStep({
        title: `Close the jump ring`,
        description: `Open the ${label} sideways with two pliers, slip it through the eye and close it — never twist the ends apart.`,
        reason: `A jump ring is a cold mechanical closure: it is opened and closed, never soldered.`,
        subjectId: component.id
      });
      continue;
    }
    if (component.findingType === 'earring-hook') {
      addStep({
        title: `Attach the earring hook`,
        description: `Hang the ${label} on a jump ring and close the ring around the loop of the section.`,
        reason: `An earring hook is a purchased finding: it is attached, not formed.`,
        subjectId: component.id
      });
      continue;
    }
    if (component.findingType === 'bail') {
      addStep({
        title: `Attach the bail`,
        description: `Slip the ${label} over the wire and press it closed with the bail pliers.`,
        reason: `A bail is a purchased finding: it is attached, not formed.`,
        subjectId: component.id
      });
      continue;
    }
    addStep({
      title: `Attach the ${component.findingType}`,
      description: `Attach the ${label} to the finished section.`,
      reason: `A finding is a purchased part: it is attached at the bench, not formed on the board.`,
      subjectId: component.id
    });
  }

  // Resin: a pour that has to happen after the wire is in place.
  for (const component of components) {
    if (component.type !== 'resin') continue;
    addStep({
      title: `Pour the resin ${component.name}`,
      description: `Pour the resin into the cavity of ${component.name} in the planned layers and cure each layer before the next.`,
      reason: `The resin is a volume that has to be poured around the wire — the wire must be in place first.`,
      subjectId: component.id
    });
  }

  return steps;
}

/**
 * The advice for one wire: can it be peg-formed, should it be, or is it hand
 * work?
 *
 * Ported from the prototype's `generateJigAdvisory`: the number of tight
 * bends decides the verdict, a closed short path needs a post, and the peg
 * count follows from the bends.
 */
export function advisoryForWire(
  subjectId: ObjectId,
  name: string,
  analysis: PathAnalysis,
  options: BenchWorkOptions
): JigAdvisory {
  const tightBends = analysis.bends.filter(
    (bend) => bend.radiusMm !== undefined && bend.radiusMm < options.minBendRadiusMm * 1.5
  ).length;
  const hasWrap = analysis.wraps.length > 0;
  const pegCount = analysis.bends.length + analysis.wraps.length * 2 + analysis.terminals.length;

  let verdict: JigVerdict = 'freehand';
  let reason = 'Suitable for freehand work';
  if (tightBends > 0) {
    verdict = 'jig-required';
    reason = `${tightBends} bend(s) are tighter than the wire can hold by hand (R < ${(options.minBendRadiusMm * 1.5).toFixed(2)} mm)`;
  } else if (analysis.bends.length > 2) {
    verdict = 'jig-recommended';
    reason = 'Bend analysis suggests jig';
  }
  const jigType: JigType = tightBends > 0 || hasWrap ? 'multi-level' : 'peg-board';
  if (hasWrap && verdict === 'freehand') {
    verdict = 'jig-recommended';
    reason = 'The path closes on itself — a wrap post makes the wrap repeatable';
  }

  return {
    subjectId,
    name,
    verdict,
    reason,
    jigType,
    pegCount,
    confidence: 'Heuristic'
  };
}
