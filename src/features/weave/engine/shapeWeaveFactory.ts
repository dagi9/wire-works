import type { ObjectId } from '../../../domain/ids';
import type { WeaveObject } from '../../../domain/objects';
import { resolveWeaveProvider } from '../registry';
import { shapeFillCounts } from './geometry/shapeFillWeave';
import { buildRecipe, type WeaveRecipeParams, type WeaveSource } from './recipe';
import type { PatternId } from './patterns/library';

/**
 * Fill counts are derived from the shape before the recipe is built, so the
 * recipe's matrix and draft describe the grid that will actually be solved.
 * A maker/CLI `endCount`/`pickCount` is ignored in fill mode: the counts come
 * from the outline, the wire diameters and the nest step.
 */
function withDerivedFillCounts(params: WeaveRecipeParams): WeaveRecipeParams {
  if (params.layout !== 'fill') return params;
  const counts = shapeFillCounts(params);
  if (!counts) return params;
  // A shape too small for a grid still needs a buildable matrix so the solver
  // can emit its clear "too small to fill" diagnostic instead of a matrix
  // construction error. Valid fills use the exact derived counts.
  return {
    ...params,
    endCount: Math.max(1, counts.baseWires),
    pickCount: Math.max(1, counts.weavingPasses),
    nestStepMm: counts.spacingMm
  };
}

export function buildShapeWeave(
  params: WeaveRecipeParams,
  options: { name: string; weaveId: ObjectId; pattern?: PatternId; source?: WeaveSource }
): WeaveObject {
  const source = options.source ?? { kind: 'library', patternId: options.pattern ?? 'twill2' };
  if (params.layout === 'fill' && source.kind !== 'library') {
    throw new Error(
      'A filled shape uses the plain or twill2 pattern — a draft or seed is not supported for a filled shape'
    );
  }
  const recipe = buildRecipe(source, {
    ...withDerivedFillCounts(params),
    technique: 'shape'
  });
  const provider = resolveWeaveProvider({ version: 2, technique: 'shape', weaveId: options.weaveId });
  return provider.generate({
    weaveId: options.weaveId,
    name: options.name,
    version: 2,
    technique: 'shape',
    source: recipe.source,
    params: recipe.params
  }).object;
}
