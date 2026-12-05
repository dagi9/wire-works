import type { CellState, InterlaceMatrix } from './matrix/types';
import { cellAt, cloneMatrix, createMatrix, setCell } from './matrix/types';
import type { WeaveDraft } from './draft/types';
import { compileDraft } from './draft/compile';
import { draftFromMatrix } from './draft/fromMatrix';
import { findPattern, PLAIN_PATTERN } from './patterns/library';
import { generateRandomPattern } from './patterns/random';
import { checkMatrix, type WeaveDiagnostic, type WeaveRuleOptions } from './matrix/rules';
import { mapWeaveToCylinder } from './geometry/cylinder';
import { solveCord } from './geometry/cord';
import { solveWhip } from './geometry/whip';
import { CORD_DEFAULTS, WHIP_DEFAULTS, type WeaveTechnique } from './techniques';
import {
  solveWeave,
  type SolvedStrand,
  type SolvedWeave,
  type WeaveDisplacement,
  type WeaveGeometryParams
} from './geometry/solve';
import type { Path3D } from './geometry/path3d';

/** Where the interlacement comes from. */
export type WeaveSource =
  | { kind: 'library'; patternId: string }
  | { kind: 'draft'; draft: WeaveDraft }
  | { kind: 'random'; seed: number };

export interface WeaveRecipeParams {
  /** Length of the panel along X — the direction the picks advance. */
  widthMm: number;
  /** Target band width along Y — the base wires are stacked across it. */
  heightMm: number;
  /** Number of base wires (warp ends). */
  endCount: number;
  /** Number of picks (weaving wires). */
  pickCount: number;
  /** Diameter of the base (foundation) wire. */
  baseWireMm: number;
  /** Diameter of the weaving wire. */
  weaveWireMm: number;
  /** Target minimum bend radius as a multiple of the weaving wire diameter. */
  bendFactor: number;
  /** Extra clearance between touching wires. */
  clearanceMm: number;
  /** Free tail left at each end of the weaving wire. */
  tailMm: number;
  /** Let the base wires bow apart where the weaving wire dives between them. */
  allowBow: boolean;
  /** Radius of the cylinder the panel is wrapped around; null for a flat panel. */
  cylinderRadiusMm: number | null;
  /** Which technique the recipe builds: a woven panel, a twisted cord or a whip-stitch. */
  technique?: WeaveTechnique;
  /** Twisted cord: number of strands in the lay. */
  strandCount?: number;
  /** Twisted cord: diameter of one strand. */
  strandWireMm?: number;
  /** Twisted cord and whip-stitch: diameter of the core the wire is laid around. */
  coreWireMm?: number;
  /** Twisted cord: axial length of one full turn of the lay. */
  layLengthMm?: number;
  /** Twisted cord and whip-stitch: length of the piece along its axis. */
  lengthMm?: number;
  /** Twisted cord: +1 for a right-hand lay, -1 for a left-hand lay. */
  layDirection?: 1 | -1;
  /** Whip-stitch: diameter of the whipping wire. */
  whipWireMm?: number;
  /** Whip-stitch: axial distance between two coils. */
  pitchMm?: number;
  /** Whip-stitch: number of coils. */
  turns?: number;
  /** Whip-stitch: length of the core beyond the whipped section. */
  coreTailMm?: number;
}

export const DEFAULT_RECIPE_PARAMS: WeaveRecipeParams = {
  widthMm: 40,
  heightMm: 30,
  endCount: 8,
  pickCount: 6,
  baseWireMm: 1,
  weaveWireMm: 0.8,
  bendFactor: 2,
  clearanceMm: 0.05,
  tailMm: 5,
  allowBow: true,
  cylinderRadiusMm: null
};

export interface WeaveRecipe {
  source: WeaveSource;
  params: WeaveRecipeParams;
  /** The compiled interlacement. */
  matrix: InterlaceMatrix;
  /** Canonical weaving draft, kept for display and editing. */
  draft: WeaveDraft;
}

/** A hand-drawn path added on top of the weave. */
export interface WeaveAddition {
  id: string;
  role: 'base' | 'weft';
  wireDiameterMm: number;
  path: Path3D;
}

/**
 * The override layer: everything the user changed by hand on top of the
 * parametric recipe. The recipe always stays intact so a parameter change can
 * be replayed on top of the edits.
 */
