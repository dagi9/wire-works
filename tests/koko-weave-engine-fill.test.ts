import { describe, expect, it } from 'vitest';
import {
  applyOverridePatch,
  buildRecipe,
  emptyOverrides,
  matrixFromSource,
  solveRecipe,
  type WeaveRecipeParams,
  type WeaveSource
} from '../src/features/weave/engine/recipe';
import { buildShapeWeave } from '../src/features/weave/engine/shapeWeaveFactory';
import { cellAt } from '../src/features/weave/engine/matrix/types';
import { pathSample } from '../src/features/weave/engine/geometry/path3d';
import { shapeFillCounts } from '../src/features/weave/engine/geometry/shapeFillWeave';
import { sampleOutline, type OutlinePoint, type ShapeOutline } from '../src/features/weave/engine/geometry/outline';
import { createDocument, dispatch } from '../src/document/store';
import { projectWeaves } from '../src/app/weaveRendering';

const RECTANGLE: ShapeOutline = {
  segments: [
    { kind: 'line', from: { x: -20, y: -15 }, to: { x: 20, y: -15 } },
    { kind: 'line', from: { x: 20, y: -15 }, to: { x: 20, y: 15 } },
    { kind: 'line', from: { x: 20, y: 15 }, to: { x: -20, y: 15 } },
    { kind: 'line', from: { x: -20, y: 15 }, to: { x: -20, y: -15 } }
  ]
};

const CONCAVE: ShapeOutline = {
  segments: [
    { kind: 'line', from: { x: -20, y: -15 }, to: { x: 20, y: -15 } },
    { kind: 'line', from: { x: 20, y: -15 }, to: { x: 20, y: -5 } },
    { kind: 'line', from: { x: 20, y: -5 }, to: { x: 5, y: -5 } },
    { kind: 'line', from: { x: 5, y: -5 }, to: { x: 5, y: 5 } },
    { kind: 'line', from: { x: 5, y: 5 }, to: { x: 20, y: 5 } },
    { kind: 'line', from: { x: 20, y: 5 }, to: { x: 20, y: 15 } },
    { kind: 'line', from: { x: 20, y: 15 }, to: { x: -20, y: 15 } },
    { kind: 'line', from: { x: -20, y: 15 }, to: { x: -20, y: -15 } }
  ]
};

const TRIANGLE: ShapeOutline = {
  segments: [
    { kind: 'line', from: { x: -20, y: -15 }, to: { x: 20, y: -15 } },
    { kind: 'line', from: { x: 20, y: -15 }, to: { x: 0, y: 15 } },
    { kind: 'line', from: { x: 0, y: 15 }, to: { x: -20, y: -15 } }
  ]
};

const ARC: ShapeOutline = {
  segments: [{
    kind: 'arc',
    center: { x: 0, y: 0 },
    radiusMm: 20,
    startAngleRad: 0,
    sweepAngleRad: Math.PI * 2
  }]
};

function largeCircleOutline(pointCount: number, radiusMm: number): ShapeOutline {
  return {
    segments: [{
      kind: 'poly',
      points: Array.from({ length: pointCount }, (_, index) => {
        const angle = (index / pointCount) * Math.PI * 2;
        return { x: Math.cos(angle) * radiusMm, y: Math.sin(angle) * radiusMm };
      })
    }]
  };
}

function pointSegmentDistance(point: OutlinePoint, a: OutlinePoint, b: OutlinePoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

function outlineDistance(point: OutlinePoint, polygon: OutlinePoint[]): number {
  let distance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < polygon.length; index++) {
    distance = Math.min(distance, pointSegmentDistance(point, polygon[index], polygon[(index + 1) % polygon.length]));
  }
  return distance;
}

const SHAPE_WIDTH_MM = 40;
const SHAPE_HEIGHT_MM = 30;
const BASE_WIRE_MM = 1.2;
const WEAVE_WIRE_MM = 1.2;
const SPACING_MM = 2.5;
const EXPECTED_BASE_COUNT = Math.floor((SHAPE_HEIGHT_MM - 2 * BASE_WIRE_MM) / SPACING_MM) + 1;
const EXPECTED_PASS_COUNT = Math.floor((SHAPE_WIDTH_MM - 2 * WEAVE_WIRE_MM) / SPACING_MM) + 1;

