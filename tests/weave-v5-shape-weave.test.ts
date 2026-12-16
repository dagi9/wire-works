import { describe, expect, it } from 'vitest';
import { solveShapeWeave } from '../src/features/weave/engine/geometry/shapeWeave';
import {
  arcTangent,
  arcTangentAt,
  cross3,
  distance3,
  normalize3,
  pathSample,
  sub3,
  type Path3D,
  type PathElement3D,
  type Vec3
} from '../src/features/weave/engine/geometry/path3d';
import { contactOffset } from '../src/features/weave/engine/geometry/clearance';
import type { ShapeOutline } from '../src/features/weave/engine/geometry/outline';
import type { InterlaceMatrix } from '../src/features/weave/engine/matrix/types';

const BASE = 1;
const WEAVE = 0.8;
const CLEARANCE = 0.05;
const BEND = 2;

function circleOutline(radiusMm: number): ShapeOutline {
  return {
    segments: [{ kind: 'arc', center: { x: 0, y: 0 }, radiusMm, startAngleRad: 0, sweepAngleRad: Math.PI * 2 }]
  };
}

/** A plain weave: the interlacement alternates along both rows and columns. */
function plainWeave(stations: number, baseWires: number): InterlaceMatrix {
  const rows: string[] = [];
  for (let station = 0; station < stations; station++) {
    let row = '';
    for (let end = 0; end < baseWires; end++) row += (station + end) % 2 === 0 ? 'U' : 'D';
    rows.push(row);
  }
  return { pickCount: stations, endCount: baseWires, rows };
}

const PARAMS = {
  outline: circleOutline(20),
  baseWireMm: BASE,
  weaveWireMm: WEAVE,
  bendFactor: BEND,
  clearanceMm: CLEARANCE,
  tailMm: 4
};

/** The direction of travel at the start and at the end of a path element. */
function elementTangents(element: PathElement3D): { start: Vec3; end: Vec3 } {
  if (element.kind === 'line') {
    const direction = normalize3(sub3(element.to, element.from));
    return { start: direction, end: direction };
  }
  return {
    start: arcTangentAt(element, element.startAngleRad),
    end: arcTangent(element)
  };
}

/** The sharpest corner along a path, in degrees. A kink shows up here. */
function worstCornerDeg(path: Path3D): number {
  let worst = 0;
  for (let i = 0; i + 1 < path.elements.length; i++) {
    const outgoing = elementTangents(path.elements[i]).end;
    const incoming = elementTangents(path.elements[i + 1]).start;
    const angle = Math.acos(Math.max(-1, Math.min(1, outgoing.x * incoming.x + outgoing.y * incoming.y + outgoing.z * incoming.z)));
    worst = Math.max(worst, (angle * 180) / Math.PI);
  }
  return worst;
}

/** Whether the sampled wires approach closer than the given clearance. */
function approachesCloserThan(a: Path3D, b: Path3D, clearanceMm: number): boolean {
  const samplesA = pathSample(a, 600);
  const samplesB = pathSample(b, 600);
  const cellSize = Math.max(clearanceMm, 0.001);
  const cellKey = (x: number, y: number, z: number) => `${Math.floor(x / cellSize)},${Math.floor(y / cellSize)},${Math.floor(z / cellSize)}`;
  const grid = new Map<string, Vec3[]>();
  for (const point of samplesB) {
    const key = cellKey(point.x, point.y, point.z);
    const cell = grid.get(key);
    if (cell) cell.push(point);
    else grid.set(key, [point]);
  }

  for (const point of samplesA) {
    const x = Math.floor(point.x / cellSize);
    const y = Math.floor(point.y / cellSize);
    const z = Math.floor(point.z / cellSize);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          const candidates = grid.get(`${x + dx},${y + dy},${z + dz}`);
          if (!candidates) continue;
          for (const other of candidates) {
            if (distance3(point, other) < clearanceMm) return true;
          }
        }
      }
    }
  }
  return false;
}

