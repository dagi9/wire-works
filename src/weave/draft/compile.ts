import {
  cellAt,
  createMatrix,
  type CellState,
  type InterlaceMatrix
} from '../matrix/types';
import { draftShaftCount, type WeaveDraft } from './types';

/**
 * Compile a weaving draft into an interlacement matrix.
 *
 * A pick lifts every shaft whose tie-up contains that pick's treadle letter.
 * A warp end is up (`U`) when its shaft is lifted, down (`D`) otherwise.
 */
export function compileDraft(draft: WeaveDraft): InterlaceMatrix {
  if (draft.threading.length === 0) throw new Error('Draft needs at least one warp end');
  if (draft.treadling.length === 0) throw new Error('Draft needs at least one pick');

  const shaftCount = draftShaftCount(draft);
  if (shaftCount < 1) throw new Error('Draft needs at least one shaft');

  for (const [end, shaft] of draft.threading.entries()) {
    if (!Number.isInteger(shaft) || shaft < 0 || shaft >= shaftCount) {
      throw new Error(`Draft threading entry ${end} refers to an unknown shaft: ${shaft}`);
    }
  }

  // treadle letter → set of lifted shafts
  const liftByTreadle = new Map<string, Set<number>>();
  for (const [shaftKey, letters] of Object.entries(draft.tieUp)) {
    const shaft = Number(shaftKey);
    if (!Number.isInteger(shaft) || shaft < 0 || shaft >= shaftCount) {
      throw new Error(`Draft tie-up refers to an unknown shaft: ${shaftKey}`);
    }
    for (const letter of letters) {
      let set = liftByTreadle.get(letter);
      if (!set) {
        set = new Set<number>();
        liftByTreadle.set(letter, set);
      }
      set.add(shaft);
    }
  }

  const matrix = createMatrix(draft.treadling.length, draft.threading.length);
  const rows: string[] = [];
  draft.treadling.forEach((letter, pick) => {
    const lifted = liftByTreadle.get(letter) ?? new Set<number>();
    let row = '';
    for (const shaft of draft.threading) row += lifted.has(shaft) ? 'U' : 'D';
    rows.push(row);
  });

  return { pickCount: matrix.pickCount, endCount: matrix.endCount, rows };
}

/** Read one cell of a compiled matrix (convenience for tests and UI). */
export function draftCellState(matrix: InterlaceMatrix, pick: number, end: number): CellState {
  return cellAt(matrix, pick, end);
}