const BASE_PARAMS: WeaveRecipeParams = {
  widthMm: SHAPE_WIDTH_MM,
  heightMm: SHAPE_HEIGHT_MM,
  endCount: 3,
  pickCount: 12,
  baseWireMm: BASE_WIRE_MM,
  weaveWireMm: WEAVE_WIRE_MM,
  bendFactor: 2,
  clearanceMm: 0.05,
  tailMm: 4,
  allowBow: true,
  cylinderRadiusMm: null,
  technique: 'shape',
  outline: RECTANGLE
};

function recipe(params: Partial<WeaveRecipeParams> = {}, pattern: 'plain' | 'twill2' = 'twill2') {
  return buildRecipe({ kind: 'library', patternId: pattern }, { ...BASE_PARAMS, ...params });
}

describe('weave engine — shape fill', () => {
  it('derives the base-wire and pass counts from the shape and spacing', () => {
    expect(shapeFillCounts({ ...BASE_PARAMS, layout: 'fill' })).toEqual({
      baseWires: EXPECTED_BASE_COUNT,
      weavingPasses: EXPECTED_PASS_COUNT,
      spacingMm: SPACING_MM
    });
    expect(shapeFillCounts({ ...BASE_PARAMS, layout: 'outline' })).toBeUndefined();
    const solved = solveRecipe(recipe({ layout: 'fill' }));
    const bases = solved.weave.strands.filter((strand) => strand.role === 'base');
    const wefts = solved.weave.strands.filter((strand) => strand.role === 'weft');
    expect(EXPECTED_BASE_COUNT).toBe(12);
    expect(EXPECTED_PASS_COUNT).toBe(16);
    expect(bases).toHaveLength(EXPECTED_BASE_COUNT);
    expect(wefts).toHaveLength(EXPECTED_PASS_COUNT);
    expect(solved.weave.crossings).toHaveLength(bases.length * wefts.length);
    expect(solved.weave.crossings).toHaveLength(192);
    expect(solved.weave.stations).toBeUndefined();
    expect(solved.diagnostics).toContainEqual(expect.objectContaining({
      severity: 'info',
      code: 'shape-fill-counts',
      message: `${EXPECTED_BASE_COUNT} base wires × ${EXPECTED_PASS_COUNT} weaving passes`
    }));
  });

  it('spaces the base wires and weaving passes exactly 2 mm and centres both groups', () => {
    const solved = solveRecipe(recipe({ layout: 'fill' }));
    const bases = solved.weave.strands.filter((strand) => strand.role === 'base');
    const wefts = solved.weave.strands.filter((strand) => strand.role === 'weft');
    const basePositions = bases.map((strand) => pathSample(strand.path, 2)[0].y);
    const weftPositions = wefts.map((strand) => pathSample(strand.path, 2)[0].x);

    for (let index = 1; index < basePositions.length; index++) {
      expect(basePositions[index] - basePositions[index - 1]).toBe(SPACING_MM);
    }
    for (let index = 1; index < weftPositions.length; index++) {
      expect(weftPositions[index] - weftPositions[index - 1]).toBe(SPACING_MM);
    }
    expect((basePositions[0] + basePositions[basePositions.length - 1]) / 2).toBe(0);
    expect((weftPositions[0] + weftPositions[weftPositions.length - 1]) / 2).toBe(0);
  });

  it('keeps every strand point and wire surface inside the canonical outline', () => {
    const solved = solveRecipe(recipe({ layout: 'fill' }));
    const bases = solved.weave.strands.filter((strand) => strand.role === 'base');
    const wefts = solved.weave.strands.filter((strand) => strand.role === 'weft');
    const minX = -SHAPE_WIDTH_MM / 2;
    const maxX = SHAPE_WIDTH_MM / 2;
    const minY = -SHAPE_HEIGHT_MM / 2;
    const maxY = SHAPE_HEIGHT_MM / 2;

    for (const base of bases) {
      const radius = BASE_WIRE_MM / 2;
      for (const point of pathSample(base.path, 25)) {
        const outlineDistance = Math.min(
          point.x - minX,
          maxX - point.x,
          point.y - minY,
          maxY - point.y
        );
        const lateralDistance = Math.min(point.y - minY, maxY - point.y);
        expect(outlineDistance).toBeGreaterThanOrEqual(radius - 1e-9);
        expect(lateralDistance).toBeGreaterThanOrEqual(radius - 1e-9);
      }
      const [start, , end] = pathSample(base.path, 2);
      expect(start.x).toBeCloseTo(minX + radius, 9);
      expect(end.x).toBeCloseTo(maxX - radius, 9);
    }

    for (const weft of wefts) {
      const radius = WEAVE_WIRE_MM / 2;
      for (const point of pathSample(weft.path, 25)) {
        const outlineDistance = Math.min(
          point.x - minX,
          maxX - point.x,
          point.y - minY,
          maxY - point.y
        );
        const lateralDistance = Math.min(point.x - minX, maxX - point.x);
        expect(outlineDistance).toBeGreaterThanOrEqual(radius - 1e-9);
        expect(lateralDistance).toBeGreaterThanOrEqual(radius - 1e-9);
      }
      const [start, , end] = pathSample(weft.path, 2);
      expect(start.y).toBeCloseTo(minY + radius, 9);
      expect(end.y).toBeCloseTo(maxY - radius, 9);
    }
  });

  it('keeps every strand centreline at least one wire radius inside diagonal and curved outlines', () => {
    for (const outline of [TRIANGLE, ARC]) {
      const solved = solveRecipe(recipe({
        layout: 'fill',
        outline,
        baseWireMm: 0.4,
        weaveWireMm: 0.4
      }));
      expect(solved.weave.strands.length).toBeGreaterThan(0);
      const polygon = sampleOutline(outline).points;
      const arc = outline.segments[0]?.kind === 'arc' ? outline.segments[0] : undefined;
      for (const strand of solved.weave.strands) {
        const radius = strand.wireDiameterMm / 2;
        for (const point of pathSample(strand.path, 200)) {
          const distance = arc
            ? Math.abs(Math.hypot(point.x - arc.center.x, point.y - arc.center.y) - arc.radiusMm)
            : outlineDistance(point, polygon);
          expect(distance).toBeGreaterThanOrEqual(radius - 1e-6);
        }
      }
    }
  });

  it('records every base-wire and pass intersection with the pattern flags', () => {
    const solved = solveRecipe(recipe({ layout: 'fill' }, 'plain'));
    expect(solved.matrix.pickCount).toBe(EXPECTED_PASS_COUNT);
    expect(solved.matrix.endCount).toBe(EXPECTED_BASE_COUNT);
    expect(solved.weave.crossings).toHaveLength(EXPECTED_BASE_COUNT * EXPECTED_PASS_COUNT);
    for (const crossing of solved.weave.crossings) {
      expect(crossing.warpOver).toBe(cellAt(solved.matrix, crossing.pickIndex, crossing.endIndex) === 'U');
    }
  });

  it('rejects a shape too small for two base wires', () => {
    const solved = solveRecipe(recipe({
      layout: 'fill',
      outline: {
        segments: [
          { kind: 'line', from: { x: -0.5, y: -0.5 }, to: { x: 0.5, y: -0.5 } },
          { kind: 'line', from: { x: 0.5, y: -0.5 }, to: { x: 0.5, y: 0.5 } },
          { kind: 'line', from: { x: 0.5, y: 0.5 }, to: { x: -0.5, y: 0.5 } },
          { kind: 'line', from: { x: -0.5, y: 0.5 }, to: { x: -0.5, y: -0.5 } }
        ]
      }
    }));
    expect(solved.weave.strands).toHaveLength(0);
    expect(solved.diagnostics).toContainEqual(expect.objectContaining({
      severity: 'error',
      code: 'shape-fill-too-small'
    }));
  });

  it('rejects a concave shape instead of trimming a split wire', () => {
    const solved = solveRecipe(recipe({ layout: 'fill', outline: CONCAVE }));
    expect(solved.weave.strands).toHaveLength(0);
    expect(solved.weave.crossings).toHaveLength(0);
    expect(solved.diagnostics).toContainEqual(expect.objectContaining({
      severity: 'error',
      code: 'shape-fill-not-realizable',
      message: 'This shape cannot be filled with straight base wires yet — use Wrap the outline'
    }));
  });
  it('solves a large sampled outline with twenty-eight wires in under two seconds', () => {
    const outline = largeCircleOutline(200, 40);
    const started = performance.now();
    const solved = solveRecipe(recipe({
      layout: 'fill',
      outline,
      baseWireMm: 0.8,
      weaveWireMm: 0.8
    }));
    const elapsedMs = performance.now() - started;
    const bases = solved.weave.strands.filter((strand) => strand.role === 'base');
    const wefts = solved.weave.strands.filter((strand) => strand.role === 'weft');
    expect(bases).toHaveLength(28);
    expect(wefts).toHaveLength(28);
    expect(elapsedMs).toBeLessThan(2000);
  });
});

