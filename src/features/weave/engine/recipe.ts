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
import { solveShapeWeave } from './geometry/shapeWeave';
import { shapeFillCounts, solveFillShapeWeave } from './geometry/shapeFillWeave';
import { solveSmartShapeWeave } from './geometry/smartShapeWeave';
import type { ShapeOutline } from './geometry/outline';
import { CORD_DEFAULTS, SHAPE_DEFAULTS, WHIP_DEFAULTS, type WeaveTechnique, type ShapeWeaveMode } from './techniques';
import {
  solveWeave,
  type SolvedStrand,
  type SolvedWeave,
  type WeaveDisplacement,
  type WeaveGeometryParams
} from './geometry/solve';
import type { Path3D } from './geometry/path3d';
import {
  applyStrandEdit,
  applyWireShape,
  strandEditIdentity,
  type WeaveStrandEdit,
  type WeaveWireShape
} from './geometry/strandEdit';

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
  /** Shape weave: how the weaving wire crosses the base wires. */
  shapeMode?: ShapeWeaveMode;
  /** Shape weave: distance between two neighbouring base wires, across the stack. */
  stackPitchMm?: number;
  /** Shape weave: distance between neighbouring base wires — across the stack in outline mode, across the shape in fill mode. */
  nestStepMm?: number;
  /** Shape weave: 'fill' = base wires fill the shape interior; 'outline' = base wires nest along the contour. */
  layout?: 'fill' | 'outline';
  /** Shape weave: the shape the base wires are bent into. */
  outline?: ShapeOutline;
  /** Shape weave: follow the sketch when the outline is rebuilt. */
  followSketch?: boolean;
  /** Smart-object semantics: fixed stations and edited bases resolved before wefts. */
  shapeSemanticsVersion?: 2;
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
  /**
   * Hand-made 3D edits of the strands — the contents of the "smart object".
   *
   * The edits are deltas that are applied again after every solve, so a
   * parameter change keeps the maker's hand shape.
   */
  strandEdits?: WeaveStrandEdit[];
  /**
   * Shape weave: the stations with no weaving wire.
   *
   * The list is one-sided: a station that is in it is off, a station that is
   * not in it is on. The remaining weaving wires close up and divide the
   * outline evenly again, the way the panel re-spaces its picks.
   */
  stationOff?: number[];
  /** Shape weave: the hand-made shape of the base wires — a loop, a wave. */
  wireShapeOps?: WeaveWireShapeOp[];
  /** Shape weave: a base wire replaced by a path the maker drew, keyed `base:<end>`. */
  wirePaths?: Record<string, Path3D>;
}

