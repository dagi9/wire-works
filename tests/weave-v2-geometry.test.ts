import { describe, expect, it } from 'vitest';
import {
  bendFactorOf,
  BEND_WARN_FACTOR,
  clearanceReport,
  contactOffset,
  requiredCentreDistance,
  requiredClearGap,
  transitionRadius,
  transitionSweepAngle
} from '../src/features/weave/engine/geometry/clearance';
import {
  arcEnd,
  arcStart,
  arcTangent,
  arcTangentAt,
  normalize3,
  pathSample,
  sub3,
  type Path3D,
  type Vec3
} from '../src/features/weave/engine/geometry/path3d';
import { solveWeave, type WeaveGeometryParams } from '../src/features/weave/engine/geometry/solve';
import { PLAIN_PATTERN, TWILL_2_2_PATTERN } from '../src/features/weave/engine/patterns/library';
import { cellAt } from '../src/features/weave/engine/matrix/types';

const BASE = {
  widthMm: 40,
  heightMm: 30,
  baseWireMm: 1,
  weaveWireMm: 0.8,
  bendFactor: 2,
  clearanceMm: 0.05,
  tailMm: 5
} satisfies WeaveGeometryParams;

const CLEARANCE = { baseWireMm: 1, weaveWireMm: 0.8, bendFactor: 2, clearanceMm: 0 };

function pointSegmentDistance(p: Vec3, a: Vec3, b: Vec3): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const apz = p.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = lenSq === 0 ? 0 : (apx * abx + apy * aby + apz * abz) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const dx = apx - abx * t;
  const dy = apy - aby * t;
  const dz = apz - abz * t;
  return Math.hypot(dx, dy, dz);
}

/** Smallest distance between two sampled paths. */
function minDistance(a: Path3D, b: Path3D, samples = 120): number {
  const pa = pathSample(a, samples);
  const pb = pathSample(b, samples);
  let best = Number.POSITIVE_INFINITY;
  for (const p of pa) {
    for (let i = 1; i < pb.length; i++) {
      const d = pointSegmentDistance(p, pb[i - 1], pb[i]);
      if (d < best) best = d;
    }
  }
  return best;
}

function elementStart(element: Path3D['elements'][number]): Vec3 {
  return element.kind === 'line' ? element.from : arcStart(element);
}

function elementEnd(element: Path3D['elements'][number]): Vec3 {
  return element.kind === 'line' ? element.to : arcEnd(element);
}

function assertContinuous(path: Path3D): void {
  for (let i = 1; i < path.elements.length; i++) {
    const end = elementEnd(path.elements[i - 1]);
    const start = elementStart(path.elements[i]);
    expect(Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z)).toBeLessThan(1e-9);
  }
}

/** Tangent direction of a path element at its start / end. */
function tangentAt(element: Path3D['elements'][number], atEnd: boolean): Vec3 {
  if (element.kind === 'line') {
    return normalize3(sub3(element.to, element.from));
  }
  return atEnd
    ? arcTangent(element)
    : arcTangentAt(element, element.startAngleRad);
}