describe('weave engine — fill validation and geometry rules', () => {
  it('rejects a spacing that would create an oversized grid before allocating', () => {
    expect(() => buildShapeWeave(
      { ...BASE_PARAMS, layout: 'fill', nestStepMm: 0.001 },
      { name: 'Oversized fill', weaveId: 'wv_oversized' }
    )).toThrow(/per-axis limit|too large/i);
  });

  it('rejects non-finite nest steps with a clear diagnostic', () => {
    for (const nestStepMm of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => buildShapeWeave(
        { ...BASE_PARAMS, layout: 'fill', nestStepMm },
        { name: 'Invalid spacing', weaveId: 'wv_invalid_spacing' }
      )).toThrow(/nest step/i);
    }
  });

  it('rejects a degenerate outline before allocating', () => {
    const degenerate: ShapeOutline = {
      segments: [
        { kind: 'line', from: { x: -10, y: 0 }, to: { x: 10, y: 0 } },
        { kind: 'line', from: { x: 10, y: 0 }, to: { x: -10, y: 0 } }
      ]
    };
    expect(() => buildShapeWeave(
      { ...BASE_PARAMS, layout: 'fill', outline: degenerate },
      { name: 'Degenerate fill', weaveId: 'wv_degenerate' }
    )).toThrow(/degenerate/i);
  });

  it('rejects a shape that fits base wires but no weaving pass', () => {
    const square: ShapeOutline = {
      segments: [
        { kind: 'line', from: { x: -6.5, y: -6.5 }, to: { x: 6.5, y: -6.5 } },
        { kind: 'line', from: { x: 6.5, y: -6.5 }, to: { x: 6.5, y: 6.5 } },
        { kind: 'line', from: { x: 6.5, y: 6.5 }, to: { x: -6.5, y: 6.5 } },
        { kind: 'line', from: { x: -6.5, y: 6.5 }, to: { x: -6.5, y: -6.5 } }
      ]
    };
    const solved = solveRecipe(recipe({
      layout: 'fill',
      outline: square,
      baseWireMm: 1,
      weaveWireMm: 10,
      clearanceMm: 0
    }));
    expect(solved.weave.strands).toHaveLength(0);
    expect(solved.weave.crossings).toHaveLength(0);
    expect(solved.diagnostics).toContainEqual(expect.objectContaining({
      severity: 'error',
      code: 'shape-fill-too-small'
    }));
    const error = solved.diagnostics.find((diagnostic) => diagnostic.code === 'shape-fill-too-small');
    expect(error?.message).toContain('weaving pass');
  });

  it('rejects an explicit nest step below the physical minimum', () => {
    expect(() => buildShapeWeave(
      { ...BASE_PARAMS, layout: 'fill', nestStepMm: 1.5 },
      { name: 'Too tight fill', weaveId: 'wv_too_tight' }
    )).toThrow(/does not fit between the base wires/i);
  });

  it('uses the two millimetre floor for very thin wires', () => {
    const counts = shapeFillCounts({
      ...BASE_PARAMS,
      layout: 'fill',
      baseWireMm: 0.4,
      weaveWireMm: 0.4,
      clearanceMm: 0.05
    });
    expect(counts?.spacingMm).toBe(2);
  });

  it('fills the rectangle with the full inset grid and keeps every crossing inside', () => {
    const solved = solveRecipe(recipe({ layout: 'fill' }));
    const bases = solved.weave.strands.filter((strand) => strand.role === 'base');
    const wefts = solved.weave.strands.filter((strand) => strand.role === 'weft');
    expect(bases).toHaveLength(12);
    expect(wefts).toHaveLength(16);
    expect(solved.weave.crossings).toHaveLength(12 * 16);
    for (const crossing of solved.weave.crossings) {
      expect(crossing.xMm).toBeGreaterThanOrEqual(-SHAPE_WIDTH_MM / 2);
      expect(crossing.xMm).toBeLessThanOrEqual(SHAPE_WIDTH_MM / 2);
      expect(crossing.yMm).toBeGreaterThanOrEqual(-SHAPE_HEIGHT_MM / 2);
      expect(crossing.yMm).toBeLessThanOrEqual(SHAPE_HEIGHT_MM / 2);
    }
  });

  it('fills a circle with the full inset grid and keeps every crossing inside', () => {
    const circle: ShapeOutline = {
      segments: [{
        kind: 'arc',
        center: { x: 0, y: 0 },
        radiusMm: 6,
        startAngleRad: 0,
        sweepAngleRad: Math.PI * 2
      }]
    };
    const solved = solveRecipe(recipe({ layout: 'fill', outline: circle }));
    const bases = solved.weave.strands.filter((strand) => strand.role === 'base');
    const wefts = solved.weave.strands.filter((strand) => strand.role === 'weft');
    expect(bases).toHaveLength(3);
    expect(wefts).toHaveLength(3);
    expect(solved.weave.crossings).toHaveLength(9);
    for (const crossing of solved.weave.crossings) {
      expect(Math.hypot(crossing.xMm, crossing.yMm)).toBeLessThan(6);
    }
    for (const strand of solved.weave.strands) {
      const radius = strand.wireDiameterMm / 2;
      for (const point of pathSample(strand.path, 200)) {
        expect(6 - Math.hypot(point.x, point.y)).toBeGreaterThanOrEqual(radius - 1e-6);
      }
    }
  });

  it('fills a large circle with the full inset grid', () => {
    const circle: ShapeOutline = {
      segments: [{
        kind: 'arc',
        center: { x: 0, y: 0 },
        radiusMm: 10,
        startAngleRad: 0,
        sweepAngleRad: Math.PI * 2
      }]
    };
    const solved = solveRecipe(recipe({
      layout: 'fill',
      outline: circle,
      baseWireMm: 0.4,
      weaveWireMm: 0.4,
      nestStepMm: 1
    }));
    const bases = solved.weave.strands.filter((strand) => strand.role === 'base');
    const wefts = solved.weave.strands.filter((strand) => strand.role === 'weft');
    expect(bases).toHaveLength(14);
    expect(wefts).toHaveLength(14);
    expect(solved.weave.crossings).toHaveLength(196);
    for (const crossing of solved.weave.crossings) {
      expect(Math.hypot(crossing.xMm, crossing.yMm)).toBeLessThan(10);
    }
    for (const strand of solved.weave.strands) {
      const radius = strand.wireDiameterMm / 2;
      for (const point of pathSample(strand.path, 200)) {
        expect(10 - Math.hypot(point.x, point.y)).toBeGreaterThanOrEqual(radius - 1e-6);
      }
    }
  });

  it('does not synthesise outline stations for fill weaves', () => {
    const fill = buildShapeWeave(
      { ...BASE_PARAMS, layout: 'fill' },
      { name: 'Fill stations', weaveId: 'wv_fill_stations' }
    );
    const outline = buildShapeWeave(
      { ...BASE_PARAMS, layout: 'outline' },
      { name: 'Outline stations', weaveId: 'wv_outline_stations' }
    );
    expect(projectWeaves([fill])[0].stations).toHaveLength(0);
    expect(projectWeaves([outline])[0].stations.length).toBeGreaterThan(0);
  });

  it('uses analytic arc extents and keeps strands inside the true half-disc outline', () => {
    const halfDisc: ShapeOutline = {
      segments: [
        {
          kind: 'arc',
          center: { x: 0, y: 0 },
          radiusMm: 20,
          startAngleRad: 0,
          sweepAngleRad: Math.PI
        },
        { kind: 'line', from: { x: -20, y: 0 }, to: { x: 20, y: 0 } }
      ]
    };
    const counts = shapeFillCounts({
      ...BASE_PARAMS,
      layout: 'fill',
      outline: halfDisc,
      baseWireMm: 0.4,
      weaveWireMm: 0.4,
      nestStepMm: 1.92
    });
    expect(counts?.baseWires).toBe(4);
    const solved = solveRecipe(recipe({
      layout: 'fill',
      outline: halfDisc,
      baseWireMm: 0.4,
      weaveWireMm: 0.4,
      nestStepMm: 1.92
    }));
    expect(solved.weave.strands.filter((strand) => strand.role === 'base')).toHaveLength(4);
    for (const strand of solved.weave.strands) {
      const radius = strand.wireDiameterMm / 2;
      for (const point of pathSample(strand.path, 200)) {
        const distanceToArc = Math.abs(Math.hypot(point.x, point.y) - 20);
        const distanceToDiameter = Math.abs(point.y);
        expect(Math.min(distanceToArc, distanceToDiameter)).toBeGreaterThanOrEqual(radius - 1e-6);
      }
    }
  });
});