export interface WeaveOverrides {
  /** Flipped interlacement cells, keyed `pick:end`. */
  cells?: Record<string, CellState>;
  /** Crossings dragged by hand, keyed `pick:end`, with the target position. */
  crossings?: Record<string, { xMm: number; yMm: number }>;
  /** Base wires dragged sideways, keyed by end index. */
  baseWireOffsets?: Record<string, number>;
  /** Paths drawn by hand on top of the weave. */
  additions?: WeaveAddition[];
  /** Picks removed by hand. */
  removedPicks?: number[];
  /** Base wires removed by hand. */
  removedEnds?: number[];
  /** Picks added by hand, with the row of interlacement states. */
  addedPicks?: { index: number; row: string }[];
  /** Base wires added by hand, with the column of interlacement states. */
  addedEnds?: { index: number; column: string }[];
}

/** One hand-made change to the override layer. */
export type WeaveOverridePatch =
  | { kind: 'flipCell'; pick: number; end: number; state: CellState }
  | { kind: 'moveCrossing'; pick: number; end: number; xMm: number; yMm: number }
  | { kind: 'moveBaseWire'; end: number; offsetMm: number }
  | { kind: 'addPath'; addition: WeaveAddition }
  | { kind: 'removePath'; additionId: string }
  | { kind: 'removePick'; pick: number }
  | { kind: 'removeEnd'; end: number }
  | { kind: 'addPick'; index: number; row: string }
  | { kind: 'addEnd'; index: number; column: string };

/** Apply one hand-made change and return the new override layer. */
export function applyOverridePatch(overrides: WeaveOverrides, patch: WeaveOverridePatch): WeaveOverrides {
  const next: WeaveOverrides = {
    ...overrides,
    cells: overrides.cells ? { ...overrides.cells } : undefined,
    crossings: overrides.crossings ? { ...overrides.crossings } : undefined,
    baseWireOffsets: overrides.baseWireOffsets ? { ...overrides.baseWireOffsets } : undefined,
    additions: overrides.additions ? [...overrides.additions] : undefined,
    removedPicks: overrides.removedPicks ? [...overrides.removedPicks] : undefined,
    removedEnds: overrides.removedEnds ? [...overrides.removedEnds] : undefined,
    addedPicks: overrides.addedPicks ? [...overrides.addedPicks] : undefined,
    addedEnds: overrides.addedEnds ? [...overrides.addedEnds] : undefined
  };
  switch (patch.kind) {
    case 'flipCell':
      next.cells = { ...next.cells, [cellKey(patch.pick, patch.end)]: patch.state };
      break;
    case 'moveCrossing':
      next.crossings = { ...next.crossings, [cellKey(patch.pick, patch.end)]: { xMm: patch.xMm, yMm: patch.yMm } };
      break;
    case 'moveBaseWire':
      next.baseWireOffsets = { ...next.baseWireOffsets, [String(patch.end)]: patch.offsetMm };
      break;
    case 'addPath':
      next.additions = [...(next.additions ?? []).filter((a) => a.id !== patch.addition.id), patch.addition];
      break;
    case 'removePath':
      next.additions = (next.additions ?? []).filter((a) => a.id !== patch.additionId);
      break;
    case 'removePick':
      next.removedPicks = [...(next.removedPicks ?? []).filter((p) => p !== patch.pick), patch.pick];
      break;
    case 'removeEnd':
      next.removedEnds = [...(next.removedEnds ?? []).filter((e) => e !== patch.end), patch.end];
      break;
    case 'addPick':
      next.addedPicks = [...(next.addedPicks ?? []).filter((p) => p.index !== patch.index), patch];
      break;
    case 'addEnd':
      next.addedEnds = [...(next.addedEnds ?? []).filter((e) => e.index !== patch.index), patch];
      break;
  }
  return next;
}

export function emptyOverrides(): WeaveOverrides {
  return {};
}

export function cellKey(pick: number, end: number): string {
  return `${pick}:${end}`;
}

/** Compile a source into an interlacement matrix. */
export function matrixFromSource(source: WeaveSource, endCount: number, pickCount: number): InterlaceMatrix {
  if (source.kind === 'library') {
    const pattern = findPattern(source.patternId) ?? PLAIN_PATTERN;
    return pattern.build(endCount, pickCount);
  }
  if (source.kind === 'draft') {
    return compileDraft(source.draft);
  }
  return generateRandomPattern(source.seed, { endCount, pickCount }).matrix;
}

/** Build a recipe from a source and parameters. */
export function buildRecipe(source: WeaveSource, params: WeaveRecipeParams): WeaveRecipe {
  const matrix = matrixFromSource(source, params.endCount, params.pickCount);
  return { source, params, matrix, draft: draftFromMatrix(matrix) };
}