/** A hand-made shape given to one base wire of a shape weave. */
export type WeaveWireShapeOp = WeaveWireShape & { end: number };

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
  | { kind: 'addEnd'; index: number; column: string }
  | { kind: 'moveStrand'; strandKey: string; dxMm: number; dyMm: number; dzMm: number }
  | {
      kind: 'pullStrand';
      strandKey: string;
      t: number;
      dxMm: number;
      dyMm: number;
      dzMm: number;
      falloffMm?: number;
    }
  /** Shape weave: switches a station on or off. */
  | { kind: 'setStation'; station: number; enabled: boolean }
  /** Shape weave: gives a base wire a loop or a wave. */
  | { kind: 'shapeWire'; op: WeaveWireShapeOp }
  /** Shape weave: takes the loop or the wave out of a base wire again. */
  | { kind: 'clearWireShape'; end: number; shape: 'loop' | 'wave' }
  /** Shape weave: replaces a base wire with a path the maker drew. */
  | { kind: 'replaceWirePath'; end: number; path: Path3D };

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
    addedEnds: overrides.addedEnds ? [...overrides.addedEnds] : undefined,
    strandEdits: overrides.strandEdits ? [...overrides.strandEdits] : undefined,
    stationOff: overrides.stationOff ? [...overrides.stationOff] : undefined,
    wireShapeOps: overrides.wireShapeOps ? [...overrides.wireShapeOps] : undefined,
    wirePaths: overrides.wirePaths ? { ...overrides.wirePaths } : undefined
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
    case 'moveStrand': {
      const edit: WeaveStrandEdit = {
        kind: 'moveStrand',
        strandKey: patch.strandKey,
        dxMm: patch.dxMm,
        dyMm: patch.dyMm,
        dzMm: patch.dzMm
      };
      next.strandEdits = [
        ...(next.strandEdits ?? []).filter((e) => strandEditIdentity(e) !== strandEditIdentity(edit)),
        edit
      ];
      break;
    }
    case 'pullStrand': {
      const edit: WeaveStrandEdit = {
        kind: 'pullStrand',
        strandKey: patch.strandKey,
        t: patch.t,
        dxMm: patch.dxMm,
        dyMm: patch.dyMm,
        dzMm: patch.dzMm,
        falloffMm: patch.falloffMm ?? 6
      };
      next.strandEdits = [
        ...(next.strandEdits ?? []).filter((e) => strandEditIdentity(e) !== strandEditIdentity(edit)),
        edit
      ];
      break;
    }
    case 'setStation': {
      const off = new Set(next.stationOff ?? []);
      if (patch.enabled) off.delete(patch.station);
      else off.add(patch.station);
      next.stationOff = [...off].sort((a, b) => a - b);
      break;
    }
    case 'shapeWire': {
      const op = patch.op;
      // One shape of one kind per wire: a new one replaces the old.
      next.wireShapeOps = [
        ...(next.wireShapeOps ?? []).filter(
          (existing) => !(existing.end === op.end && existing.kind === op.kind)
        ),
        op
      ];
      break;
    }
    case 'clearWireShape': {
      next.wireShapeOps = (next.wireShapeOps ?? []).filter(
        (existing) => !(existing.end === patch.end && existing.kind === patch.shape)
      );
      break;
    }
    case 'replaceWirePath': {
      next.wirePaths = { ...next.wirePaths, [`base:${patch.end}`]: patch.path };
      break;
    }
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

/** What the override layer is allowed to change about the interlacement. */
export interface MatrixOverrideOptions {
  /**
   * Whether the picks (the rows of the interlacement) can be removed and
   * added. The panel can; a shape weave switches its stations off instead,
   * because its rows travel with the stations along the outline.
   */
  rows?: boolean;
}

/**
 * Apply the structural overrides (flipped cells, removed and added rows and columns).
 *
 * The rows and the columns are two separate things: the columns are the base
 * wires, which every technique has, and the rows are the picks, which only a
 * woven panel can remove and add.
 */