describe('weave engine — shape pattern', () => {
  it('honours the requested pattern in fill and outline modes and records it on the source', () => {
    const plainFill = buildShapeWeave(
      { ...BASE_PARAMS, layout: 'fill' },
      { name: 'Plain fill', weaveId: 'wv_plain_fill', pattern: 'plain' }
    );
    const defaultFill = buildShapeWeave(
      { ...BASE_PARAMS, layout: 'fill' },
      { name: 'Default fill', weaveId: 'wv_default_fill' }
    );
    const plainOutline = buildShapeWeave(
      { ...BASE_PARAMS, layout: 'outline' },
      { name: 'Plain outline', weaveId: 'wv_plain_outline', pattern: 'plain' }
    );

    expect(plainFill.recipe?.source).toEqual({ kind: 'library', patternId: 'plain' });
    expect(defaultFill.recipe?.source).toEqual({ kind: 'library', patternId: 'twill2' });
    expect(plainOutline.recipe?.source).toEqual({ kind: 'library', patternId: 'plain' });
    expect(plainFill.pattern).toBe('plain');
    expect(defaultFill.pattern).toBe('twill2');
    expect(plainOutline.pattern).toBe('plain');
    expect(solveRecipe(plainFill.recipe!).matrix.rows[0]).toBe('UDUDUDUDUDUD');
    expect(solveRecipe(defaultFill.recipe!).matrix.rows[0]).toBe('UUDDUUDDUUDD');
    expect(solveRecipe(plainOutline.recipe!).matrix.rows[0]).toBe('UDU');
  });

  it('derives fill counts before building the matrix and ignores huge maker counts', () => {
    const started = performance.now();
    const weave = buildShapeWeave(
      { ...BASE_PARAMS, endCount: 5_000_000, pickCount: 20, layout: 'fill' },
      { name: 'Huge maker counts', weaveId: 'wv_huge_counts', pattern: 'twill2' }
    );
    const elapsedMs = performance.now() - started;
    expect(weave.recipe?.params.endCount).toBe(EXPECTED_BASE_COUNT);
    expect(weave.recipe?.params.pickCount).toBe(EXPECTED_PASS_COUNT);
    expect(weave.recipe?.params.nestStepMm).toBe(SPACING_MM);
    expect(weave.strands).toHaveLength(EXPECTED_BASE_COUNT + EXPECTED_PASS_COUNT);
    // The maker counts were never expanded into an interlacement matrix.
    expect(elapsedMs).toBeLessThan(2000);
  });
});

