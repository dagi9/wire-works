import type { ObjectId } from '../domain/ids';
import type { JigBoard } from '../domain/objects';
import type { PlannedPeg } from './pegPlanner';

/**
 * E25 — the board layout.
 *
 * The board has to hold the pegs without touching: two pegs may not be
 * closer than twice the larger diameter plus two millimetres, and no peg may
 * come closer than ten millimetres to the edge of the board. MDF cannot hold
 * a very small peg and a very big one either — the layout says so instead of
 * quietly producing a board that will not work.
 */

/** The MDF sheets the workshop has. */
export const MDF_SHEETS: readonly { widthMm: number; heightMm: number; label: string }[] = [
  { widthMm: 300, heightMm: 200, label: '300 × 200 mm MDF' },
  { widthMm: 400, heightMm: 300, label: '400 × 300 mm MDF' },
  { widthMm: 600, heightMm: 400, label: '600 × 400 mm MDF' },
  { widthMm: 900, heightMm: 600, label: '900 × 600 mm MDF' }
];

/** The smallest peg that can be driven into 12 mm MDF without splitting it. */
export const MDF_MIN_PEG_DIAMETER_MM = 2.5;

/** The biggest peg that can be driven into 12 mm MDF. */
export const MDF_MAX_PEG_DIAMETER_MM = 12;

/** The clearance between two pegs: twice the larger diameter plus two millimetres. */
export function minimumPegSpacingMm(aDiameterMm: number, bDiameterMm: number): number {
  return Math.max(aDiameterMm, bDiameterMm) * 2 + 2;
}

/**
 * A readable name for a peg: the role and its number on the board.
 *
 * The maker reads the peg schedule by hand; an id like `peg_jig_..._6_4` is
 * useless on the bench. The number is the position of the peg in the
 * schedule, so the warning and the schedule can be read together.
 */
export function pegLabel(peg: { role: string }, index: number): string {
  return `${peg.role} peg ${index + 1}`;
}

/**
 * Where the pegs are drilled on the board of a jig.
 *
 * E28 — the printable jig sheet needs the drill coordinates, and the pegs of
 * the design carry their position in the *design*, not on the sheet. The v2
 * generator stores the placements with the jig; an older board (or a v1
 * board, which has no layout at all) gets its placements derived here: the
 * pegs keep their position relative to each other and the group is moved
 * into the board with the edge margin.
 */
export function boardPlacements(jig: JigBoard, edgeMarginMm = 10): BoardPlacement[] {
  if (jig.boardPlacements && jig.boardPlacements.length > 0) {
    return jig.boardPlacements.map((placement) => ({
      pegId: placement.pegId,
      xMm: placement.xMm,
      yMm: placement.yMm,
      diameterMm: placement.diameterMm
    }));
  }
  const pegs = jig.pegIds
    .map((pegId) => jig.pegs[pegId])
    .filter((peg): peg is NonNullable<typeof peg> => !!peg);
  if (pegs.length === 0) return [];
  const minX = Math.min(...pegs.map((peg) => peg.xMm));
  const maxX = Math.max(...pegs.map((peg) => peg.xMm));
  const minY = Math.min(...pegs.map((peg) => peg.yMm));
  const maxY = Math.max(...pegs.map((peg) => peg.yMm));
  const maxRadius = Math.max(...pegs.map((peg) => peg.diameterMm / 2));
  const offsetX = edgeMarginMm + maxRadius - minX;
  const offsetY = edgeMarginMm + maxRadius - minY;
  return pegs.map((peg) => ({
    pegId: peg.id,
    xMm: peg.xMm + offsetX,
    yMm: peg.yMm + offsetY,
    diameterMm: peg.diameterMm
  }));
}

export interface BoardLayoutOptions {
  /** The clearance between the pegs and the edge of the board (mm). */
  edgeMarginMm?: number;
  /** The thickness of the board (mm). */
  boardThicknessMm?: number;
  /** The material of the board. */
  material?: 'MDF' | 'steel' | 'printed';
}

export interface BoardPlacement {
  pegId: ObjectId;
  xMm: number;
  yMm: number;
  diameterMm: number;
}

export interface BoardLayout {
  widthMm: number;
  heightMm: number;
  /** The sheet the board is cut from. */
  sheetLabel: string;
  material: 'MDF' | 'steel' | 'printed';
  /** The pegs with their position on the board (in board coordinates, mm). */
  placements: BoardPlacement[];
  /** The warnings of the layout — a peg too close to another one, a peg that the material cannot hold. */
  warnings: string[];
  /** The pegs that could not be placed. */
  unplacedPegIds: ObjectId[];
}

/**
 * Lay the pegs out on a board.
 *
 * The pegs keep their position relative to each other; the board grows around
 * them. The smallest sheet that holds the pegs with the edge margin is used.
 */
