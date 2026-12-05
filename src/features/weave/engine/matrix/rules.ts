import type { CellState, InterlaceMatrix } from '../matrix/types';
import { cellAt } from '../matrix/types';

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface WeaveDiagnostic {
  severity: DiagnosticSeverity;
  /** Stable machine-readable code, e.g. `weft-gap-too-tight`. */
  code: string;
  message: string;
  /** Optional actionable suggestion shown as a one-click fix. */
  fix?: string;
}

export interface WeaveRuleOptions {
  /** Maximum number of consecutive crossings a single wire may float over. */
  maxFloat: number;
  /** Every warp end must be up at least once and down at least once. */
  requireBalanced: boolean;
  /** The panel must mirror about its vertical centre line. */
  requireMirror: boolean;
  /** The interlacement must actually change somewhere. */
  requireTransitions: boolean;
}

export const DEFAULT_RULE_OPTIONS: WeaveRuleOptions = {
  maxFloat: 3,
  requireBalanced: true,
  requireMirror: false,
  requireTransitions: true
};

/** Longest run of identical states in a sequence. */
function longestRun(states: CellState[]): number {
  let best = 0;
  let current = 0;
  let previous: CellState | null = null;
  for (const state of states) {
    current = state === previous ? current + 1 : 1;
    previous = state;
    if (current > best) best = current;
  }
  return best;
}

/** True when the matrix equals its own left-right mirror. */
export function isMirrored(matrix: InterlaceMatrix): boolean {
  for (const row of matrix.rows) {
    for (let end = 0; end < matrix.endCount; end++) {
      if (row[end] !== row[matrix.endCount - 1 - end]) return false;
    }
  }
  return true;
}

/**
 * True when the panel is symmetric under a 180° rotation — the symmetry a
 * mirrored pair of earrings needs. A plain weave is point symmetric even
 * though its left-right mirror is not, because the interlacement alternates.
 */
export function isPointSymmetric(matrix: InterlaceMatrix): boolean {
  for (let pick = 0; pick < matrix.pickCount; pick++) {
    const mirroredPick = matrix.pickCount - 1 - pick;
    const row = matrix.rows[pick];
    const mirroredRow = matrix.rows[mirroredPick];
    for (let end = 0; end < matrix.endCount; end++) {
      if (row[end] !== mirroredRow[matrix.endCount - 1 - end]) return false;
    }
  }
  return true;
}

/** Number of interlacement changes (weft transitions) across the whole panel. */
export function countTransitions(matrix: InterlaceMatrix): number {
  let total = 0;
  for (let pick = 0; pick < matrix.pickCount; pick++) {
    for (let end = 0; end + 1 < matrix.endCount; end++) {
      if (cellAt(matrix, pick, end) !== cellAt(matrix, pick, end + 1)) total++;
    }
  }
  return total;
}

/**
 * Check an interlacement against the physical rules of woven wire.
 *
 * These checks are about the *structure* of the weave; the clearance and bend
 * radius rules for the wire geometry live in `geometry/clearance.ts`.
 */
export function checkMatrix(matrix: InterlaceMatrix, options: WeaveRuleOptions = DEFAULT_RULE_OPTIONS): WeaveDiagnostic[] {
  const diagnostics: WeaveDiagnostic[] = [];

  if (options.requireTransitions) {
    const transitions = countTransitions(matrix);
    if (transitions === 0) {
      diagnostics.push({
        severity: 'error',
        code: 'no-interlacement',
        message: 'The interlacement never changes — every wire runs straight through, so nothing is woven.',
        fix: 'Pick a pattern with over/under crossings, such as plain or a twill.'
      });
    }
  }

  // Warp-side floats: one base wire passing over or under several picks.
  for (let end = 0; end < matrix.endCount; end++) {
    const states: CellState[] = [];
    for (let pick = 0; pick < matrix.pickCount; pick++) states.push(cellAt(matrix, pick, end));
    const run = longestRun(states);
    if (run > options.maxFloat) {
      diagnostics.push({
        severity: 'warning',
        code: 'warp-float',
        message: `Base wire ${end + 1} floats over ${run} consecutive crossings (limit ${options.maxFloat}). Long floats sit loose in wire and will not lock.`,
        fix: `Raise maxFloat to ${run} or choose a pattern with shorter floats.`
      });
    }
  }

  // Weft-side floats: the weaving wire passing over or under several base wires.
  for (let pick = 0; pick < matrix.pickCount; pick++) {
    const states: CellState[] = [];
    for (let end = 0; end < matrix.endCount; end++) states.push(cellAt(matrix, pick, end));
    const run = longestRun(states);
    if (run > options.maxFloat) {
      diagnostics.push({
        severity: 'warning',
        code: 'weft-float',
        message: `Pick ${pick + 1} runs over ${run} consecutive base wires (limit ${options.maxFloat}). A long weft float cannot grip in wire.`,
        fix: `Raise maxFloat to ${run} or choose a pattern with shorter floats.`
      });
    }
  }

  if (options.requireBalanced) {
    for (let end = 0; end < matrix.endCount; end++) {
      let ups = 0;
      for (let pick = 0; pick < matrix.pickCount; pick++) if (cellAt(matrix, pick, end) === 'U') ups++;
      if (ups === 0 || ups === matrix.pickCount) {
        diagnostics.push({
          severity: 'warning',
          code: 'unbalanced-end',
          message: `Base wire ${end + 1} is ${ups === 0 ? 'always under' : 'always over'} the weaving wire. It is laid in rather than woven in.`,
          fix: 'Use a pattern where every base wire alternates, or accept this as a laid element.'
        });
      }
    }
  }

  if (options.requireMirror && !isPointSymmetric(matrix)) {
    diagnostics.push({
      severity: 'warning',
      code: 'not-mirrored',
      message: 'The panel is not symmetrical under a half turn, so a mirrored pair would not match.',
      fix: 'Mirror the draft or remove the symmetry requirement.'
    });
  }

  return diagnostics;
}