describe('weave engine — shape command defaults', () => {
  it('creates a new shape weave in fill mode with v2 semantics', () => {
    let state = createDocument('Filled shape');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      technique: 'shape',
      weaveId: 'wv_fill',
      featureId: 'feat_fill',
      name: 'Filled shape',
      widthMm: 40,
      heightMm: 30,
      warpCount: 3,
      weftCount: 12,
      wireDiameterMm: 1.2,
      baseWireMm: BASE_WIRE_MM,
      weaveWireMm: WEAVE_WIRE_MM,
      pattern: 'twill2',
      layout: 'fill',
      outline: RECTANGLE,
      at: '2026-12-18T00:00:00.000Z'
    });
    const object = state.project.objects.wv_fill;
    expect(object.type).toBe('weave');
    if (object.type !== 'weave') return;
    expect(object.recipe?.params.layout).toBe('fill');
    expect(object.recipe?.params.shapeSemanticsVersion).toBe(2);
    expect(object.recipe?.source).toEqual({ kind: 'library', patternId: 'twill2' });
    expect(object.warpCount).toBe(EXPECTED_BASE_COUNT);
    expect(object.weftCount).toBe(EXPECTED_PASS_COUNT);
    expect(object.strands).toHaveLength(EXPECTED_BASE_COUNT + EXPECTED_PASS_COUNT);
  });

  it('keeps a requested plain pattern in outline mode', () => {
    let state = createDocument('Plain outline');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      technique: 'shape',
      weaveId: 'wv_plain_outline',
      featureId: 'feat_plain_outline',
      name: 'Plain outline',
      widthMm: 40,
      heightMm: 30,
      warpCount: 3,
      weftCount: 12,
      wireDiameterMm: 1,
      baseWireMm: 1,
      weaveWireMm: 0.8,
      nestStepMm: 2,
      pattern: 'plain',
      layout: 'outline',
      outline: RECTANGLE,
      at: '2026-12-18T00:00:00.000Z'
    });
    const object = state.project.objects.wv_plain_outline;
    expect(object.type).toBe('weave');
    if (object.type !== 'weave') return;
    expect(object.recipe?.source).toEqual({ kind: 'library', patternId: 'plain' });
    expect(object.recipe?.matrix.rows[0]).toBe('UDU');
  });
});