export function matrixWithOverrides(
  recipe: WeaveRecipe,
  overrides: WeaveOverrides,
  options: MatrixOverrideOptions = {}
): InterlaceMatrix {
  const rows = options.rows ?? true;
  let matrix = cloneMatrix(recipe.matrix);
  for (const [key, state] of Object.entries(overrides.cells ?? {})) {
    const [pickText, endText] = key.split(':');
    const pick = Number(pickText);
    const end = Number(endText);
    if (!Number.isInteger(pick) || !Number.isInteger(end)) continue;
    if (pick < 0 || pick >= matrix.pickCount || end < 0 || end >= matrix.endCount) continue;
    matrix = setCell(matrix, pick, end, state);
  }
  const removedPicks = new Set(rows ? overrides.removedPicks ?? [] : []);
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
  for (const added of (rows ? overrides.addedPicks ?? [] : [])) {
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
 * The hand-made 3D edits are applied last, on top of the solved geometry, and
 * they are deltas: they are applied again after every solve, so the maker's
 * hand shape survives a parameter change.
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
  if (technique === 'shape') return solveShapeRecipe(recipe, overrides);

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
  const wrapped = recipe.params.cylinderRadiusMm
    ? mapWeaveToCylinder(second, recipe.params.cylinderRadiusMm)
    : second;
  const weave = applyStrandEdits(withAdditions(wrapped, overrides), recipe, overrides);

  return {
    weave,
    matrix,
    diagnostics: weave.diagnostics
  };
}

/** Where a stable strand key points in the solved weave. */
export interface StrandRef {
  role: 'base' | 'weft';
  index: number;
}

/**
 * The map from a stable strand key to the strand it points at.
 *
 * The keys survive the structural edits: `base:2` is the third base wire of
 * the recipe even when a base wire in front of it was removed by hand, so a
 * 3D edit never jumps onto a neighbouring wire.
 */
export function strandKeyMap(recipe: WeaveRecipe, overrides: WeaveOverrides): Map<string, StrandRef> {
  const map = new Map<string, StrandRef>();
  const technique = recipe.params.technique ?? 'weave';
  if (technique === 'shape') {
    const counts = shapeFillCounts(recipe.params);
    const endCount = counts?.baseWires ?? recipe.params.endCount;
    const pickCount = counts?.weavingPasses ?? recipe.params.pickCount;
    const removedEnds = new Set(overrides.removedEnds ?? []);
    const ends: string[] = [];
    for (let end = 0; end < endCount; end++) {
      if (removedEnds.has(end)) continue;
      ends.push(`base:${end}`);
    }
    (overrides.addedEnds ?? []).forEach((added, ordinal) => {
      const at = Math.max(0, Math.min(ends.length, added.index));
      ends.splice(at, 0, `baseAdded:${ordinal}`);
    });
    ends.forEach((key, index) => map.set(key, { role: 'base', index }));

    const off = new Set(overrides.stationOff ?? []);
    let ordinal = 0;
    for (let station = 0; station < pickCount; station++) {
      if (off.has(station)) continue;
      map.set(`weft:${station}`, { role: 'weft', index: ordinal });
      ordinal++;
    }
    return map;
  }
  if (technique !== 'weave') {
    // A cord and a whip-stitch have no rows and columns to remove.
    map.set('base:0', { role: 'base', index: 0 });
    const strandCount = technique === 'cord' ? (recipe.params.strandCount ?? CORD_DEFAULTS.strandCount) : 1;
    for (let strand = 0; strand < strandCount; strand++) map.set(`weft:${strand}`, { role: 'weft', index: strand });
    return map;
  }

  const removedEnds = new Set(overrides.removedEnds ?? []);
  const ends: string[] = [];
  for (let end = 0; end < recipe.params.endCount; end++) {
    if (removedEnds.has(end)) continue;
    ends.push(`base:${end}`);
  }
  (overrides.addedEnds ?? []).forEach((added, ordinal) => {
    const at = Math.max(0, Math.min(ends.length, added.index));
    ends.splice(at, 0, `baseAdded:${ordinal}`);
  });
  ends.forEach((key, index) => map.set(key, { role: 'base', index }));

  const removedPicks = new Set(overrides.removedPicks ?? []);
  const picks: string[] = [];
  for (let pick = 0; pick < recipe.params.pickCount; pick++) {
    if (removedPicks.has(pick)) continue;
    picks.push(`weft:${pick}`);
  }
  (overrides.addedPicks ?? []).forEach((added, ordinal) => {
    const at = Math.max(0, Math.min(picks.length, added.index));
    picks.splice(at, 0, `weftAdded:${ordinal}`);
  });
  picks.forEach((key, index) => map.set(key, { role: 'weft', index }));

  return map;
}

/** The stable key of the strand at a place in the solved weave. */
export function strandKeyForRef(
  keyMap: Map<string, StrandRef>,
  role: 'base' | 'weft',
  index: number
): string | undefined {
  for (const [key, ref] of keyMap) {
    if (ref.role === role && ref.index === index) return key;
  }
  return undefined;
}

/** Finds the strand an edit points at. */function resolveStrand(
  strandKey: string,
  keyMap: Map<string, StrandRef>,
  strands: SolvedStrand[]
): SolvedStrand | undefined {
  if (strandKey.startsWith('add:')) {
    const id = strandKey.slice(4);
    return strands.find((strand) => strand.id === id);
  }
  const ref = keyMap.get(strandKey);
  if (!ref) return undefined;
  return strands.find((strand) => strand.role === ref.role && strand.index === ref.index);
}

/**
 * Applies the hand-made 3D edits to the solved strands.
 *
 * The edits are deltas, so they are applied to whatever the solver produced —
 * a pulled wire is pulled again after every parameter change.
 */
function applyStrandEdits(weave: SolvedWeave, recipe: WeaveRecipe, overrides: WeaveOverrides): SolvedWeave {
  const edits = overrides.strandEdits ?? [];
  if (edits.length === 0) return weave;
  const keyMap = strandKeyMap(recipe, overrides);
  const strands = weave.strands.map((strand) => ({ ...strand }));
  let shaped = 0;
  let dropped = 0;
  for (const edit of edits) {
    const target = resolveStrand(edit.strandKey, keyMap, strands);
    if (!target) {
      dropped++;
      continue;
    }
    target.path = applyStrandEdit(target.path, edit);
    target.lengthMm = target.path.lengthMm;
    target.handShaped = true;
    shaped++;
  }
  const diagnostics = [...weave.diagnostics];
  if (shaped > 0) {
    diagnostics.push({
      severity: 'info',
      code: 'hand-shaped-strand',
      message:
        shaped === 1
          ? 'A wire was shaped by hand in 3D: the bend rules of the solver no longer guarantee it can be formed.'
          : `${shaped} wires were shaped by hand in 3D: the bend rules of the solver no longer guarantee they can be formed.`
    });
  }
  if (dropped > 0) {
    diagnostics.push({
      severity: 'info',
      code: 'hand-edit-dropped',
      message: `${dropped} hand-made 3D edit${dropped === 1 ? '' : 's'} point at a wire that no longer exists and were dropped.`
    });
  }
  return { ...weave, strands, diagnostics };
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

/**
 * Solve a woven shape.
 *
 * The shape weave is the panel weave with the rectangle taken away: the base
 * wires are bent into the outline and stacked into a bundle, and a weaving
 * wire crosses that bundle at every station.
 *
 * The order of the hand-made changes is the order the maker made them:
 * the shape is solved, the loops and waves are put into the base wires, a
 * base wire that was replaced by a drawn path takes its place, and the 3D
 * edits are applied on top of all of it — so a wire that was replaced can
 * still be pulled.
 */
function solveShapeRecipe(recipe: WeaveRecipe, overrides: WeaveOverrides): SolvedRecipe {
  const params = recipe.params;
  const outline = params.outline;
  if (!outline || outline.segments.length === 0) {
    throw new Error('A woven shape needs an outline to bend the base wires into');
  }
  if (params.layout === 'fill') {
    if (recipe.source.kind !== 'library') {
      throw new Error(
        'A filled shape uses the plain or twill2 pattern — a draft or seed is not supported for a filled shape'
      );
    }
    const counts = shapeFillCounts(params);
    if (!counts) throw new Error('A filled shape needs an outline');
    // When the recipe was built from the derived counts (the normal creation
    // path) its matrix is already the fill grid; a recipe built directly with
    // maker counts still gets a matrix rebuilt from the shape so the solved
    // grid and the persisted recipe describe the same weave.
    const grid =
      recipe.params.endCount === counts.baseWires && recipe.params.pickCount === counts.weavingPasses
        ? recipe.matrix
        : matrixFromSource(
            recipe.source,
            Math.max(1, counts.baseWires),
            Math.max(1, counts.weavingPasses)
          );
    const solved = solveFillShapeWeave(grid, params);

    // Fill grids are derived from the outline, so structural edits that change
    // the number of base wires or passes cannot be honoured. They must not be
    // silently dropped: report them and keep the edits the fill grid can take.
    const unsupported: string[] = [];
    if (overrides.crossings && Object.keys(overrides.crossings).length > 0) unsupported.push('crossings');
    if (overrides.baseWireOffsets && Object.keys(overrides.baseWireOffsets).length > 0) unsupported.push('base wire offsets');
    if ((overrides.removedPicks?.length ?? 0) > 0) unsupported.push('removed picks');
    if ((overrides.removedEnds?.length ?? 0) > 0) unsupported.push('removed base wires');
    if ((overrides.addedPicks?.length ?? 0) > 0) unsupported.push('added picks');
    if ((overrides.addedEnds?.length ?? 0) > 0) unsupported.push('added base wires');
    if ((overrides.stationOff?.length ?? 0) > 0) unsupported.push('switched-off stations');

    let working = grid;
    for (const [key, state] of Object.entries(overrides.cells ?? {})) {
      const [pickText, endText] = key.split(':');
      const pick = Number(pickText);
      const end = Number(endText);
      if (!Number.isInteger(pick) || !Number.isInteger(end)) continue;
      if (pick < 0 || pick >= working.pickCount || end < 0 || end >= working.endCount) continue;
      working = setCell(working, pick, end, state);
    }

    // The fill grid has no stations to switch off and no rows/cols to remove,
    // but loops, waves, drawn paths, 3D edits and additions are still honoured
    // on the solved wires, in the same order as the outline pipeline.
    let weave = solveFillShapeWeave(working, params);
    weave = applyWireShapes(weave, overrides);
    weave = applyWirePaths(weave, overrides);
    weave = withAdditions(weave, overrides);
    weave = applyStrandEdits(weave, recipe, overrides);
    const diagnostics = [...weave.diagnostics];
    if (unsupported.length > 0) {
      diagnostics.push({
        severity: 'error',
        code: 'shape-fill-override-not-supported',
        message: `These overrides are not supported for a filled shape: ${unsupported.join(', ')}.`
      });
    }
    return { weave, matrix: working, diagnostics };
  }
  // The rows of the interlacement travel with their station, so a shape
  // weave never removes a pick — it switches the station off instead.
  const matrix = matrixWithOverrides(recipe, overrides, { rows: false });
  const offStations = (overrides.stationOff ?? []).filter(
    (station) => station >= 0 && station < matrix.pickCount
  );
  if (params.shapeSemanticsVersion === 2) {
    const keyMap = strandKeyMap(recipe, overrides);
    const baseKeys = [...keyMap.entries()]
      .filter(([, ref]) => ref.role === 'base')
      .sort((a, b) => a[1].index - b[1].index)
      .map(([key]) => key);
    const handShaped: boolean[] = [];
    const basePaths = baseKeys.map((key, index) => {
      const recipeEnd = key.startsWith('base:') ? Number(key.slice(5)) : -1;
      const path = overrides.wirePaths?.[key];
      const edits = (overrides.strandEdits ?? []).filter((edit) => edit.strandKey === key);
      if (path || edits.length > 0 || (overrides.wireShapeOps ?? []).some((op) => op.end === recipeEnd)) {
        handShaped[index] = true;
      }
      return path;
    });
    // Loop/wave operations on a default base must also happen before wefts.
    const defaultShapes = baseKeys.map((key) => {
      const recipeEnd = key.startsWith('base:') ? Number(key.slice(5)) : -1;
      return (overrides.wireShapeOps ?? []).filter((op) => op.end === recipeEnd);
    });
    const baseEdits = baseKeys.map((key) => (overrides.strandEdits ?? []).filter((edit) => edit.strandKey === key));
    const solved = solveSmartShapeWeave(
      matrix,
      {
        outline,
        mode: params.shapeMode ?? 'threading',
        baseWireMm: params.baseWireMm,
        weaveWireMm: params.weaveWireMm,
        bendFactor: params.bendFactor,
        clearanceMm: params.clearanceMm,
        tailMm: params.tailMm,
        stackPitchMm: params.stackPitchMm,
        nestStepMm: params.nestStepMm
      },
      { offStations, basePaths, handShaped, defaultShapes, baseEdits }
    );
    const postOverrides: WeaveOverrides = {
      ...overrides,
      strandEdits: (overrides.strandEdits ?? []).filter((edit) => !edit.strandKey.startsWith('base:') && !edit.strandKey.startsWith('baseAdded:'))
    };
    const weave = applyStrandEdits(withAdditions(solved, overrides), recipe, postOverrides);
    return { weave, matrix, diagnostics: weave.diagnostics };
  }

  const solved = solveShapeWeave(
    matrix,
    {
      outline,
      mode: params.shapeMode ?? 'threading',
      baseWireMm: params.baseWireMm,
      weaveWireMm: params.weaveWireMm,
      bendFactor: params.bendFactor,
      clearanceMm: params.clearanceMm,
      tailMm: params.tailMm,
      stackPitchMm: params.stackPitchMm,
      nestStepMm: params.nestStepMm
    },
    { offStations }
  );

  const shaped = applyWireShapes(solved, overrides);
  const replaced = applyWirePaths(shaped, overrides);
  const weave = applyStrandEdits(withAdditions(replaced, overrides), recipe, overrides);

  return {
    weave,
    matrix,
    diagnostics: weave.diagnostics
  };
}

/** Puts the hand-made loops and waves into the base wires. */
function applyWireShapes(weave: SolvedWeave, overrides: WeaveOverrides): SolvedWeave {
  const ops = overrides.wireShapeOps ?? [];
  if (ops.length === 0) return weave;
  const strands = weave.strands.map((strand) => ({ ...strand }));
  let shaped = 0;
  for (const op of ops) {
    const target = strands.find((strand) => strand.role === 'base' && strand.index === op.end);
    if (!target) continue;
    target.path = applyWireShape(target.path, op);
    target.lengthMm = target.path.lengthMm;
    target.handShaped = true;
    shaped++;
  }
  if (shaped === 0) return weave;
  const diagnostics = [...weave.diagnostics];
  diagnostics.push({
    severity: 'info',
    code: 'hand-shaped-strand',
    message: `${shaped} base wire${shaped === 1 ? ' was' : 's were'} shaped by hand: the bend rules of the solver no longer guarantee ${shaped === 1 ? 'it' : 'they'} can be formed.`
  });
  return { ...weave, strands, diagnostics };
}

/** Replaces the base wires the maker drew themselves. */
function applyWirePaths(weave: SolvedWeave, overrides: WeaveOverrides): SolvedWeave {
  const paths = overrides.wirePaths ?? {};
  const entries = Object.entries(paths);
  if (entries.length === 0) return weave;
  const strands = weave.strands.map((strand) => ({ ...strand }));
  let replaced = 0;
  for (const [key, path] of entries) {
    const end = Number(key.replace(/^base:/, ''));
    if (!Number.isInteger(end)) continue;
    const target = strands.find((strand) => strand.role === 'base' && strand.index === end);
    if (!target) continue;
    target.path = path;
    target.lengthMm = path.lengthMm;
    target.handShaped = true;
    replaced++;
  }
  if (replaced === 0) return weave;
  const diagnostics = [...weave.diagnostics];
  diagnostics.push({
    severity: 'info',
    code: 'hand-shaped-strand',
    message: `${replaced} base wire${replaced === 1 ? ' was' : 's were'} replaced by a drawn path: the bend rules of the solver no longer guarantee ${replaced === 1 ? 'it' : 'they'} can be formed.`
  });
  return { ...weave, strands, diagnostics };
}

/** Solve a twisted cord. */
function solveCordRecipe(recipe: WeaveRecipe, overrides: WeaveOverrides): SolvedRecipe {  const params = recipe.params;
  const solved = solveCord({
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
  const weave = applyStrandEdits(withAdditions(solved, overrides), recipe, overrides);
  return {
    weave,
    matrix: recipe.matrix,
    diagnostics: weave.diagnostics
  };
}

/** Solve a whip-stitch. */
function solveWhipRecipe(recipe: WeaveRecipe, overrides: WeaveOverrides): SolvedRecipe {
  const params = recipe.params;
  const solved = solveWhip({
    coreWireMm: params.coreWireMm ?? WHIP_DEFAULTS.coreWireMm,
    whipWireMm: params.whipWireMm ?? WHIP_DEFAULTS.whipWireMm,
    pitchMm: params.pitchMm ?? WHIP_DEFAULTS.pitchMm,
    turns: params.turns ?? WHIP_DEFAULTS.turns,
    coreTailMm: params.coreTailMm ?? WHIP_DEFAULTS.coreTailMm,
    tailMm: params.tailMm,
    clearanceMm: params.clearanceMm,
    bendFactor: params.bendFactor
  });
  const weave = applyStrandEdits(withAdditions(solved, overrides), recipe, overrides);
  return {
    weave,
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
  /** True when the maker shaped this wire by hand in 3D. */
  handShaped?: boolean;
}

export function strandRecords(weave: SolvedWeave): WeaveStrandRecord[] {
  return weave.strands.map((strand: SolvedStrand) => ({
    id: strand.id,
    role: strand.role,
    index: strand.index,
    wireDiameterMm: strand.wireDiameterMm,
    lengthMm: strand.lengthMm,
    path: strand.path,
    ...(strand.handShaped ? { handShaped: true } : {})
  }));
}

/** The default parameters of a technique, so switching never leaves stale numbers. */
export function techniqueDefaults(technique: WeaveTechnique): Partial<WeaveRecipeParams> {
  if (technique === 'cord') return { ...CORD_DEFAULTS };
  if (technique === 'whip') return { ...WHIP_DEFAULTS };
  if (technique === 'shape') return { ...SHAPE_DEFAULTS };
  return {};
}

/** A default interlacement for an empty recipe. */
export function emptyMatrix(endCount: number, pickCount: number): InterlaceMatrix {
  return createMatrix(pickCount, endCount);
}
