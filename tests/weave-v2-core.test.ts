import { describe, expect, it } from 'vitest';
import { compileDraft } from '../src/features/weave/engine/draft/compile';
import { draftFromMatrix } from '../src/features/weave/engine/draft/fromMatrix';
import { formatDraft, parseDraft } from '../src/features/weave/engine/draft/parse';
import { checkMatrix, countTransitions, isMirrored, isPointSymmetric } from '../src/features/weave/engine/matrix/rules';
import { cellAt, matrixEquals, type InterlaceMatrix } from '../src/features/weave/engine/matrix/types';
import {
  BASKET_PATTERN,
  PLAIN_PATTERN,
  SATIN_5_PATTERN,
  TWILL_2_2_PATTERN,
  TWILL_3_1_PATTERN,
  expandMatrix,
  findPattern
} from '../src/features/weave/engine/patterns/library';
import { createRng, generateRandomPattern } from '../src/features/weave/engine/patterns/random';

function upEnds(matrix: InterlaceMatrix, pick: number): number[] {
  const ends: number[] = [];
  for (let end = 0; end < matrix.endCount; end++) if (cellAt(matrix, pick, end) === 'U') ends.push(end);
  return ends;
}

describe('weave v2 — interlacement matrix', () => {
  it('plain weave alternates over and under on every crossing', () => {
    const matrix = PLAIN_PATTERN.build(6, 4);
    expect(matrix.endCount).toBe(6);
    expect(matrix.pickCount).toBe(4);
    expect(upEnds(matrix, 0)).toEqual([0, 2, 4]);
    expect(upEnds(matrix, 1)).toEqual([1, 3, 5]);
    expect(upEnds(matrix, 2)).toEqual([0, 2, 4]);
    // each base wire alternates down the picks
    expect(cellAt(matrix, 0, 0)).toBe('U');
    expect(cellAt(matrix, 1, 0)).toBe('D');
    expect(cellAt(matrix, 2, 0)).toBe('U');
  });

  it('2/2 twill produces a true diagonal (the old twill2 did not)', () => {
    const matrix = TWILL_2_2_PATTERN.build(8, 8);
    // The up-block shifts by exactly one end per pick — that is the wale.
    for (let pick = 0; pick + 1 < matrix.pickCount; pick++) {
      const a = upEnds(matrix, pick);
      const b = upEnds(matrix, pick + 1);
      expect(a).toHaveLength(4);
      expect(b).toHaveLength(4);
      const shifted = a.map((end) => (end + 1) % matrix.endCount).sort((x, y) => x - y);
      expect(b).toEqual(shifted);
    }
    // Two over, two under along every base wire.
    for (let end = 0; end < matrix.endCount; end++) {
      const states = Array.from({ length: matrix.pickCount }, (_, p) => cellAt(matrix, p, end));
      let run = 1;
      for (let i = 1; i < states.length; i++) {
        if (states[i] === states[i - 1]) run++;
        else {
          expect(run).toBeLessThanOrEqual(2);
          run = 1;
        }
      }
      expect(run).toBeLessThanOrEqual(2);
    }
  });

  it('basket weave forms 2x2 blocks', () => {
    const matrix = BASKET_PATTERN.build(4, 4);
    expect(matrix.endCount).toBe(4);
    expect(matrix.pickCount).toBe(4);
    // every 2x2 block is identical to plain weave at half resolution
    expect(matrix.rows[0]).toBe('UUDD');
    expect(matrix.rows[1]).toBe('UUDD');
    expect(matrix.rows[2]).toBe('DDUU');
    expect(matrix.rows[3]).toBe('DDUU');
  });

  it('satin 5 never floats two adjacent base wires over', () => {
    const matrix = SATIN_5_PATTERN.build(10, 5);
    for (let pick = 0; pick < matrix.pickCount; pick++) {
      const ups = upEnds(matrix, pick);
      expect(ups).toHaveLength(2);
      for (let i = 1; i < ups.length; i++) expect(ups[i] - ups[i - 1]).toBeGreaterThan(1);
    }
  });

  it('3/1 twill floats three base wires over', () => {
    const matrix = TWILL_3_1_PATTERN.build(4, 4);
    expect(upEnds(matrix, 0)).toEqual([0, 1, 2]);
  });

  it('expands a matrix into blocks', () => {
    const matrix = PLAIN_PATTERN.build(2, 2);
    const expanded = expandMatrix(matrix, 3);
    expect(expanded.endCount).toBe(6);
    expect(expanded.pickCount).toBe(6);
    expect(expanded.rows[0]).toBe('UUUDDD');
  });

  it('finds patterns by id', () => {
    expect(findPattern('plain')?.id).toBe('plain');
    expect(findPattern('twill2')?.id).toBe('twill2');
    expect(findPattern('nope')).toBeUndefined();
  });
});