describe('weave engine — shape command validation', () => {
  it('rejects a fill weave command when the shape is smaller than the spacing', () => {
    const state = createDocument('Small filled shape');
    const smallOutline: ShapeOutline = {
      segments: [
        { kind: 'line', from: { x: -0.5, y: -0.5 }, to: { x: 0.5, y: -0.5 } },
        { kind: 'line', from: { x: 0.5, y: -0.5 }, to: { x: 0.5, y: 0.5 } },
        { kind: 'line', from: { x: 0.5, y: 0.5 }, to: { x: -0.5, y: 0.5 } },
        { kind: 'line', from: { x: -0.5, y: 0.5 }, to: { x: -0.5, y: -0.5 } }
      ]
    };

    expect(() => dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      technique: 'shape',
      weaveId: 'wv_small_fill',
      featureId: 'feat_small_fill',
      name: 'Small filled shape',
      widthMm: 1,
      heightMm: 1,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: BASE_WIRE_MM,
      baseWireMm: BASE_WIRE_MM,
      weaveWireMm: WEAVE_WIRE_MM,
      pattern: 'twill2',
      layout: 'fill',
      outline: smallOutline,
      at: '2026-12-18T00:00:00.000Z'
    })).toThrow(/too small to fill.*at least 2 base wires.*make the shape larger/i);
    expect(state.project.objects.wv_small_fill).toBeUndefined();
  });

  it('keeps the single closed contour validation error', () => {
    let state = createDocument('Open shape');
    state = dispatch(state, {
      type: 'sketch.add',
      projectId: state.project.id,
      name: 'Open shape',
      at: '2026-12-18T00:00:00.000Z'
    });
    const sourceSketchId = state.project.objectIds[0];
    state = dispatch(state, {
      type: 'curve.add',
      projectId: state.project.id,
      sketchId: sourceSketchId,
      curveId: 'crv_open',
      kind: 'line',
      closed: false,
      segment: { type: 'line', start: { x: -10, y: 0 }, end: { x: 10, y: 0 } },
      at: '2026-12-18T00:00:01.000Z'
    });
    expect(() => dispatch(state, {
      type: 'weave.convert',
      projectId: state.project.id,
      sourceSketchId,
      curveIds: ['crv_open'],
      name: 'Woven shape',
      warpCount: 3,
      weftCount: 12,
      wireDiameterMm: 1,
      pattern: 'twill2',
      at: '2026-12-18T00:00:02.000Z'
    })).toThrow(/closed contour/i);
  });

  it('rejects duplicate curve ids in a conversion selection', () => {
    let state = createDocument('Duplicate selection');
    state = dispatch(state, {
      type: 'sketch.add',
      projectId: state.project.id,
      name: 'Duplicate selection',
      at: '2026-12-18T00:00:00.000Z'
    });
    const sourceSketchId = state.project.objectIds[0];
    state = dispatch(state, {
      type: 'curve.add',
      projectId: state.project.id,
      sketchId: sourceSketchId,
      curveId: 'crv_duplicate',
      kind: 'line',
      closed: false,
      segment: { type: 'line', start: { x: -10, y: 0 }, end: { x: 10, y: 0 } },
      at: '2026-12-18T00:00:01.000Z'
    });
    expect(() => dispatch(state, {
      type: 'weave.convert',
      projectId: state.project.id,
      sourceSketchId,
      curveIds: ['crv_duplicate', 'crv_duplicate'],
      name: 'Woven shape',
      warpCount: 3,
      weftCount: 12,
      wireDiameterMm: 1,
      pattern: 'twill2',
      at: '2026-12-18T00:00:02.000Z'
    })).toThrow(/duplicate curve id/i);
  });
});

