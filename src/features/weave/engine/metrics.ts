import type { WeaveMetrics } from '../../../domain/objects';
import type { SolvedWeave } from './geometry/solve';
import type { WeaveRecipe } from './recipe';

/**
 * E28 — the bench-measurable quantities the solver predicts for a weave.
 *
 * The maker measures these at the bench (the band width, the pick pitch,
 * the dive gap, the length of the weaving wire) and the app knows what it
 * should be. The numbers travel with the woven object.
 */
export function weaveMetrics(recipe: WeaveRecipe, solved: { weave: SolvedWeave }): WeaveMetrics {
  const base = solved.weave.strands.filter((strand) => strand.role === 'base');
  const weft = solved.weave.strands.filter((strand) => strand.role === 'weft');
  const longestWeft = weft.reduce((max, strand) => Math.max(max, strand.lengthMm), 0);
  const metrics: WeaveMetrics = {
    bandWidthMm: solved.weave.actualHeightMm,
    pickPitchMm: solved.weave.pickSpacingMm,
    diveGapMm: solved.weave.transitionGapMm,
    basePitchMm: solved.weave.baseGapMm + recipe.params.baseWireMm,
    weftLengthMm: longestWeft,
    panelLengthMm: recipe.params.widthMm
  };
  if (solved.weave.technique === 'cord') {
    metrics.cordDiameterMm = solved.weave.cordDiameterMm;
    metrics.layLengthMm = solved.weave.layLengthMm;
    metrics.strandLengthMm = solved.weave.strandLengthMm;
  }
  if (solved.weave.technique === 'whip') {
    metrics.coilDiameterMm = solved.weave.coilDiameterMm;
    metrics.coilPitchMm = solved.weave.coilPitchMm ?? solved.weave.pickSpacingMm;
    metrics.turns = solved.weave.turns;
  }
  if (solved.weave.technique === 'shape') {
    // A woven shape is measured around its outline and across its stack, so
    // the length of the panel is the length of the outline.
    metrics.outlineLengthMm = solved.weave.outlineLengthMm;
    metrics.stationPitchMm = solved.weave.stationPitchMm;
    metrics.stackHeightMm = solved.weave.stackHeightMm;
    metrics.bundleWidthMm = solved.weave.bundleWidthMm;
    metrics.panelLengthMm = solved.weave.outlineLengthMm ?? recipe.params.widthMm;
  }
  return metrics;
}
