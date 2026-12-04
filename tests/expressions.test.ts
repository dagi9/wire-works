import { describe, expect, it } from 'vitest';
import { evaluateParameters } from '../src/math/expressions';
import type { Parameter } from '../src/domain/project';

function param(id: string, name: string, expression: string): Parameter {
  return { id, name, expression };
}

describe('parameter expressions', () => {
  it('evaluates dependent parameters in order', () => {
    const result = evaluateParameters({
      par_a: param('par_a', 'wireDiameter', '0.8'),
      par_b: param('par_b', 'circumference', 'pi * (17 + wireDiameter)')
    });
    expect(result.wireDiameter.value).toBeCloseTo(0.8, 12);
    expect(result.circumference.value).toBeCloseTo(Math.PI * 17.8, 10);
  });

  it('reports invalid expressions without throwing', () => {
    const result = evaluateParameters({ par_bad: param('par_bad', 'bad', '1 +') });
    expect(result.bad.value).toBeUndefined();
    expect(result.bad.error).toBeTruthy();
  });
});
