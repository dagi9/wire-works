import { arcLengthMm, sampleCurve, type Curve } from '../geometry/curves';
import type { JigOperation, Peg, SketchObject } from '../domain/objects';
import type { Vec2 } from '../math/vector';

export interface JigOptions {
  marginMm: number;
  pegSpacingMm: number;
  boardThicknessMm: number;
  pegDiameterMm: number;
  exposedLengthMm: number;
  allowanceMm: number;
}

export const DEFAULT_JIG_OPTIONS: JigOptions = {
  marginMm: 15,
  pegSpacingMm: 15,
  boardThicknessMm: 12,
  pegDiameterMm: 6,
  exposedLengthMm: 18,
  allowanceMm: 3
};

export interface GeneratedJig {
  widthMm: number;
  heightMm: number;
  pegs: Peg[];
  operations: JigOperation[];
}

/**
 * Generate an explainable MDF + nail jig from sketch curves. Pegs are placed
 * along each curve at roughly the requested spacing; duplicates closer than
 * half the spacing are removed so 6 mm nails never overlap.
 */
export function generateJigFromSketch(sketch: SketchObject, idPrefix: string, options: JigOptions = DEFAULT_JIG_OPTIONS): GeneratedJig {
  const points: Vec2[] = [];
  for (const curveId of sketch.curveIds) {
    const record = sketch.curves[curveId];
    const curve: Curve = { id: record.id, kind: record.kind, closed: record.closed, segment: record.segment };
    const length = arcLengthMm(curve);
    const samples = Math.max(1, Math.ceil(length / options.pegSpacingMm));
    for (const p of sampleCurve(curve, samples)) points.push(p);
  }

  const kept: Vec2[] = [];
  const minDist = options.pegSpacingMm * 0.5;
  for (const p of points) {
    if (kept.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= minDist)) kept.push(p);
  }
  if (kept.length === 0) kept.push({ x: 0, y: 0 });

  const minX = Math.min(...kept.map((p) => p.x));
  const maxX = Math.max(...kept.map((p) => p.x));
  const minY = Math.min(...kept.map((p) => p.y));
  const maxY = Math.max(...kept.map((p) => p.y));
  const widthMm = maxX - minX + options.marginMm * 2;
  const heightMm = maxY - minY + options.marginMm * 2;

  const cutLengthMm = Math.min(60, Math.max(20, options.exposedLengthMm + options.boardThicknessMm + options.allowanceMm));
  const pegs: Peg[] = kept.map((p, index) => ({
    id: `peg_${idPrefix}_${index + 1}`,
    role: 'form',
    xMm: p.x,
    yMm: p.y,
    diameterMm: options.pegDiameterMm,
    exposedLengthMm: options.exposedLengthMm,
    cutLengthMm
  }));

  const operations: JigOperation[] = [
    { id: `op_${idPrefix}_1`, seq: 1, description: `Cut ${widthMm.toFixed(1)} × ${heightMm.toFixed(1)} mm board from 12 mm MDF; mark datum at lower-left.`, tool: 'saw' },
    {
      id: `op_${idPrefix}_2`,
      seq: 2,
      description: `Mark and drill ${pegs.length} × 6 mm holes at the peg schedule (coordinates in project/jig record).`,
      tool: 'drill',
      pegIds: pegs.map((p) => p.id)
    },
    { id: `op_${idPrefix}_3`, seq: 3, description: `Insert 6 mm nails and cut to the recorded cut length; leave the recorded exposed length above the board.`, tool: 'hammer', pegIds: pegs.map((p) => p.id) },
    { id: `op_${idPrefix}_4`, seq: 4, description: `Form the strand around the pegs in curve order; keep the wire on the outside of each bend.`, tool: 'hand-form', pegIds: pegs.map((p) => p.id) },
    { id: `op_${idPrefix}_5`, seq: 5, description: 'Lift the finished strand off the pegs with pliers; do not lever against the MDF.', tool: 'pliers' }
  ];

  return { widthMm, heightMm, pegs, operations };
}
