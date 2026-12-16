import type { InterlaceMatrix } from '../matrix/types';
import { cellAt } from '../matrix/types';
import type { WeaveDiagnostic } from '../matrix/rules';
import {
  clearanceReport,
  contactOffset,
  minimumClearGap,
  type WireClearanceOptions
} from './clearance';
import { pointAtArcLength, sampleOutline } from './outline';
import {
  add3,
  arcEnd,
  arcStart,
  line,
  makePath,
  normalize3,
  pathFrameAt,
  pathPointAt,
  scale3,
  sub3,
  type Path3D,
  type Vec3
} from './path3d';
import type { ShapeStation, SolvedCrossing, SolvedStrand, SolvedWeave } from './solve';
import { solveShapeWeave, type ShapeWeaveParams } from './shapeWeave';
import { applyStrandEdit, applyWireShape, type WeaveStrandEdit, type WeaveWireShape } from './strandEdit';

export interface SmartShapeWeaveOptions {
  offStations?: number[];
  /** Final base paths in effective matrix-column order. */
  basePaths?: (Path3D | undefined)[];
  /** Marks paths replaced or shaped by the maker. */
  handShaped?: boolean[];
  /** Parametric shapes and 3D deltas, in effective base-column order. */
  defaultShapes?: WeaveWireShape[][];
  baseEdits?: WeaveStrandEdit[][];
  idPrefix?: string;
}

function hermitePoints(points: Vec3[], steps = 12): Vec3[] {
  if (points.length < 2) return points;
  const out: Vec3[] = [{ ...points[0] }];
  for (let index = 0; index + 1 < points.length; index++) {
    const p0 = points[index];
    const p1 = points[index + 1];
    const distance = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
    const before = points[Math.max(0, index - 1)];
    const after = points[Math.min(points.length - 1, index + 2)];
    const m0 = normalize3(sub3(p1, before));
    const m1 = normalize3(sub3(after, p0));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      out.push({
        x: h00 * p0.x + h10 * distance * m0.x + h01 * p1.x + h11 * distance * m1.x,
        y: h00 * p0.y + h10 * distance * m0.y + h01 * p1.y + h11 * distance * m1.y,
        z: h00 * p0.z + h10 * distance * m0.z + h01 * p1.z + h11 * distance * m1.z
      });
    }
  }
  return out;
}

function pathFromPoints(points: Vec3[]): Path3D {
  const clean = points.filter((point, index) => index === 0 || Math.hypot(
    point.x - points[index - 1].x,
    point.y - points[index - 1].y,
    point.z - points[index - 1].z
  ) > 1e-9);
  return makePath(clean.slice(1).map((point, index) => line(clean[index], point)));
}

function worstCornerDeg(path: Path3D): number {
  const points = path.elements.map((element) => element.kind === 'line' ? element.from : arcStart(element));
  const last = path.elements[path.elements.length - 1];
  if (last) points.push(last.kind === 'line' ? last.to : arcEnd(last));
  let worst = 0;
  for (let index = 1; index + 1 < points.length; index++) {
    const a = normalize3(sub3(points[index], points[index - 1]));
    const b = normalize3(sub3(points[index + 1], points[index]));
    const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
    worst = Math.max(worst, Math.acos(dot) * 180 / Math.PI);
  }
  return worst;
}