export function layoutBoard(pegs: PlannedPeg[], options: BoardLayoutOptions = {}): BoardLayout {
  const edgeMarginMm = options.edgeMarginMm ?? 10;
  const material = options.material ?? 'MDF';
  const warnings: string[] = [];
  const unplacedPegIds: ObjectId[] = [];

  if (pegs.length === 0) {
    return {
      widthMm: 0,
      heightMm: 0,
      sheetLabel: '—',
      material,
      placements: [],
      warnings,
      unplacedPegIds
    };
  }

  // The pegs keep their relative position; the board is placed around them.
  const minX = Math.min(...pegs.map((peg) => peg.xMm));
  const maxX = Math.max(...pegs.map((peg) => peg.xMm));
  const minY = Math.min(...pegs.map((peg) => peg.yMm));
  const maxY = Math.max(...pegs.map((peg) => peg.yMm));

  const pegRadius = (peg: PlannedPeg) => peg.diameterMm / 2;
  // The content is measured with the widest peg, so a big mandrel is never
  // clipped by the edge of the board.
  const maxRadius = Math.max(...pegs.map(pegRadius));
  const contentWidth = maxX - minX + maxRadius * 2;
  const contentHeight = maxY - minY + maxRadius * 2;

  const neededWidth = contentWidth + edgeMarginMm * 2;
  const neededHeight = contentHeight + edgeMarginMm * 2;

  const sheet =
    MDF_SHEETS.find((candidate) => candidate.widthMm >= neededWidth && candidate.heightMm >= neededHeight) ??
    MDF_SHEETS[MDF_SHEETS.length - 1];

  if (sheet.widthMm < neededWidth || sheet.heightMm < neededHeight) {
    warnings.push(
      `The pegs need ${neededWidth.toFixed(0)} × ${neededHeight.toFixed(0)} mm — bigger than the largest sheet (${sheet.label}).`
    );
  }

  // The maker reads the schedule by hand: every peg gets a readable name.
  const labelOf = new Map<string, string>();
  pegs.forEach((peg, index) => labelOf.set(peg.id, pegLabel(peg, index)));
  const nameOf = (pegId: string) => labelOf.get(pegId) ?? pegId;

  // Centre the pegs on the sheet.
  const offsetX = (sheet.widthMm - (maxX - minX)) / 2 - minX;
  const offsetY = (sheet.heightMm - (maxY - minY)) / 2 - minY;
  const placements: BoardPlacement[] = [];
  for (const peg of pegs) {
    const xMm = peg.xMm + offsetX;
    const yMm = peg.yMm + offsetY;
    const radius = pegRadius(peg);
    if (xMm - radius < edgeMarginMm || yMm - radius < edgeMarginMm) {
      warnings.push(`The ${nameOf(peg.id)} is closer than ${edgeMarginMm} mm to the edge of the board.`);
    }
    if (xMm + radius > sheet.widthMm || yMm + radius > sheet.heightMm) {
      // The piece is bigger than the sheet: the peg has no home on it.
      unplacedPegIds.push(peg.id);
      warnings.push(
        `The ${nameOf(peg.id)} does not fit on ${sheet.label} — the layout is bigger than the largest sheet.`
      );
      continue;
    }
    placements.push({ pegId: peg.id, xMm, yMm, diameterMm: peg.diameterMm });
  }

  // Two pegs may not be closer than twice the larger diameter plus 2 mm.
  for (let i = 0; i < placements.length; i += 1) {
    for (let j = i + 1; j < placements.length; j += 1) {
      const a = placements[i];
      const b = placements[j];
      const distance = Math.hypot(a.xMm - b.xMm, a.yMm - b.yMm);
      const required = minimumPegSpacingMm(a.diameterMm, b.diameterMm);
      if (distance < required) {
        warnings.push(
          `The ${nameOf(a.pegId)} and the ${nameOf(b.pegId)} are ${distance.toFixed(1)} mm apart — they need ${required.toFixed(1)} mm.`
        );
      }
    }
  }

  // The material decides which pegs it can hold.
  if (material === 'MDF') {
    for (const peg of pegs) {
      if (peg.diameterMm < MDF_MIN_PEG_DIAMETER_MM) {
        warnings.push(
          `The ${nameOf(peg.id)} is Ø${peg.diameterMm.toFixed(2)} mm — MDF cannot hold a peg that small. Use a steel or a printed jig.`
        );
      }
      if (peg.diameterMm > MDF_MAX_PEG_DIAMETER_MM) {
        warnings.push(
          `The ${nameOf(peg.id)} is Ø${peg.diameterMm.toFixed(2)} mm — MDF cannot hold a peg that big. Use a steel or a printed jig.`
        );
      }
    }
  }

  return {
    widthMm: sheet.widthMm,
    heightMm: sheet.heightMm,
    sheetLabel: sheet.label,
    material,
    placements,
    warnings,
    unplacedPegIds
  };
}
