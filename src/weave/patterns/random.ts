import { compileDraft } from '../draft/compile';
import { draftFromMatrix } from '../draft/fromMatrix';
import { treadleLetter, type WeaveDraft } from '../draft/types';
import { checkMatrix, type WeaveDiagnostic, type WeaveRuleOptions } from '../matrix/rules';
import type { InterlaceMatrix } from '../matrix/types';

/**
 * Deterministic pseudo-random generator (mulberry32). The same seed always
 * produces the same weave, which keeps the document command log replayable.
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RandomPatternOptions {
  endCount: number;
  pickCount: number;
  /** Maximum number of attempts before the best candidate is returned with warnings. */
  maxAttempts?: number;
  rules?: WeaveRuleOptions;
}

export interface RandomPatternResult {
  matrix: InterlaceMatrix;
  draft: WeaveDraft;
  seed: number;
  attempts: number;
  diagnostics: WeaveDiagnostic[];
}

function randomInt(rng: () => number, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive) % Math.max(1, maxExclusive);
}

/** Build one random draft: random shafts, random tie-up, random treadling. */
function randomDraft(rng: () => number, endCount: number, pickCount: number): WeaveDraft {
  const shaftCount = Math.min(Math.max(2, Math.min(6, endCount)), endCount);
  const threading: number[] = [];
  // Every shaft must carry at least one end, otherwise the tie-up is pointless.
  const assigned = new Set<number>();
  for (let end = 0; end < endCount; end++) {
    let shaft: number;
    if (assigned.size < shaftCount) {
      const free: number[] = [];
      for (let s = 0; s < shaftCount; s++) if (!assigned.has(s)) free.push(s);
      shaft = free[randomInt(rng, free.length)];
    } else {
      shaft = randomInt(rng, shaftCount);
    }
    assigned.add(shaft);
    threading.push(shaft);
  }

  const treadleCount = Math.min(Math.max(2, Math.min(4, shaftCount + 1)), pickCount);
  const tieUp: Record<string, string[]> = {};
  for (let shaft = 0; shaft < shaftCount; shaft++) tieUp[String(shaft)] = [];

  // Each treadle lifts a non-empty random subset of shafts.
  const treadles: number[][] = [];
  const covered = new Set<number>();
  for (let t = 0; t < treadleCount; t++) {
    const subset: number[] = [];
    for (let shaft = 0; shaft < shaftCount; shaft++) {
      if (rng() < 0.5) subset.push(shaft);
    }
    if (subset.length === 0) subset.push(randomInt(rng, shaftCount));
    treadles.push(subset);
    for (const shaft of subset) covered.add(shaft);
  }
  // Guarantee every shaft is lifted somewhere.
  for (let shaft = 0; shaft < shaftCount; shaft++) {
    if (!covered.has(shaft)) {
      const target = treadles[randomInt(rng, treadles.length)];
      target.push(shaft);
    }
  }
  treadles.forEach((subset, t) => {
    const letter = treadleLetter(t);
    for (const shaft of subset) tieUp[String(shaft)].push(letter);
  });

  const treadling: string[] = [];
  const used = new Set<number>();
  for (let pick = 0; pick < pickCount; pick++) {
    let t = randomInt(rng, treadleCount);
    if (used.size < treadleCount) {
      const free: number[] = [];
      for (let i = 0; i < treadleCount; i++) if (!used.has(i)) free.push(i);
      t = free[randomInt(rng, free.length)];
    }
    used.add(t);
    treadling.push(treadleLetter(t));
  }

  return { threading, tieUp, treadling };
}

/**
 * Generate a random but rule-compliant interlacement.
 *
 * The generator proposes random weaving drafts and keeps the first one that
 * satisfies the structural rules. If no proposal passes within the attempt
 * budget, the best candidate is returned and the remaining problems are
 * reported as diagnostics.
 */
export function generateRandomPattern(seed: number, options: RandomPatternOptions): RandomPatternResult {
  const { endCount, pickCount } = options;
  const maxAttempts = options.maxAttempts ?? 200;
  const rules = options.rules;

  let best: { matrix: InterlaceMatrix; draft: WeaveDraft; diagnostics: WeaveDiagnostic[] } | null = null;
  let bestErrors = Number.POSITIVE_INFINITY;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const rng = createRng((seed + attempt * 0x9e3779b9) >>> 0);
    const draft = randomDraft(rng, endCount, pickCount);
    let matrix: InterlaceMatrix;
    try {
      matrix = compileDraft(draft);
    } catch {
      continue;
    }
    const diagnostics = rules ? checkMatrix(matrix, rules) : [];
    const errors = diagnostics.filter((d) => d.severity === 'error').length;
    const warnings = diagnostics.filter((d) => d.severity === 'warning').length;
    const score = errors * 1000 + warnings;
    if (!best || score < bestErrors) {
      best = { matrix, draft, diagnostics };
      bestErrors = score;
    }
    if (errors === 0 && warnings === 0) {
      return { matrix, draft, seed, attempts: attempt + 1, diagnostics };
    }
  }

  const fallback = best ?? {
    matrix: { pickCount, endCount, rows: Array.from({ length: pickCount }, () => 'D'.repeat(endCount)) },
    draft: { threading: Array.from({ length: endCount }, () => 0), tieUp: { '0': ['A'] }, treadling: Array.from({ length: pickCount }, () => 'A') },
    diagnostics: []
  };

  return {
    matrix: fallback.matrix,
    draft: fallback.draft,
    seed,
    attempts: maxAttempts,
    diagnostics: fallback.diagnostics
  };
}

/** The canonical draft of a matrix (helper used by the command line). */
export function canonicalDraft(matrix: InterlaceMatrix): WeaveDraft {
  return draftFromMatrix(matrix);
}
