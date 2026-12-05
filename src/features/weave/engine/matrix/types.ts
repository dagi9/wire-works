/**
 * Interlacement matrix — the core data structure of the weave engine.
 *
 * A weave is described by which warp end is up (`U`) or down (`D`) at every
 * crossing with a pick. The matrix is the single source of truth that the
 * geometry solver consumes and that every pattern (draft-based, generated or
 * hand-edited) compiles down to.
 *
 * `rows[pick][end]` — rows are picks in weaving order (top to bottom of the
 * panel), characters are warp ends left to right.
 */
export type CellState = 'U' | 'D';

export const WARP_UP: CellState = 'U';
export const WARP_DOWN: CellState = 'D';

export interface InterlaceMatrix {
  /** Number of picks (weft passes). */
  pickCount: number;
  /** Number of warp ends (base wires). */
  endCount: number;
  /** `rows[pick]` is a string of `pickCount`/`endCount` characters of 'U'/'D'. */
  rows: string[];
}

export function createMatrix(pickCount: number, endCount: number, fill: CellState = WARP_DOWN): InterlaceMatrix {
  if (!Number.isInteger(pickCount) || pickCount < 1) throw new Error('Matrix pick count must be a positive integer');
  if (!Number.isInteger(endCount) || endCount < 1) throw new Error('Matrix end count must be a positive integer');
  const row = fill.repeat(endCount);
  return { pickCount, endCount, rows: Array.from({ length: pickCount }, () => row) };
}

export function cellAt(matrix: InterlaceMatrix, pick: number, end: number): CellState {
  if (pick < 0 || pick >= matrix.pickCount) throw new Error(`Pick index out of range: ${pick}`);
  if (end < 0 || end >= matrix.endCount) throw new Error(`End index out of range: ${end}`);
  const char = matrix.rows[pick][end];
  if (char !== 'U' && char !== 'D') throw new Error(`Corrupt interlacement cell at pick ${pick}, end ${end}`);
  return char;
}

/** Returns a new matrix with one cell changed. */
export function setCell(matrix: InterlaceMatrix, pick: number, end: number, state: CellState): InterlaceMatrix {
  const rows = matrix.rows.slice();
  rows[pick] = rows[pick].slice(0, end) + state + rows[pick].slice(end + 1);
  return { pickCount: matrix.pickCount, endCount: matrix.endCount, rows };
}

export function cloneMatrix(matrix: InterlaceMatrix): InterlaceMatrix {
  return { pickCount: matrix.pickCount, endCount: matrix.endCount, rows: matrix.rows.slice() };
}

export function matrixEquals(a: InterlaceMatrix, b: InterlaceMatrix): boolean {
  if (a.pickCount !== b.pickCount || a.endCount !== b.endCount) return false;
  return a.rows.every((row, i) => row === b.rows[i]);
}

/**
 * True when the interlacement changes between two adjacent warp ends on the
 * same pick — i.e. the weft must transition (dive or rise) in the gap between
 * those two base wires.
 */
export function hasTransitionAt(matrix: InterlaceMatrix, pick: number, end: number): boolean {
  if (end < 0 || end + 1 >= matrix.endCount) return false;
  return cellAt(matrix, pick, end) !== cellAt(matrix, pick, end + 1);
}