describe('weave v2 — geometry solver', () => {
  it('produces one strand per base wire and per pick', () => {
    const solved = solveWeave(PLAIN_PATTERN.build(8, 6), BASE);
    expect(solved.strands.filter((s) => s.role === 'base')).toHaveLength(8);
    expect(solved.strands.filter((s) => s.role === 'weft')).toHaveLength(6);
    expect(solved.crossings).toHaveLength(48);
  });

  it('takes the wire counts from the interlacement, not the parameters', () => {
    const solved = solveWeave(PLAIN_PATTERN.build(5, 3), { ...BASE, endCount: 99, pickCount: 99 });
    expect(solved.strands.filter((s) => s.role === 'base')).toHaveLength(5);
    expect(solved.strands.filter((s) => s.role === 'weft')).toHaveLength(3);
    expect(solved.crossings).toHaveLength(15);
  });

  it('keeps every strand continuous', () => {
    const solved = solveWeave(TWILL_2_2_PATTERN.build(8, 8), BASE);
    for (const strand of solved.strands) assertContinuous(strand.path);
  });

  it('keeps the weaving wire tangent-continuous through the dives', () => {
    const solved = solveWeave(TWILL_2_2_PATTERN.build(8, 8), { ...BASE, heightMm: 60 });
    for (const strand of solved.strands.filter((s) => s.role === 'weft')) {
      const elements = strand.path.elements;
      for (let i = 1; i < elements.length; i++) {
        const previous = elements[i - 1];
        const current = elements[i];
        // The tie-off is a faceted helix, so only the dive arcs have to match
        // exactly. A kink there would kink the real wire.
        if (previous.kind !== 'arc' || current.kind !== 'arc') continue;
        const a = tangentAt(previous, true);
        const b = tangentAt(current, false);
        expect(Math.abs(a.x * b.x + a.y * b.y + a.z * b.z)).toBeGreaterThan(0.9999);
      }
    }
  });

  it('leaves and enters every dive along the panel direction', () => {
    const solved = solveWeave(TWILL_2_2_PATTERN.build(8, 8), { ...BASE, heightMm: 60 });
    for (const strand of solved.strands.filter((s) => s.role === 'weft')) {
      const elements = strand.path.elements;
      for (let i = 0; i + 1 < elements.length; i++) {
        const first = elements[i];
        const second = elements[i + 1];
        if (first.kind !== 'arc' || second.kind !== 'arc') continue;
        // A dive is a pair of arcs: it leaves the first base wire along the
        // panel direction and arrives at the next one the same way.
        expect(tangentAt(first, false).y).toBeGreaterThan(0.999);
        expect(tangentAt(second, true).y).toBeGreaterThan(0.999);
        i++;
      }
    }
  });

  it('places the weaving wire at the contact offset above or below each base wire', () => {
    const solved = solveWeave(PLAIN_PATTERN.build(6, 4), { ...BASE, heightMm: 60 });
    const h = contactOffset(CLEARANCE);
    for (const crossing of solved.crossings) {
      expect(Math.abs(Math.abs(crossing.zMm) - h)).toBeLessThan(1e-9);
    }
  });

  it('marks the over/under correctly', () => {
    const matrix = PLAIN_PATTERN.build(6, 4);
    const solved = solveWeave(matrix, { ...BASE, heightMm: 60 });
    for (const crossing of solved.crossings) {
      expect(crossing.warpOver).toBe(cellAt(matrix, crossing.pickIndex, crossing.endIndex) === 'U');
    }
  });

  it('never lets two wires interpenetrate', () => {
    const params = { ...BASE, heightMm: 60 };
    const solved = solveWeave(TWILL_2_2_PATTERN.build(8, 8), params);
    const contact = (params.baseWireMm + params.weaveWireMm) / 2;
    const bases = solved.strands.filter((s) => s.role === 'base');
    const wefts = solved.strands.filter((s) => s.role === 'weft');
    for (const weft of wefts) {
      for (const base of bases) {
        // The weaving wire is tangent to the base wire at each crossing, so the
        // centre distance may drop to exactly the contact offset but no lower.
        expect(minDistance(weft.path, base.path, 80)).toBeGreaterThan(contact - 0.02);
      }
    }
  });

  it('keeps the base wires straight and parallel when the band has room', () => {
    const solved = solveWeave(PLAIN_PATTERN.build(8, 6), { ...BASE, heightMm: 60 });
    for (const base of solved.strands.filter((s) => s.role === 'base')) {
      expect(base.path.elements).toHaveLength(1);
      expect(base.path.elements[0].kind).toBe('line');
    }
  });

  it('keeps plain-weave base wires parallel but wider apart', () => {
    // Every pick dives in every gap, so the opening covers the whole panel.
    const solved = solveWeave(PLAIN_PATTERN.build(8, 6), { ...BASE, heightMm: 15 });
    expect(solved.transitionGapMm).toBeGreaterThan(solved.baseGapMm);
    for (const base of solved.strands.filter((s) => s.role === 'base')) {
      expect(base.path.elements).toHaveLength(1);
    }
    expect(solved.actualHeightMm).toBeGreaterThan(15);
  });

  it('ripples the base wires of a twill', () => {
    // In a twill only some picks dive in a given gap, so the base wires undulate.
    const solved = solveWeave(TWILL_2_2_PATTERN.build(8, 8), { ...BASE, heightMm: 15 });
    const rippled = solved.strands.filter((s) => s.role === 'base' && s.path.elements.length > 1);
    expect(rippled.length).toBeGreaterThan(0);
  });

  it('reports the real band height when the base wires have to open', () => {
    const solved = solveWeave(PLAIN_PATTERN.build(8, 6), { ...BASE, heightMm: 15 });
    expect(solved.actualHeightMm).toBeGreaterThan(15);
    expect(solved.diagnostics.some((d) => d.code === 'base-wires-open')).toBe(true);
  });

  it('refuses a band the weaving wire cannot pass through', () => {
    const solved = solveWeave(PLAIN_PATTERN.build(8, 6), { ...BASE, heightMm: 10, allowBow: false });
    const error = solved.diagnostics.find((d) => d.code === 'weft-cannot-pass');
    expect(error?.severity).toBe('error');
    expect(error?.fix).toMatch(/at least/);
  });

  it('refuses a band that is narrower than the base wires themselves', () => {
    const solved = solveWeave(PLAIN_PATTERN.build(8, 6), { ...BASE, heightMm: 5 });
    const error = solved.diagnostics.find((d) => d.code === 'band-too-narrow');
    expect(error?.severity).toBe('error');
  });

  it('warns when the dive would have to bend the wire tighter than it is thick', () => {
    const solved = solveWeave(PLAIN_PATTERN.build(8, 6), {
      ...BASE,
      heightMm: 15,
      allowBow: false,
      baseWireMm: 2,
      weaveWireMm: 0.8
    });
    const diagnostics = solved.diagnostics;
    expect(
      diagnostics.some((d) => d.code === 'bend-impossible' || d.code === 'bend-tight')
    ).toBe(true);
  });

  it('uses arcs for the dive and the radius follows the centre distance', () => {
    const params = { ...BASE, heightMm: 60 };
    const solved = solveWeave(PLAIN_PATTERN.build(4, 3), params);
    const weft = solved.strands.find((s) => s.role === 'weft')!;
    const arcs = weft.path.elements.filter((e) => e.kind === 'arc');
    expect(arcs.length).toBeGreaterThan(0);
    const h = contactOffset(CLEARANCE);
    const centreDistance = params.baseWireMm + solved.transitionGapMm;
    const expected = (centreDistance * centreDistance + 4 * h * h) / (8 * h);
    for (const element of arcs) {
      if (element.kind === 'arc') expect(element.radiusMm).toBeCloseTo(expected, 6);
    }
    expect(solved.transitionRadiusMm).toBeCloseTo(expected, 6);
  });

  it('sweeps each dive arc by the reverse-curve angle', () => {
    const params = { ...BASE, heightMm: 60 };
    const solved = solveWeave(PLAIN_PATTERN.build(4, 3), params);
    const centreDistance = params.baseWireMm + solved.transitionGapMm;
    const expected = transitionSweepAngle(centreDistance, CLEARANCE);
    const weft = solved.strands.find((s) => s.role === 'weft')!;
    for (const element of weft.path.elements) {
      if (element.kind === 'arc') expect(Math.abs(element.sweepAngleRad)).toBeCloseTo(expected, 6);
    }
  });

  it('measures the weaving wire length including the dives and tails', () => {
    const solved = solveWeave(PLAIN_PATTERN.build(8, 6), { ...BASE, heightMm: 60 });
    const weft = solved.strands.find((s) => s.role === 'weft')!;
    // Longer than the straight band width because it dives and wraps.
    expect(weft.lengthMm).toBeGreaterThan(60);
    expect(weft.lengthMm).toBeLessThan(60 * 2);
  });

  it('cuts the base wires to the panel width', () => {
    const solved = solveWeave(PLAIN_PATTERN.build(8, 6), { ...BASE, heightMm: 60 });
    for (const base of solved.strands.filter((s) => s.role === 'base')) {
      expect(base.lengthMm).toBeCloseTo(BASE.widthMm, 6);
    }
  });
});

