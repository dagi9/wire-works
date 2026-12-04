import { describe, expect, it } from 'vitest';
import {
  canSupportManufacturingValidated,
  requiresPhysicalTest
} from '../src/domain/confidence';

describe('confidence labels', () => {
  it('requires physical tests for extrapolated, heuristic and unavailable predictions', () => {
    expect(requiresPhysicalTest('Extrapolated')).toBe(true);
    expect(requiresPhysicalTest('Heuristic')).toBe(true);
    expect(requiresPhysicalTest('Unavailable')).toBe(true);
    expect(requiresPhysicalTest('Interpolated')).toBe(false);
  });

  it('allows manufacturing-validated support only for measured or interpolated data', () => {
    expect(canSupportManufacturingValidated('Measured')).toBe(true);
    expect(canSupportManufacturingValidated('Interpolated')).toBe(true);
    expect(canSupportManufacturingValidated('Exact')).toBe(false);
  });
});
