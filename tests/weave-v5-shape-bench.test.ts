import { describe, expect, it } from 'vitest';
import {
  buildRecipe,
  emptyOverrides,
  solveRecipe,
  type WeaveRecipeParams
} from '../src/features/weave/engine/recipe';
import { weaveMetrics } from '../src/features/weave/engine/metrics';
import {
  WEAVE_MEASUREMENTS,
  measurementsForTechnique,
  predictWeaveMeasurement
} from '../src/features/weave/engine/measurements';
import { weaveAssemblySteps, weaveCutList } from '../src/features/weave/engine/instructions';
import type { ShapeOutline } from '../src/features/weave/engine/geometry/outline';

const OUTLINE: ShapeOutline = {
  segments: [{ kind: 'arc', center: { x: 0, y: 0 }, radiusMm: 20, startAngleRad: 0, sweepAngleRad: Math.PI * 2 }]
};

const PARAMS: WeaveRecipeParams = {
  widthMm: 40,
  heightMm: 30,
  endCount: 3,
  pickCount: 12,
  baseWireMm: 1,
  weaveWireMm: 0.8,
  bendFactor: 2,
  clearanceMm: 0.05,
  tailMm: 4,
  allowBow: true,
  cylinderRadiusMm: null,
  technique: 'shape',
  shapeMode: 'threading',
  outline: OUTLINE
};

function shapeRecipe(params: Partial<WeaveRecipeParams> = {}) {
  return buildRecipe({ kind: 'library', patternId: 'plain' }, { ...PARAMS, ...params });
}

describe('weave — the bench side of a woven shape', () => {
  it('measures the shape around its outline and across its stack', () => {
    const recipe = shapeRecipe();
    const solved = solveRecipe(recipe);
    const metrics = weaveMetrics(recipe, solved);
    expect(metrics.outlineLengthMm).toBeCloseTo(solved.weave.outlineLengthMm!, 9);
    expect(metrics.stationPitchMm).toBeCloseTo(solved.weave.stationPitchMm!, 9);
    expect(metrics.stackHeightMm).toBeCloseTo(solved.weave.stackHeightMm!, 9);
    // The length of the panel is the length around the outline.
    expect(metrics.panelLengthMm).toBeCloseTo(solved.weave.outlineLengthMm!, 9);
    // The stack pitch is the distance between two base wires.
    expect(metrics.basePitchMm).toBeCloseTo(solved.weave.baseGapMm + PARAMS.baseWireMm, 9);
    expect(metrics.basePitchMm).toBeLessThan(solved.weave.stackHeightMm!);
  });

  it('offers the shape its own bench quantities', () => {
    const kinds = measurementsForTechnique('shape').map((entry) => entry.kind);
    expect(kinds).toEqual([
      'outlineLengthMm',
      'stationPitchMm',
      'stackHeightMm',
      'bundleWidthMm',
      'basePitchMm',
      'weftLengthMm'
    ]);
    // Every one of them is a real measurement with a way of taking it.
    for (const entry of measurementsForTechnique('shape')) {
      expect(entry.how.length).toBeGreaterThan(10);
      expect(entry.unit).toBe('mm');
    }
  });

  it('leaves the quantities of the other techniques alone', () => {
    expect(measurementsForTechnique('weave').map((entry) => entry.kind)).toEqual([
      'bandWidthMm',
      'pickPitchMm',
      'diveGapMm',
      'basePitchMm',
      'weftLengthMm'
    ]);
    expect(measurementsForTechnique('cord').map((entry) => entry.kind)).toEqual([
      'cordDiameterMm',
      'layLengthMm'
    ]);
    expect(measurementsForTechnique('whip').map((entry) => entry.kind)).toEqual([
      'coilDiameterMm',
      'coilPitchMm'
    ]);
    // Every kind in the catalogue has a definition.
    for (const entry of WEAVE_MEASUREMENTS) {
      expect(WEAVE_MEASUREMENTS.filter((other) => other.kind === entry.kind)).toHaveLength(1);
    }
  });

  it('predicts the length around the outline', () => {
    const recipe = shapeRecipe();
    const solved = solveRecipe(recipe);
    const metrics = weaveMetrics(recipe, solved);
    const prediction = predictWeaveMeasurement(metrics, 'outlineLengthMm');
    expect(prediction.value).toBeCloseTo(solved.weave.outlineLengthMm!, 9);
    expect(prediction.confidence).toBe('Heuristic');
  });

  it('lists the base wires and the weaving wires of the shape', () => {
    const solved = solveRecipe(shapeRecipe());
    const list = weaveCutList(solved.weave);
    const base = list.find((entry) => entry.role === 'base');
    const weft = list.find((entry) => entry.role === 'weft');
    expect(base?.count).toBe(3);
    expect(weft?.count).toBe(12);
    expect(base?.lengthMm).toBeGreaterThan(125);
    expect(base?.label).toMatch(/outline/i);
    expect(weft?.label).toMatch(/station/i);
  });

  it('writes the bench script of a woven shape', () => {
    const solved = solveRecipe(shapeRecipe());
    const steps = weaveAssemblySteps(solved.weave);
    const text = steps.map((step) => `${step.title} ${step.detail}`).join('\n');
    expect(steps.length).toBeGreaterThan(4);
    expect(text).toMatch(/hoops/i);
    expect(text).toMatch(/stations/i);
    expect(text).toMatch(/12 weaving wires/);
    expect(steps.map((step) => step.step)).toEqual(steps.map((_, index) => index + 1));
  });

  it('writes the bench script of the nested rings too', () => {
    const solved = solveRecipe(shapeRecipe({ shapeMode: 'crossing' }));
    const steps = weaveAssemblySteps(solved.weave);
    const text = steps.map((step) => `${step.title} ${step.detail}`).join('\n');
    expect(text).toMatch(/rings/i);
    expect(text).toMatch(/under it where the cell is filled/i);
  });
});