describe('weave v2 — clearance rules', () => {
  it('derives the gap from the bend factor', () => {
    const gap = requiredClearGap(CLEARANCE);
    const centreDistance = 1 + gap;
    const radius = transitionRadius(centreDistance, CLEARANCE);
    expect(radius / CLEARANCE.weaveWireMm).toBeGreaterThanOrEqual(CLEARANCE.bendFactor - 1e-9);
    // The reverse-curve geometry agrees with the closed form.
    const h = contactOffset(CLEARANCE);
    expect(radius).toBeCloseTo((centreDistance * centreDistance + 4 * h * h) / (8 * h), 12);
  });

  it('keeps the required gap at least as wide as the weaving wire', () => {
    const gap = requiredClearGap(CLEARANCE);
    expect(gap).toBeGreaterThanOrEqual(CLEARANCE.weaveWireMm + CLEARANCE.clearanceMm);
  });

  it('falls back to the body clearance when the bend target is small', () => {
    const options = { ...CLEARANCE, bendFactor: 0.5 };
    expect(requiredCentreDistance(options)).toBeCloseTo(1 + 0.8, 9);
  });

  it('warns when the base wire is too thin to wrap without kinking', () => {
    const report = clearanceReport({ baseWireMm: 0.5, weaveWireMm: 0.8, bendFactor: 2, clearanceMm: 0 });
    expect(report.kinkRisk).toBe(true);
    expect(report.edgeWrapFactor).toBeLessThan(BEND_WARN_FACTOR);
  });

  it('does not warn for a base wire that can carry the weaving wire', () => {
    const report = clearanceReport({ baseWireMm: 2, weaveWireMm: 0.8, bendFactor: 2, clearanceMm: 0 });
    expect(report.kinkRisk).toBe(false);
  });

  it('measures bend factors against the wire diameter', () => {
    expect(bendFactorOf(1.6, 0.8)).toBeCloseTo(2, 12);
  });
});
