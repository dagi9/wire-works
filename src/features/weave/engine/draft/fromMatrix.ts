import type { InterlaceMatrix } from '../matrix/types';
import { treadleLetter, type WeaveDraft } from './types';

/**
 * Derive the canonical weaving draft of any interlacement matrix.
 *
 * Warp ends whose column of up/down states is identical behave identically on
 * the loom, so they can share a shaft. Grouping ends by that signature gives
 * the shaft assignment; grouping picks by the set of shafts they lift gives
 * the treadles. The result is a draft that compiles back to the same matrix.
 */
export function draftFromMatrix(matrix: InterlaceMatrix): WeaveDraft {
  if (matrix.endCount === 0 || matrix.pickCount === 0) throw new Error('Cannot derive a draft from an empty matrix');

  // Shaft per warp end: group ends by their interlacement signature.
  const signatureToShaft = new Map<string, number>();
  const threading: number[] = [];
  for (let end = 0; end < matrix.endCount; end++) {
    const signature = matrix.rows.map((row) => row[end]).join('');
    let shaft = signatureToShaft.get(signature);
    if (shaft === undefined) {
      shaft = signatureToShaft.size;
      signatureToShaft.set(signature, shaft);
    }
    threading.push(shaft);
  }

  // Treadle per pick: group picks by the set of shafts they lift.
  const pickKeyToTreadle = new Map<string, string>();
  const treadling: string[] = [];
  const shaftLetters: string[][] = Array.from({ length: signatureToShaft.size }, () => []);
  matrix.rows.forEach((row, pick) => {
    const lifted: number[] = [];
    for (let end = 0; end < matrix.endCount; end++) {
      if (row[end] === 'U') lifted.push(threading[end]);
    }
    const key = [...new Set(lifted)].sort((a, b) => a - b).join(',');
    let letter = pickKeyToTreadle.get(key);
    if (letter === undefined) {
      letter = treadleLetter(pickKeyToTreadle.size);
      pickKeyToTreadle.set(key, letter);
    }
    treadling.push(letter);
    for (const shaft of new Set(lifted)) shaftLetters[shaft].push(letter);
  });

  const tieUp: Record<string, string[]> = {};
  shaftLetters.forEach((letters, shaft) => {
    tieUp[String(shaft)] = [...new Set(letters)].sort();
  });

  return { threading, tieUp, treadling };
}