describe('weave v2 — weaving draft notation', () => {
  it('compiles the textbook plain weave draft', () => {
    const draft = parseDraft('threading=1,2,1,2 tieup=1:A,2:B treadling=A,B,A,B');
    const matrix = compileDraft(draft);
    expect(upEnds(matrix, 0)).toEqual([0, 2]);
    expect(upEnds(matrix, 1)).toEqual([1, 3]);
  });

  it('derives the canonical plain weave draft from a matrix', () => {
    const draft = draftFromMatrix(PLAIN_PATTERN.build(4, 4));
    expect(draft.threading).toEqual([0, 1, 0, 1]);
    expect(draft.tieUp['0']).toEqual(['A']);
    expect(draft.tieUp['1']).toEqual(['B']);
    expect(draft.treadling).toEqual(['A', 'B', 'A', 'B']);
  });

  it('derives a four-shaft draft for a 2/2 twill', () => {
    const draft = draftFromMatrix(TWILL_2_2_PATTERN.build(4, 4));
    expect(draft.threading).toEqual([0, 1, 2, 3]);
    expect(Object.keys(draft.tieUp)).toHaveLength(4);
    expect(draft.treadling).toHaveLength(4);
    expect(new Set(draft.treadling).size).toBe(4);
  });

  it('round-trips every built-in pattern through a draft', () => {
    const patterns = [PLAIN_PATTERN, TWILL_2_2_PATTERN, BASKET_PATTERN, SATIN_5_PATTERN, TWILL_3_1_PATTERN];
    for (const pattern of patterns) {
      const matrix = pattern.build(8, 8);
      const recompiled = compileDraft(draftFromMatrix(matrix));
      expect(matrixEquals(recompiled, matrix)).toBe(true);
    }
  });

  it('parses and formats the compact draft form', () => {
    const text = 'threading=1,2,3,4 tieup=1:AD,2:AB,3:BC,4:CD treadling=A,B,C,D';
    const draft = parseDraft(text);
    expect(draft.threading).toEqual([0, 1, 2, 3]);
    expect(draft.tieUp['0']).toEqual(['A', 'D']);
    expect(formatDraft(draft)).toBe(text);
  });

  it('rejects malformed drafts', () => {
    expect(() => parseDraft('threading=1,2 tieup=1:A')).toThrow(/treadling/);
    expect(() => parseDraft('threading=1,2 tieup=1:A treadling=A,B')).not.toThrow();
    expect(() => parseDraft('threading=0 tieup=1:A treadling=A')).toThrow(/shaft numbers/);
    expect(() => parseDraft('threading=1 tieup=1:A treadling=A')).not.toThrow();
    expect(() => compileDraft({ threading: [0], tieUp: { '-1': ['A'] }, treadling: ['A'] })).toThrow(/unknown shaft/);
    expect(() => compileDraft({ threading: [-1], tieUp: {}, treadling: ['A'] })).toThrow(/at least one shaft/);
  });
});

describe('weave v2 — structural rules', () => {
  it('flags a matrix with no interlacement', () => {
    const matrix: InterlaceMatrix = { pickCount: 2, endCount: 3, rows: ['UUU', 'UUU'] };
    const diagnostics = checkMatrix(matrix);
    expect(diagnostics.some((d) => d.code === 'no-interlacement' && d.severity === 'error')).toBe(true);
    expect(countTransitions(matrix)).toBe(0);
  });

  it('flags an unbalanced base wire', () => {
    const matrix = PLAIN_PATTERN.build(4, 4);
    const broken = { ...matrix, rows: matrix.rows.map((row) => 'U' + row.slice(1)) };
    const diagnostics = checkMatrix(broken);
    expect(diagnostics.some((d) => d.code === 'unbalanced-end')).toBe(true);
  });

  it('flags a long float', () => {
    const matrix = TWILL_3_1_PATTERN.build(6, 4);
    const diagnostics = checkMatrix(matrix, { maxFloat: 1, requireBalanced: true, requireMirror: false, requireTransitions: true });
    expect(diagnostics.some((d) => d.code === 'warp-float')).toBe(true);
  });

  it('detects panel symmetry', () => {
    // Plain weave is symmetric under a half turn, not under a left-right mirror.
    expect(isPointSymmetric(PLAIN_PATTERN.build(4, 4))).toBe(true);
    expect(isMirrored(PLAIN_PATTERN.build(4, 4))).toBe(false);
    // A twill wale breaks the symmetry.
    expect(isPointSymmetric(TWILL_2_2_PATTERN.build(4, 4))).toBe(false);
  });
});

describe('weave v2 — seeded generator', () => {
  it('is deterministic for a given seed', () => {
    const a = generateRandomPattern(1234, { endCount: 8, pickCount: 8 });
    const b = generateRandomPattern(1234, { endCount: 8, pickCount: 8 });
    expect(matrixEquals(a.matrix, b.matrix)).toBe(true);
    expect(a.draft.treadling).toEqual(b.draft.treadling);
  });

  it('produces different weaves for different seeds', () => {
    const a = generateRandomPattern(1, { endCount: 8, pickCount: 8 });
    const b = generateRandomPattern(2, { endCount: 8, pickCount: 8 });
    expect(matrixEquals(a.matrix, b.matrix)).toBe(false);
  });

  it('produces a rule-compliant interlacement', () => {
    const result = generateRandomPattern(4821, {
      endCount: 8,
      pickCount: 10,
      rules: { maxFloat: 4, requireBalanced: true, requireMirror: false, requireTransitions: true }
    });
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
    expect(countTransitions(result.matrix)).toBeGreaterThan(0);
  });

  it('uses a deterministic PRNG', () => {
    const a = createRng(42);
    const b = createRng(42);
    const first = [a(), a(), a()];
    const second = [b(), b(), b()];
    expect(first).toEqual(second);
    expect(first.every((v) => v >= 0 && v < 1)).toBe(true);
  });
});
