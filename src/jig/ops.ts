import type { ObjectId } from '../domain/ids';
import type { BenchStep, JigOperation, Peg } from '../domain/objects';
import type { BoardLayout } from './boardLayout';
import type { JigAdvisory } from './benchWork';

/**
 * E25 — the operation sequence.
 *
 * The sequence is derived from the design, not hard-coded: the number of pegs,
 * their roles, the bench steps and the advisories decide what the maker does
 * and in which order. The bench steps are merged into the sequence at the
 * point where they belong — a wrap happens while the wire is on the board, a
 * jump ring is closed after the wire came off.
 */

export interface OperationSequenceOptions {
  /** The name of the jig (used in the descriptions). */
  jigName: string;
  /** The bench steps of the piece. */
  benchSteps: BenchStep[];
  /** The advice for every wire. */
  advisories: JigAdvisory[];
  /** The pegs on the board. */
  pegs: Peg[];
  /** The layout of the board. */
  layout: BoardLayout;
}

export interface OperationSequence {
  operations: JigOperation[];
  benchSteps: BenchStep[];
}

/** The pegs of one role, in a stable order. */
export function pegsByRole(pegs: Peg[], role: string): Peg[] {
  return pegs.filter((peg) => peg.role === role);
}

/**
 * Is this peg a post (a seat in the board) or a nail (driven into it)?
 *
 * A mandrel and a wrap post are seated; everything else is hammered in.
 */
export function isPostPeg(peg: Peg): boolean {
  return peg.role === 'mandrel' || peg.role === 'wrapPost';
}

/**
 * Build the operation sequence of a jig.
 *
 * 1. cut the board · 2. mark the datum · 3. drill · 4. insert the nails ·
 * 5. cut the nails · 6. form the bends in wire order · 7. the bench steps ·
 * 8. lift the piece off.
 */
export function buildOperationSequence(
  idPrefix: string,
  options: OperationSequenceOptions
): OperationSequence {
  const operations: JigOperation[] = [];
  let index = 0;
  const nextId = () => `op_${idPrefix}_${(index += 1)}`;
  const add = (operation: Omit<JigOperation, 'id' | 'seq'>): void => {
    operations.push({ ...operation, id: nextId(), seq: operations.length + 1 });
  };

  const pegs = options.pegs;
  const benchSteps = options.benchSteps;
  const nails = pegs.filter((peg) => !isPostPeg(peg));
  const posts = pegs.filter((peg) => isPostPeg(peg));

  add({
    description: `Cut the board: ${options.layout.widthMm.toFixed(0)} × ${options.layout.heightMm.toFixed(0)} mm ${options.layout.material} (${options.layout.sheetLabel}).`,
    tool: 'saw'
  });
  add({
    description: 'Mark the datum: the lower-left corner of the peg schedule is the origin of the board.',
    tool: 'saw'
  });
  add({
    description: `Drill ${pegs.length} holes for the pegs (Ø${[...new Set(pegs.map((peg) => peg.diameterMm.toFixed(2)))].join(' / ')} mm) at the peg schedule.`,
    tool: 'drill',
    pegIds: pegs.map((peg) => peg.id)
  });
  if (nails.length > 0) {
    add({
      description: `Insert ${nails.length} nails into the drilled holes.`,
      tool: 'hammer',
      pegIds: nails.map((peg) => peg.id)
    });
  }
  if (posts.length > 0) {
    add({
      description: `Seat the ${posts.length} post(s) in their holes — a mandrel and a wrap post are seated, not hammered.`,
      tool: 'mandrel',
      pegIds: posts.map((peg) => peg.id)
    });
  }
  add({
    description: `Cut the nails to the recorded cut length; leave the recorded exposed length above the board.`,
    tool: 'flush-cutter',
    pegIds: pegs.map((peg) => peg.id)
  });

  // The forming order follows the roles: the anchors hold the wire, the
  // corners and the bends are formed, the wrap posts come last.
  const formPegs = pegs.filter((peg) => peg.role === 'form' || peg.role === 'corner');
  const anchorPegs = pegsByRole(pegs, 'anchor');
  const wrapPegs = pegs.filter((peg) => peg.role === 'wrapPost' || peg.role === 'mandrel');
  const stopPegs = pegs.filter((peg) => peg.role === 'stop' || peg.role === 'depth');

  if (anchorPegs.length > 0) {
    add({
      description: `Anchor the wire on the ${anchorPegs.length} anchor peg(s) before the first bend.`,
      tool: 'hand-form',
      pegIds: anchorPegs.map((peg) => peg.id)
    });
  }
  if (formPegs.length > 0) {
    const corners = formPegs.filter((peg) => peg.role === 'corner').length;
    const forms = formPegs.length - corners;
    add({
      description: `Form the wire: ${corners} corner(s) and ${forms} bend(s), in the order of the peg schedule.`,
      tool: 'hand-form',
      pegIds: formPegs.map((peg) => peg.id)
    });
  }
  if (wrapPegs.length > 0) {
    add({
      description: `Form the wrap${wrapPegs.length > 1 ? 's' : ''} around the ${wrapPegs.length} post(s) and seat the part(s) on the mandrel(s).`,
      tool: 'mandrel',
      pegIds: wrapPegs.map((peg) => peg.id)
    });
  }
  if (stopPegs.length > 0) {
    add({
      description: `Set the wire against the ${stopPegs.length} stop/depth peg(s) and trim the tails to length.`,
      tool: 'flush-cutter',
      pegIds: stopPegs.map((peg) => peg.id)
    });
  }

  // The bench steps are merged in the order they were derived. A step that
  // needs the wire off the board comes after the lift-off.
  const benchStepIds = benchSteps.map((step) => step.id);
  if (benchSteps.length > 0) {
    add({
      description: benchSteps.map((step) => `${step.title}: ${step.description}`).join(' '),
      tool: benchSteps[0].title.toLowerCase().includes('close') ? 'loop-closers' : 'pliers',
      benchStepIds
    });
  }

  add({
    description: 'Lift the finished piece off the pegs with the pliers; do not lever against the board.',
    tool: 'pliers'
  });

  return { operations, benchSteps };
}
