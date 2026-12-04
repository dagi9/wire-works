import { describe, expect, it } from 'vitest';
import {
  degreesToRadians,
  formatLengthMm,
  inchesToMm,
  mmToInches,
  parseLengthToMm,
  radiansToDegrees
} from '../src/domain/units';

describe('units', () => {
  it('converts inches to millimetres exactly at 25.4 mm/in', () => {
    expect(inchesToMm(1)).toBeCloseTo(25.4, 12);
    expect(mmToInches(25.4)).toBeCloseTo(1, 12);
  });

  it('round-trips radians and degrees', () => {
    expect(radiansToDegrees(degreesToRadians(180))).toBeCloseTo(180, 12);
  });

  it('parses mm and inch input into canonical millimetres', () => {
    expect(parseLengthToMm('12 mm')).toBe(12);
    expect(parseLengthToMm('1 in')).toBeCloseTo(25.4, 12);
    expect(parseLengthToMm('0.5"')).toBeCloseTo(12.7, 12);
  });

  it('rejects invalid length input', () => {
    expect(() => parseLengthToMm('abc')).toThrow(/Invalid length/);
  });

  it('formats canonical lengths with units', () => {
    expect(formatLengthMm(12.3456)).toBe('12.346 mm');
  });
});