/** Apply the structural overrides (flipped cells, removed and added rows and columns). */
export function matrixWithOverrides(recipe: WeaveRecipe, overrides: WeaveOverrides): InterlaceMatrix {
  let matrix = cloneMatrix(recipe.matrix);
  for (const [key, state] of Object.entries(overrides.cells ?? {})) {
    const [pickText, endText] = key.split(':');
    const pick = Number(pickText);
    const end = Number(endText);
    if (!Number.isInteger(pick) || !Number.isInteger(end)) continue;
    if (pick < 0 || pick >= matrix.pickCount || end < 0 || end >= matrix.endCount) continue;
    matrix = setCell(matrix, pick, end, state);
  }
  const removedPicks = new Set(overrides.removedPicks ?? []);
  const removedEnds = new Set(overrides.removedEnds ?? []);
  if (removedPicks.size > 0 || removedEnds.size > 0) {
    const keptPicks: number[] = [];
    const keptEnds: number[] = [];
    for (let pick = 0; pick < matrix.pickCount; pick++) if (!removedPicks.has(pick)) keptPicks.push(pick);
    for (let end = 0; end < matrix.endCount; end++) if (!removedEnds.has(end)) keptEnds.push(end);
    if (keptPicks.length > 0 && keptEnds.length > 0) {
      const rows = keptPicks.map((pick) => keptEnds.map((end) => cellAt(matrix, pick, end)).join(''));
      matrix = { pickCount: rows.length, endCount: keptEnds.length, rows };
    }
  }

  // Added columns first, so a new pick can carry the new state.
  for (const added of overrides.addedEnds ?? []) {
    const column = added.column.slice(0, matrix.pickCount).padEnd(matrix.pickCount, 'D');
    const rows = matrix.rows.map((row, pick) => row.slice(0, added.index) + column[pick] + row.slice(added.index));
    matrix = { ...matrix, endCount: matrix.endCount + 1, rows };
  }
  for (const added of overrides.addedPicks ?? []) {
    const row = added.row.slice(0, matrix.endCount).padEnd(matrix.endCount, 'D');
    const index = Math.max(0, Math.min(matrix.pickCount, added.index));
    const rows = [...matrix.rows.slice(0, index), row, ...matrix.rows.slice(index)];
    matrix = { ...matrix, pickCount: rows.length, rows };
  }
  return matrix;
}

export interface SolvedRecipe {
  weave: SolvedWeave;
  /** The interlacement after the structural overrides were applied. */
  matrix: InterlaceMatrix;
  diagnostics: WeaveDiagnostic[];
}

/**
 * Solve the geometry of a recipe with its override layer applied.
 *
 * Crossings dragged by hand pull the base wire sideways where they sit, which
 * is how the physical panel behaves when you tug a single crossing.
 *
 * A recipe that builds a twisted cord or a whip-stitch is solved by its own
 * solver; the result has the same shape, so everything downstream — the
 * renderer, the cut list, the exports, the physical test — works on all three
 * without knowing which one it is.
 */
export function solveRecipe(recipe: WeaveRecipe, overrides: WeaveOverrides = emptyOverrides()): SolvedRecipe {
  const technique = recipe.params.technique ?? 'weave';
  if (technique === 'cord') return solveCordRecipe(recipe, overrides);
  if (technique === 'whip') return solveWhipRecipe(recipe, overrides);

  const matrix = matrixWithOverrides(recipe, overrides);
  const params: WeaveGeometryParams = {
    widthMm: recipe.params.widthMm,
    heightMm: recipe.params.heightMm,
    baseWireMm: recipe.params.baseWireMm,
    weaveWireMm: recipe.params.weaveWireMm,
    bendFactor: recipe.params.bendFactor,
    clearanceMm: recipe.params.clearanceMm,
    tailMm: recipe.params.tailMm,
    allowBow: recipe.params.allowBow
  };

  const first = solveWeave(matrix, params);
  const displacement = buildDisplacement(first, overrides, recipe.params);
  const second = displacement ? solveWeave(matrix, params, { displacement }) : first;
  const weave = recipe.params.cylinderRadiusMm
    ? mapWeaveToCylinder(second, recipe.params.cylinderRadiusMm)
    : second;

  return {
    weave: withAdditions(weave, overrides),
    matrix,
    diagnostics: weave.diagnostics
  };
}

/** The hand-drawn paths that were laid on top of the weave. */
function withAdditions(weave: SolvedWeave, overrides: WeaveOverrides): SolvedWeave {
  const additions = overrides.additions ?? [];
  if (additions.length === 0) return weave;
  const strands = [...weave.strands];
  for (const addition of additions) {
    strands.push({
      id: addition.id,
      role: addition.role,
      index: strands.filter((strand) => strand.role === addition.role).length,
      wireDiameterMm: addition.wireDiameterMm,
      lengthMm: addition.path.lengthMm,
      path: addition.path
    });
  }
  return { ...weave, strands };
}

