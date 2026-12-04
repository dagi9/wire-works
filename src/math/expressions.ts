import { evaluate } from 'mathjs';
import type { Parameter } from '../domain/project';

export interface EvaluatedParameter {
  parameter: Parameter;
  value?: number;
  error?: string;
}

/**
 * Evaluate parameter expressions in dependency order. Design parameters are
 * deterministic math inputs; failures are reported instead of throwing so the
 * UI can show which parameter is blocking a feature.
 */
export function evaluateParameters(parameters: Record<string, Parameter>): Record<string, EvaluatedParameter> {
  const entries = Object.values(parameters);
  const result: Record<string, EvaluatedParameter> = {};
  for (const parameter of entries) result[parameter.name] = { parameter };

  const maxPasses = Math.max(1, entries.length + 1);
  for (let pass = 0; pass < maxPasses; pass++) {
    let progressed = false;
    const scope: Record<string, number> = {};
    for (const evaluated of Object.values(result)) {
      if (evaluated.value !== undefined) scope[evaluated.parameter.name] = evaluated.value;
    }
    for (const parameter of entries) {
      const current = result[parameter.name];
      if (current.value !== undefined) continue;
      try {
        const value = evaluate(parameter.expression, scope);
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          current.error = 'Expression must evaluate to a finite number';
          continue;
        }
        current.value = value;
        current.error = undefined;
        progressed = true;
      } catch (error) {
        current.error = error instanceof Error ? error.message : String(error);
      }
    }
    if (!progressed) break;
  }
  return result;
}
