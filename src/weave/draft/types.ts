/**
 * Weaving-draft notation — the standard textile way of writing down an
 * interlacement using numbers and letters.
 *
 * - `threading` assigns each warp end (left to right) to a shaft. The numbers
 *   are shaft indices.
 * - `tieUp` lists, for each shaft, the treadle letters that lift it.
 * - `treadling` names the treadle used for each pick, in weaving order.
 *
 * Example — plain weave:
 *   threading  1 2 1 2 1 2
 *   tie-up     1:A  2:B
 *   treadling  A B A B
 *
 * A pick lifts every shaft whose tie-up contains that pick's treadle letter; a
 * warp end is up when its shaft is lifted.
 */
export interface WeaveDraft {
  /** Shaft index (0-based) for each warp end, left to right. */
  threading: number[];
  /** Shaft index (as a string key) → treadle letters that lift it. */
  tieUp: Record<string, string[]>;
  /** Treadle letter used for each pick, in weaving order. */
  treadling: string[];
}

/** Uppercase alphabet used for treadle letters. */
export const TREADLE_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function treadleLetter(index: number): string {
  if (index < 0) throw new Error('Treadle index must be non-negative');
  if (index < 26) return TREADLE_LETTERS[index];
  // Beyond 26 treadles, continue with AA, AB, ... so every draft stays readable.
  const first = Math.floor(index / 26) - 1;
  const second = index % 26;
  return `${TREADLE_LETTERS[first]}${TREADLE_LETTERS[second]}`;
}

export function draftShaftCount(draft: WeaveDraft): number {
  let max = -1;
  for (const shaft of draft.threading) max = Math.max(max, shaft);
  for (const key of Object.keys(draft.tieUp)) max = Math.max(max, Number(key));
  return max + 1;
}