/** Fixed-station smart-object shape solving against final, possibly independent base paths. */
export function solveSmartShapeWeave(
  matrix: InterlaceMatrix,
  params: ShapeWeaveParams,
  options: SmartShapeWeaveOptions = {}
): SolvedWeave {
  const baseline = solveShapeWeave(matrix, params, { idPrefix: options.idPrefix });
  const bases = baseline.strands.filter((strand) => strand.role === 'base').map((strand, index) => {
    let path = options.basePaths?.[index] ?? strand.path;
    for (const shape of options.defaultShapes?.[index] ?? []) path = applyWireShape(path, shape);
    for (const edit of options.baseEdits?.[index] ?? []) path = applyStrandEdit(path, edit);
    if (!(path.lengthMm > 0) || !Number.isFinite(path.lengthMm) || path.elements.length === 0) {
      throw new Error(`Base wire ${index + 1} has no usable path`);
    }
    return { ...strand, path, lengthMm: path.lengthMm, handShaped: options.handShaped?.[index] || undefined };
  });
  const outline = sampleOutline(params.outline);
  const clearanceOptions: WireClearanceOptions = {
    baseWireMm: params.baseWireMm,
    weaveWireMm: params.weaveWireMm,
    bendFactor: params.bendFactor,
    clearanceMm: params.clearanceMm
  };
  const h = contactOffset(clearanceOptions);
  const minGap = minimumClearGap(clearanceOptions);
  const pitch = outline.lengthMm / matrix.pickCount;
  const diagnostics: WeaveDiagnostic[] = baseline.diagnostics.filter((diagnostic) =>
    diagnostic.code !== 'picks-too-close' && !diagnostic.code.startsWith('bend-')
  );
  if (pitch < minGap) {
    diagnostics.push({
      severity: 'error',
      code: 'picks-too-close',
      message: `The fixed weaving stations are ${pitch.toFixed(3)} mm apart but the weaving wire is ${params.weaveWireMm.toFixed(3)} mm thick.`,
      fix: `Use at most ${Math.floor(outline.lengthMm / minGap)} stations around this outline.`
    });
  }

  const off = new Set(options.offStations ?? []);
  const stations: ShapeStation[] = [];
  for (let station = 0; station < matrix.pickCount; station++) {
    const at = pointAtArcLength(outline, ((station + 0.5) / matrix.pickCount) * outline.lengthMm);
    stations.push({
      index: station,
      enabled: !off.has(station),
      arcLengthMm: ((station + 0.5) / matrix.pickCount) * outline.lengthMm,
      point: at.point,
      normal: at.normal
    });
  }

  const idPrefix = options.idPrefix ?? 'ws';
  const wefts: SolvedStrand[] = [];
  const crossings: SolvedCrossing[] = [];
  const tail = params.tailMm ?? 5;
  const lead = Math.max(2 * h, params.weaveWireMm + params.baseWireMm);
  for (const station of stations) {
    if (!station.enabled) continue;
    const u = (station.index + 0.5) / matrix.pickCount;
    const hint = { x: station.normal.x, y: station.normal.y, z: 0 };
    const contacts = bases.map((base, end) => {
      const frame = pathFrameAt(base.path, u, hint);
      if (![frame.point.x, frame.point.y, frame.point.z, frame.normal.x, frame.normal.y, frame.normal.z].every(Number.isFinite)) {
        throw new Error(`Base wire ${end + 1} has a degenerate frame at station ${station.index + 1}`);
      }
      const state = cellAt(matrix, station.index, end);
      const offset = params.mode === 'crossing'
        ? { x: 0, y: 0, z: state === 'U' ? -h : h }
        : scale3(frame.normal, state === 'U' ? -h : h);
      return { point: add3(frame.point, offset), state };
    });
    const first = contacts[0].point;
    const last = contacts[contacts.length - 1].point;
    const firstDirection = contacts.length > 1 ? normalize3(sub3(contacts[1].point, first)) : normalize3(sub3(first, pathPointAt(bases[0].path, Math.max(0, u - 0.01))));
    const lastDirection = contacts.length > 1 ? normalize3(sub3(last, contacts[contacts.length - 2].point)) : firstDirection;
    const pathPoints = [
      add3(first, scale3(firstDirection, -(lead + tail))),
      add3(first, scale3(firstDirection, -lead)),
      ...contacts.map((contact) => contact.point),
      add3(last, scale3(lastDirection, lead)),
      add3(last, scale3(lastDirection, lead + tail))
    ];
    const path = pathFromPoints(hermitePoints(pathPoints));
    const ordinal = wefts.length;
    wefts.push({
      id: `${idPrefix}_weft_${station.index}`,
      role: 'weft',
      index: ordinal,
      wireDiameterMm: params.weaveWireMm,
      lengthMm: path.lengthMm,
      path
    });
    const corner = worstCornerDeg(path);
    if (corner > 100) {
      diagnostics.push({
        severity: 'error',
        code: 'bend-impossible',
        message: `The weaving wire at station ${station.index + 1} turns ${corner.toFixed(1)}° around an edited base wire.`,
        fix: 'Make the base-wire warp more gradual or reduce the number of base wires.'
      });
    }
    contacts.forEach((contact, end) => crossings.push({
      id: `${idPrefix}_x_${station.index}_${end}`,
      pickIndex: ordinal,
      endIndex: end,
      xMm: contact.point.x,
      yMm: contact.point.y,
      zMm: contact.point.z,
      warpOver: contact.state === 'U'
    }));
  }
  return {
    ...baseline,
    strands: [...bases, ...wefts],
    crossings,
    diagnostics,
    stationPitchMm: pitch,
    pickSpacingMm: pitch,
    stations
  };
}
