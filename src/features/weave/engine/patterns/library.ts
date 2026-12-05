import type { InterlaceMatrix } from '../matrix/types';
import { createMatrix } from '../matrix/types';

/** Ids of the built-in patterns. */
export type PatternId = 'plain' | 'twill2' | 'twill2-weft' | 'basket' | 'twill1-3' | 'twill3-1' | 'satin5';

/**
 * The built-in pattern library.
 *
 * Every pattern is defined by its interlacement formula and expanded to the
 * requested size, so a pattern can be generated at any end/pick count. The
 * canonical weaving draft for a pattern is derived from the matrix with
 * `draftFromMatrix`.
 */
export interface PatternSpec {
  id: PatternId;
  label: string;
  description: string;
  /** Build the interlacement for the requested size. */
  build(endCount: number, pickCount: number): InterlaceMatrix;
}

/** Warp-way twill: `over` picks up, then `under` picks down, stepping one end per pick. */
function warpWayTwill(over: number, under: number) {
  const repeat = over + under;
  return (endCount: number, pickCount: number): InterlaceMatrix => {
    const matrix = createMatrix(pickCount, endCount);
    const rows: string[] = [];
    for (let pick = 0; pick < pickCount; pick++) {
      let row = '';
      for (let end = 0; end < endCount; end++) {
        const phase = (((end - pick) % repeat) + repeat) % repeat;
        row += phase < over ? 'U' : 'D';
      }
      rows.push(row);
    }
    return { pickCount, endCount, rows };
  };
}

/** Weft-way twill: the weaving wire floats over `over` base wires, then under `under`. */
function weftWayTwill(over: number, under: number) {
  const repeat = over + under;
  return (endCount: number, pickCount: number): InterlaceMatrix => {
    const matrix = createMatrix(pickCount, endCount);
    const rows: string[] = [];
    for (let pick = 0; pick < pickCount; pick++) {
      let row = '';
      for (let end = 0; end < endCount; end++) {
        const phase = (((end + pick) % repeat) + repeat) % repeat;
        row += phase >= over ? 'U' : 'D';
      }
      rows.push(row);
    }
    return { pickCount, endCount, rows };
  };
}

/** Expand every cell of a matrix into a `factor` × `factor` block. */
export function expandMatrix(matrix: InterlaceMatrix, factor: number): InterlaceMatrix {
  if (!Number.isInteger(factor) || factor < 1) throw new Error('Expansion factor must be a positive integer');
  const rows: string[] = [];
  for (const row of matrix.rows) {
    let expanded = '';
    for (const char of row) expanded += char.repeat(factor);
    for (let i = 0; i < factor; i++) rows.push(expanded);
  }
  return { pickCount: rows.length, endCount: matrix.endCount * factor, rows };
}

/** Satin weave with a step, e.g. 5-end satin with step 2. */
function satin(endSatin: number, step: number) {
  return (endCount: number, pickCount: number): InterlaceMatrix => {
    const matrix = createMatrix(pickCount, endCount);
    const rows: string[] = [];
    for (let pick = 0; pick < pickCount; pick++) {
      let row = '';
      for (let end = 0; end < endCount; end++) {
        const phase = (((end - step * pick) % endSatin) + endSatin) % endSatin;
        row += phase === 0 ? 'U' : 'D';
      }
      rows.push(row);
    }
    return { pickCount, endCount, rows };
  };
}

export const PLAIN_PATTERN: PatternSpec = {
  id: 'plain',
  label: 'Plain weave (1/1)',
  description: 'Every base wire alternates over and under the weaving wire. The simplest true weave.',
  build: warpWayTwill(1, 1)
};

export const TWILL_2_2_PATTERN: PatternSpec = {
  id: 'twill2',
  label: '2/2 twill',
  description: 'Two over, two under, stepping one base wire per pick. Produces the diagonal wale.',
  build: warpWayTwill(2, 2)
};

export const TWILL_2_2_WEFT_PATTERN: PatternSpec = {
  id: 'twill2-weft',
  label: '2/2 weft-way twill',
  description: 'The weaving wire floats over two base wires then under two, stepping one pick per row.',
  build: weftWayTwill(2, 2)
};

export const TWILL_1_3_PATTERN: PatternSpec = {
  id: 'twill1-3',
  label: '1/3 twill',
  description: 'One over, three under. A weft-faced diagonal.',
  build: warpWayTwill(1, 3)
};

export const TWILL_3_1_PATTERN: PatternSpec = {
  id: 'twill3-1',
  label: '3/1 twill',
  description: 'Three over, one under. A warp-faced diagonal.',
  build: warpWayTwill(3, 1)
};

export const BASKET_PATTERN: PatternSpec = {
  id: 'basket',
  label: 'Basket weave (2×2 hopsack)',
  description: 'Plain weave with every cell doubled, giving a checkered block structure.',
  build: (endCount: number, pickCount: number) => {
    const base = warpWayTwill(1, 1)(Math.ceil(endCount / 2), Math.ceil(pickCount / 2));
    return expandMatrix(base, 2);
  }
};

export const SATIN_5_PATTERN: PatternSpec = {
  id: 'satin5',
  label: '5-end satin',
  description: 'Five-end satin with a step of two. Long floats — impractical in wire unless the wires are thick.',
  build: satin(5, 2)
};

export const PATTERN_LIBRARY: PatternSpec[] = [
  PLAIN_PATTERN,
  TWILL_2_2_PATTERN,
  TWILL_2_2_WEFT_PATTERN,
  BASKET_PATTERN,
  TWILL_1_3_PATTERN,
  TWILL_3_1_PATTERN,
  SATIN_5_PATTERN
];

export function findPattern(id: string): PatternSpec | undefined {
  const key = id.trim().toLowerCase();
  return PATTERN_LIBRARY.find((p) => p.id === key);
}

/** Pattern ids plus the alias `twill2` used by the original command line. */
export function patternIds(): string[] {
  return PATTERN_LIBRARY.map((p) => p.id);
}