describe('weave — shape', () => {
  it('measures the outline it is given', () => {
    const weave = solveShapeWeave(plainWeave(12, 3), { ...PARAMS, mode: 'threading' });
    // A circle of 20 mm has a circumference of 125.66 mm; the sampled
    // outline stays within a hair of it.
    expect(weave.outlineLengthMm).toBeGreaterThan(125.5);
    expect(weave.outlineLengthMm).toBeLessThan(125.7);
    expect(weave.stationPitchMm).toBeCloseTo(weave.outlineLengthMm! / 12, 9);
  });

  it('stacks the base wires into a bundle of hoops', () => {
    const weave = solveShapeWeave(plainWeave(12, 3), { ...PARAMS, mode: 'threading' });
    const bases = weave.strands.filter((strand) => strand.role === 'base');
    expect(bases).toHaveLength(3);
    // Every hoop follows the same outline, so they are the same length.
    expect(bases[1].lengthMm).toBeCloseTo(bases[0].lengthMm, 9);
    expect(bases[2].lengthMm).toBeCloseTo(bases[0].lengthMm, 9);
    // The stack is open enough for the weaving wire to turn in.
    expect(weave.stackHeightMm!).toBeGreaterThan(6);
    expect(weave.transitionBendFactor).toBeGreaterThanOrEqual(BEND);
    expect(weave.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
  });

  it('laces the weaving wire through the bundle, inside and outside in turn', () => {
    const weave = solveShapeWeave(plainWeave(12, 3), { ...PARAMS, mode: 'threading' });
    const wefts = weave.strands.filter((strand) => strand.role === 'weft');
    expect(wefts).toHaveLength(12);

    // Every crossing sits one contact offset from the outline: the weaving
    // wire touches the hoop it crosses, it never floats and never overlaps.
    const h = contactOffset({
      baseWireMm: BASE,
      weaveWireMm: WEAVE,
      bendFactor: BEND,
      clearanceMm: CLEARANCE
    });
    for (const crossing of weave.crossings) {
      const distance = Math.hypot(crossing.xMm, crossing.yMm);
      const inside = Math.abs(distance - (20 - h));
      const outside = Math.abs(distance - (20 + h));
      expect(Math.min(inside, outside)).toBeLessThan(0.05);
    }

    // The wire never comes closer to a hoop than the two wires' own thickness.
    const bases = weave.strands.filter((strand) => strand.role === 'base');
    for (const weft of wefts) {
      for (const base of bases) {
        expect(approachesCloserThan(weft.path, base.path, h - 0.05)).toBe(false);
      }
    }
  });

  it('bends the weaving wire smoothly, without a kink', () => {
    const weave = solveShapeWeave(plainWeave(12, 3), { ...PARAMS, mode: 'threading' });
    for (const strand of weave.strands) {
      expect(worstCornerDeg(strand.path)).toBeLessThan(1);
    }
  });

  it('crosses the nested rings under and over them in turn', () => {
    const weave = solveShapeWeave(plainWeave(12, 3), { ...PARAMS, mode: 'crossing' });
    const bases = weave.strands.filter((strand) => strand.role === 'base');
    expect(bases).toHaveLength(3);

    // Each ring is a step further out and a step higher than the last.
    const rings = bases.map((base) => {
      const points = pathSample(base.path, 200);
      const radius = points.reduce((sum, point) => sum + Math.hypot(point.x, point.y), 0) / points.length;
      const height = points.reduce((sum, point) => sum + point.z, 0) / points.length;
      return { radius, height };
    });
    expect(rings[1].radius).toBeGreaterThan(rings[0].radius + 2);
    expect(rings[2].radius).toBeGreaterThan(rings[1].radius + 2);
    expect(rings[1].height).toBeGreaterThan(rings[0].height + 2);
    expect(rings[2].height).toBeGreaterThan(rings[1].height + 2);

    // A crossing sits on its ring: the same radius, one wire's thickness
    // above or below it.
    const h = contactOffset({
      baseWireMm: BASE,
      weaveWireMm: WEAVE,
      bendFactor: BEND,
      clearanceMm: CLEARANCE
    });
    for (const crossing of weave.crossings) {
      const ring = rings[crossing.endIndex];
      expect(Math.abs(Math.hypot(crossing.xMm, crossing.yMm) - ring.radius)).toBeLessThan(0.1);
      expect(Math.abs(Math.abs(crossing.zMm - ring.height) - h)).toBeLessThan(0.01);
    }

    for (const strand of weave.strands) {
      expect(worstCornerDeg(strand.path)).toBeLessThan(1);
    }
  });

  it('leaves a bare stretch where a station is switched off', () => {
    const matrix = plainWeave(12, 3);
    const weave = solveShapeWeave(matrix, { ...PARAMS, mode: 'threading' }, { offStations: [0] });
    expect(weave.strands.filter((strand) => strand.role === 'weft')).toHaveLength(11);
    // The remaining weaving wires close up and divide the outline evenly.
    expect(weave.stationPitchMm).toBeCloseTo(weave.outlineLengthMm! / 11, 9);
    expect(weave.stations!.filter((station) => station.enabled)).toHaveLength(11);
    expect(weave.stations!.filter((station) => !station.enabled)).toHaveLength(1);
  });

  it('says when the stack is too tight for the wire to turn in', () => {
    const weave = solveShapeWeave(plainWeave(12, 3), { ...PARAMS, mode: 'threading', stackPitchMm: 1.2 });
    const codes = weave.diagnostics.map((diagnostic) => diagnostic.code);
    expect(codes).toContain('rim-clearance');
    expect(weave.diagnostics.some((diagnostic) => diagnostic.severity === 'error')).toBe(true);
  });

  it('says when the weaving wires would touch each other', () => {
    const weave = solveShapeWeave(plainWeave(200, 3), { ...PARAMS, mode: 'threading' });
    const codes = weave.diagnostics.map((diagnostic) => diagnostic.code);
    expect(codes).toContain('picks-too-close');
  });

  it('keeps the wires apart where the weaving wire crosses them', () => {
    const weave = solveShapeWeave(plainWeave(12, 3), { ...PARAMS, mode: 'threading' });
    const wefts = weave.strands.filter((strand) => strand.role === 'weft');
    // The weaving wires stand clear of one another around the outline.
    for (let i = 0; i + 1 < wefts.length; i++) {
      const a = pathSample(wefts[i].path, 120);
      const b = pathSample(wefts[i + 1].path, 120);
      let closest = Number.POSITIVE_INFINITY;
      for (const point of a) {
        for (const other of b) closest = Math.min(closest, distance3(point, other));
      }
      expect(closest).toBeGreaterThan(WEAVE - 0.05);
    }
  });

  it('advises a stack that really does reach the bend it asks for', () => {
    const tight = solveShapeWeave(plainWeave(12, 3), { ...PARAMS, mode: 'threading', stackPitchMm: 2 });
    const advice = tight.diagnostics.find((diagnostic) => diagnostic.fix?.includes('Open the stack'));
    expect(advice).toBeTruthy();
    const advised = Number(/at least ([\d.]+) mm/.exec(advice!.fix!)![1]);
    const opened = solveShapeWeave(plainWeave(12, 3), { ...PARAMS, mode: 'threading', stackPitchMm: advised });
    expect(opened.transitionBendFactor).toBeGreaterThanOrEqual(BEND);
    expect(opened.diagnostics.some((diagnostic) => diagnostic.severity === 'error')).toBe(false);
  });

  it('advises rings that really do reach the bend it asks for', () => {
    const tight = solveShapeWeave(plainWeave(12, 3), { ...PARAMS, mode: 'crossing', nestStepMm: 1 });
    const advice = tight.diagnostics.find((diagnostic) => diagnostic.fix?.includes('Open the rings'));
    expect(advice).toBeTruthy();
    const advised = Number(/at least ([\d.]+) mm/.exec(advice!.fix!)![1]);
    const opened = solveShapeWeave(plainWeave(12, 3), { ...PARAMS, mode: 'crossing', nestStepMm: advised });
    expect(opened.transitionBendFactor).toBeGreaterThanOrEqual(BEND);
    expect(opened.diagnostics.some((diagnostic) => diagnostic.severity === 'error')).toBe(false);
  });
});
