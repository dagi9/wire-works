import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TOLERANCES,
  isWithinFabricationTolerance,
  validateTolerances
} from '../src/domain/tolerance';

describe('tolerances', () => {
  it('keeps modelling and fabrication tolerances separate', () => {
    expect(DEFAULT_TOLERANCES.modellingMm).toBe(0.01);
    expect(DEFAULT_TOLERANCES.fabricationMm).toBe(0.25);
    expect(DEFAULT_TOLERANCES.printScaleMmPer100Mm).toBe(0.2);
  });

  it('rejects non-positive tolerances', () => {
    expect(() => validateTolerances({ ...DEFAULT_TOLERANCES, fabricationMm: 0 })).toThrow();
  });

  it('accepts physical errors only within fabrication tolerance', () => {
    expect(isWithinFabricationTolerance(0.2, DEFAULT_TOLERANCES)).toBe(true);
    expect(isWithinFabricationTolerance(0.3, DEFAULT_TOLERANCES)).toBe(false);
  });
});
