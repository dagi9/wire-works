import type { ObjectId } from '../../../domain/ids';
import type { WeaveObject } from '../../../domain/objects';
import { resolveWeaveProvider } from '../registry';
import { buildRecipe, type WeaveRecipeParams } from './recipe';
import type { PatternId } from './patterns/library';

export function buildShapeWeave(
  params: WeaveRecipeParams,
  options: { name: string; weaveId: ObjectId; pattern?: PatternId }
): WeaveObject {
  const recipe = buildRecipe({ kind: 'library', patternId: options.pattern ?? 'twill2' }, {
    ...params,
    technique: 'shape',
    shapeSemanticsVersion: 2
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