describe('weave engine — legacy shape outline', () => {
  it('keeps the outline geometry when layout is absent', () => {
    const legacy = solveRecipe(recipe());
    const explicit = solveRecipe(recipe({ layout: 'outline' }));
    expect(legacy.weave.strands.filter((strand) => strand.role === 'base')).toHaveLength(3);
    expect(legacy.weave.strands.filter((strand) => strand.role === 'weft')).toHaveLength(12);
    expect(legacy.weave.crossings).toHaveLength(36);
    expect(legacy.weave.stations).toHaveLength(12);
    expect(explicit.weave.strands.map((strand) => ({
      id: strand.id,
      lengthMm: strand.lengthMm,
      path: strand.path
    }))).toEqual(legacy.weave.strands.map((strand) => ({
      id: strand.id,
      lengthMm: strand.lengthMm,
      path: strand.path
    })));
  });
});

describe('weave engine — filled shape sources and overrides', () => {
  it('rejects a draft or seed source for a filled shape and honours it in outline mode', () => {
    const randomSource: WeaveSource = { kind: 'random', seed: 7 };
    expect(() => buildShapeWeave(
      { ...BASE_PARAMS, layout: 'fill' },
      { name: 'Filled random', weaveId: 'wv_fill_random', source: randomSource }
    )).toThrow('A filled shape uses the plain or twill2 pattern — a draft or seed is not supported for a filled shape');

    const outlined = buildShapeWeave(
      { ...BASE_PARAMS, layout: 'outline' },
      { name: 'Outline random', weaveId: 'wv_outline_random', source: randomSource }
    );
    expect(outlined.recipe?.source).toEqual(randomSource);
    expect(solveRecipe(outlined.recipe!).matrix).toEqual(matrixFromSource(randomSource, 3, 12));
  });

  it('applies cell flips to the derived fill matrix and reports unsupported overrides', () => {
    const overrides = applyOverridePatch(emptyOverrides(), { kind: 'flipCell', pick: 0, end: 0, state: 'D' });
    const withStationOff = applyOverridePatch(overrides, { kind: 'setStation', station: 0, enabled: false });
    const solved = solveRecipe(recipe({ layout: 'fill' }), withStationOff);

    expect(solved.matrix.pickCount).toBe(EXPECTED_PASS_COUNT);
    expect(solved.matrix.endCount).toBe(EXPECTED_BASE_COUNT);
    expect(cellAt(solved.matrix, 0, 0)).toBe('D');
    const crossing = solved.weave.crossings.find((item) => item.pickIndex === 0 && item.endIndex === 0);
    expect(crossing?.warpOver).toBe(false);
    const unsupported = solved.diagnostics.find((diagnostic) => diagnostic.code === 'shape-fill-override-not-supported');
    expect(unsupported).toBeTruthy();
    expect(unsupported?.message).toContain('switched-off stations');
  });

  it('honours additions, wire shapes and strand edits on a filled shape', () => {
    const shaped = applyOverridePatch(emptyOverrides(), {
      kind: 'shapeWire',
      op: { end: 0, kind: 'loop', t: 0.25, radiusMm: 2 }
    });
    const replaced = applyOverridePatch(shaped, {
      kind: 'replaceWirePath',
      end: 1,
      path: { elements: [], lengthMm: 0 }
    });
    const withAddition = applyOverridePatch(replaced, {
      kind: 'addPath',
      addition: {
        id: 'add_hand',
        role: 'weft',
        wireDiameterMm: 1.2,
        path: {
          elements: [{ kind: 'line', from: { x: -10, y: 0, z: 0 }, to: { x: 10, y: 0, z: 0 } }],
          lengthMm: 20
        }
      }
    });
    const reference = solveRecipe(recipe({ layout: 'fill' }), withAddition);
    const edited = applyOverridePatch(withAddition, {
      kind: 'moveStrand',
      strandKey: 'weft:0',
      dxMm: 1,
      dyMm: 0,
      dzMm: 0
    });
    const solved = solveRecipe(recipe({ layout: 'fill' }), edited);

    const bases = solved.weave.strands.filter((strand) => strand.role === 'base');
    expect(bases[0].handShaped).toBe(true);
    expect(bases[1].path.elements).toHaveLength(0);
    expect(solved.weave.strands.some((strand) => strand.id === 'add_hand')).toBe(true);
    const weft0 = solved.weave.strands.find((strand) => strand.role === 'weft' && strand.index === 0);
    const referenceWeft0 = reference.weave.strands.find((strand) => strand.role === 'weft' && strand.index === 0);
    expect(weft0?.handShaped).toBe(true);
    expect(weft0?.path).not.toEqual(referenceWeft0?.path);
  });
});