/** Solve a twisted cord. */
function solveCordRecipe(recipe: WeaveRecipe, overrides: WeaveOverrides): SolvedRecipe {
  const params = recipe.params;
  const weave = solveCord({
    strandCount: params.strandCount ?? CORD_DEFAULTS.strandCount,
    strandWireMm: params.strandWireMm ?? CORD_DEFAULTS.strandWireMm,
    coreWireMm: params.coreWireMm ?? CORD_DEFAULTS.coreWireMm,
    layLengthMm: params.layLengthMm ?? CORD_DEFAULTS.layLengthMm,
    lengthMm: params.lengthMm ?? CORD_DEFAULTS.lengthMm,
    direction: params.layDirection ?? CORD_DEFAULTS.layDirection,
    clearanceMm: params.clearanceMm,
    bendFactor: params.bendFactor,
    tailMm: params.tailMm
  });
  return {
    weave: withAdditions(weave, overrides),
    matrix: recipe.matrix,
    diagnostics: weave.diagnostics
  };
}

/** Solve a whip-stitch. */
function solveWhipRecipe(recipe: WeaveRecipe, overrides: WeaveOverrides): SolvedRecipe {
  const params = recipe.params;
  const weave = solveWhip({
    coreWireMm: params.coreWireMm ?? WHIP_DEFAULTS.coreWireMm,
    whipWireMm: params.whipWireMm ?? WHIP_DEFAULTS.whipWireMm,
    pitchMm: params.pitchMm ?? WHIP_DEFAULTS.pitchMm,
    turns: params.turns ?? WHIP_DEFAULTS.turns,
    coreTailMm: params.coreTailMm ?? WHIP_DEFAULTS.coreTailMm,
    tailMm: params.tailMm,
    clearanceMm: params.clearanceMm,
    bendFactor: params.bendFactor
  });
  return {
    weave: withAdditions(weave, overrides),
    matrix: recipe.matrix,
    diagnostics: weave.diagnostics
  };
}

function buildDisplacement(
  solved: SolvedWeave,
  overrides: WeaveOverrides,
  params: WeaveRecipeParams
): WeaveDisplacement | undefined {
  const offsets: Record<number, number> = {};
  for (const [key, value] of Object.entries(overrides.baseWireOffsets ?? {})) {
    const end = Number(key);
    if (Number.isInteger(end)) offsets[end] = value;
  }

  const bumps: { end: number; xMm: number; dyMm: number; halfWidthMm: number }[] = [];
  for (const [key, target] of Object.entries(overrides.crossings ?? {})) {
    const [pickText, endText] = key.split(':');
    const pick = Number(pickText);
    const end = Number(endText);
    const crossing = solved.crossings.find((c) => c.pickIndex === pick && c.endIndex === end);
    if (!crossing) continue;
    const dy = target.yMm - crossing.yMm;
    if (Math.abs(dy) < 1e-9) continue;
    const halfWidth = Math.max(params.weaveWireMm * 2, solved.pickSpacingMm * 0.75);
    bumps.push({ end, xMm: crossing.xMm, dyMm: dy, halfWidthMm: halfWidth });
  }

  if (Object.keys(offsets).length === 0 && bumps.length === 0) return undefined;
  return { offsets, bumps };
}

/** Serialisable strand record stored in the document. */
export interface WeaveStrandRecord {
  id: string;
  role: 'base' | 'weft';
  index: number;
  wireDiameterMm: number;
  lengthMm: number;
  path: Path3D;
}

export function strandRecords(weave: SolvedWeave): WeaveStrandRecord[] {
  return weave.strands.map((strand: SolvedStrand) => ({
    id: strand.id,
    role: strand.role,
    index: strand.index,
    wireDiameterMm: strand.wireDiameterMm,
    lengthMm: strand.lengthMm,
    path: strand.path
  }));
}

/** The default parameters of a technique, so switching never leaves stale numbers. */
export function techniqueDefaults(technique: WeaveTechnique): Partial<WeaveRecipeParams> {
  if (technique === 'cord') return { ...CORD_DEFAULTS };
  if (technique === 'whip') return { ...WHIP_DEFAULTS };
  return {};
}

/** A default interlacement for an empty recipe. */
export function emptyMatrix(endCount: number, pickCount: number): InterlaceMatrix {
  return createMatrix(pickCount, endCount);
}
