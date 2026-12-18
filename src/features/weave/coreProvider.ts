import type { ObjectId } from '../../domain/ids';
import type { WeaveObject } from '../../domain/objects';
import type {
  WeaveProvider,
  WeaveProviderRequest,
  WeaveProviderResult,
  WeaveRebuildRequest
} from './provider';
import { WeaveProviderError } from './provider';
import { generateWeave } from './engine/weaveGenerator';
import {
  buildRecipe,
  emptyOverrides,
  solveRecipe,
  strandRecords,
  type WeaveOverrides,
  type WeaveRecipe,
  type WeaveStrandRecord
} from './engine/recipe';
import { weaveMetrics } from './engine/metrics';
import { CORD_DEFAULTS, WHIP_DEFAULTS } from './engine/techniques';
import type { PatternId } from './engine/patterns/library';

/**
 * E28 — the provider of the built-in engine.
 *
 * The core keeps the engine that came with the weave workstream, but it
 * reaches it **only** through the provider contract: nothing outside
 * `src/features/weave/` calls the solver. The fork replaces this provider
 * with its own; the core keeps this one as the fallback, so a document made
 * in the core still opens in the fork and the other way round.
 */

/** The name of a new technique. */
export function defaultWeaveName(
  technique: WeaveProviderRequest['technique'],
  params: { widthMm: number; heightMm: number; strandCount?: number; lengthMm?: number; turns?: number }
): string {
  if (technique === 'cord') return `Cord ${params.strandCount ?? CORD_DEFAULTS.strandCount}×${params.lengthMm ?? CORD_DEFAULTS.lengthMm} mm`;
  if (technique === 'whip') return `Whip ${params.turns ?? WHIP_DEFAULTS.turns} turns`;
  if (technique === 'shape') return 'Woven shape';
  return `Weave ${params.widthMm}x${params.heightMm} mm`;
}

/** Build a version 2 weave object from a recipe and its overrides. */
export function buildWeaveObject(
  weaveId: ObjectId,
  name: string,
  recipe: WeaveRecipe,
  overrides: WeaveOverrides,
  materialBatchId?: ObjectId
): WeaveObject {
  const solved = solveRecipe(recipe, overrides);
  const crossings = solved.weave.crossings.map((crossing) => ({
    id: `x_${weaveId}_${crossing.endIndex}_${crossing.pickIndex}`,
    warpIndex: crossing.endIndex,
    weftIndex: crossing.pickIndex,
    xMm: crossing.xMm,
    yMm: crossing.yMm,
    over: crossing.warpOver ? ('warp' as const) : ('weft' as const)
  }));
  const strands: WeaveStrandRecord[] = strandRecords(solved.weave);
  const technique = recipe.params.technique ?? 'weave';
  const isShapeFill = technique === 'shape' && recipe.params.layout === 'fill';
  // A cord and a whip-stitch are measured along their axis, not across a panel.
  // A woven shape is measured around its outline and across its stack.
  const along =
    technique === 'weave'
      ? recipe.params.widthMm
      : technique === 'shape'
        ? (solved.weave.fillLongExtentMm ?? solved.weave.outlineLengthMm ?? recipe.params.widthMm)
        : (recipe.params.lengthMm ?? recipe.params.widthMm);
  const across =
    technique === 'weave'
      ? recipe.params.heightMm
      : technique === 'shape'
        ? (solved.weave.fillShortExtentMm ?? solved.weave.stackHeightMm ?? solved.weave.actualHeightMm)
        : solved.weave.actualHeightMm;
  const strandDiameter =
    technique === 'cord'
      ? (recipe.params.strandWireMm ?? CORD_DEFAULTS.strandWireMm)
      : technique === 'whip'
        ? (recipe.params.whipWireMm ?? WHIP_DEFAULTS.whipWireMm)
        : recipe.params.baseWireMm;
  return {
    type: 'weave',
    id: weaveId,
    name,
    widthMm: along,
    heightMm: across,
    warpCount: isShapeFill ? strands.filter((strand) => strand.role === 'base').length : recipe.params.endCount,
    weftCount: isShapeFill ? strands.filter((strand) => strand.role === 'weft').length : recipe.params.pickCount,
    wireDiameterMm: strandDiameter,
    pattern: recipe.source.kind === 'library' ? (recipe.source.patternId as PatternId) : 'plain',
    crossingIds: crossings.map((crossing) => crossing.id),
    crossings: Object.fromEntries(crossings.map((crossing) => [crossing.id, crossing])),
    confidence: 'Preview',
    version: 2,
    recipe,
    overrides,
    strands,
    diagnostics: solved.diagnostics,
    materialBatchId,
    metrics: weaveMetrics(recipe, solved)
  };
}

export const coreWeaveProvider: WeaveProvider = {
  id: 'core',
  label: 'The built-in weave engine',
  techniques: ['weave', 'shape', 'cord', 'whip'],

  generate(request: WeaveProviderRequest): WeaveProviderResult {
    if (request.version === 1) {
      const panel = request.panel;
      if (!panel) throw new WeaveProviderError('core', 'A version 1 weave needs the panel parameters');
      const generated = generateWeave(request.weaveId, {
        widthMm: panel.widthMm,
        heightMm: panel.heightMm,
        warpCount: panel.warpCount,
        weftCount: panel.weftCount,
        wireDiameterMm: panel.wireDiameterMm,
        pattern: panel.pattern
      });
      const name = request.name ?? `Weave ${panel.widthMm}x${panel.heightMm} mm`;
      const object: WeaveObject = {
        type: 'weave',
        id: request.weaveId,
        name,
        widthMm: panel.widthMm,
        heightMm: panel.heightMm,
        warpCount: panel.warpCount,
        weftCount: panel.weftCount,
        wireDiameterMm: panel.wireDiameterMm,
        pattern: panel.pattern,
        crossingIds: generated.crossings.map((crossing) => crossing.id),
        crossings: Object.fromEntries(generated.crossings.map((crossing) => [crossing.id, crossing])),
        confidence: 'Preview'
      };
      return { object, name };
    }
    const source = request.source;
    const params = request.params;
    if (!source || !params) {
      throw new WeaveProviderError('core', 'A version 2 weave needs the interlacement source and the parameters');
    }
    const recipe = buildRecipe(source, params);
    const name = request.name ?? defaultWeaveName(request.technique, params);
    const object = buildWeaveObject(request.weaveId, name, recipe, emptyOverrides());
    return { object, name };
  },

  rebuild(request: WeaveRebuildRequest): WeaveProviderResult {
    const object = buildWeaveObject(
      request.object.id,
      request.object.name,
      request.recipe,
      request.overrides,
      request.object.materialBatchId
    );
    return { object, name: object.name };
  }
};
