import type { SolvedWeave } from './geometry/solve';
import { bendFactorOf } from './geometry/clearance';

/**
 * The bench paperwork for a woven panel: what to cut and what to do.
 *
 * Both are derived from the solved geometry, so they always describe the
 * weave that is actually on screen.
 */

export interface WeaveCutListEntry {
  /** Stable id so the list can be diffed between revisions. */
  id: string;
  role: 'base' | 'weft';
  label: string;
  wireDiameterMm: number;
  /** Length to cut to — the longest strand of the group. */
  lengthMm: number;
  /** Shortest strand of the group; strands differ where the base wires ripple. */
  minLengthMm: number;
  count: number;
}

export interface WeaveAssemblyStep {
  step: number;
  title: string;
  detail: string;
  warning?: string;
}

const round = (value: number, decimals = 2): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/** The names the cut list gives the two roles, per technique. */
function roleLabels(technique: string): { base: string; weft: string } {
  if (technique === 'cord') return { base: 'Core wire', weft: 'Cord strand' };
  if (technique === 'whip') return { base: 'Core wire', weft: 'Whipping wire' };
  if (technique === 'shape') {
    return { base: 'Base wire (bent into the outline)', weft: 'Weaving wire (one per station)' };
  }
  return { base: 'Base (foundation) wire', weft: 'Weaving wire' };
}

/** Group the strands into cut instructions. */
export function weaveCutList(weave: SolvedWeave): WeaveCutListEntry[] {
  const labels = roleLabels(weave.technique ?? 'weave');
  const groups = new Map<string, WeaveCutListEntry & { min: number }>();
  for (const strand of weave.strands) {
    const length = round(strand.lengthMm);
    const key = `${strand.role}:${strand.wireDiameterMm}`;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      existing.lengthMm = Math.max(existing.lengthMm, length);
      existing.min = Math.min(existing.min, length);
      continue;
    }
    groups.set(key, {
      id: key,
      role: strand.role,
      label: strand.role === 'base' ? labels.base : labels.weft,
      wireDiameterMm: strand.wireDiameterMm,
      lengthMm: length,
      minLengthMm: length,
      min: length,
      count: 1
    });
  }
  return [...groups.values()]
    .map(({ min, ...entry }) => ({ ...entry, minLengthMm: min }))
    .sort((a, b) => (a.role === b.role ? a.lengthMm - b.lengthMm : a.role === 'base' ? -1 : 1));
}

/** The bench steps for a twisted cord. */
function cordAssemblySteps(weave: SolvedWeave): WeaveAssemblyStep[] {
  const cutList = weaveCutList(weave);
  const core = cutList.find((entry) => entry.role === 'base');
  const strand = cutList.find((entry) => entry.role === 'weft');
  const steps: WeaveAssemblyStep[] = [];
  let step = 1;
  if (core) {
    steps.push({
      step: step++,
      title: 'Cut the core',
      detail: `Cut ${core.count} core wire${core.count === 1 ? '' : 's'} of Ø${core.wireDiameterMm} mm, each ${core.lengthMm.toFixed(1)} mm long.`
    });
  }
  if (strand) {
    steps.push({
      step: step++,
      title: 'Cut the strands',
      detail: `Cut ${strand.count} strand${strand.count === 1 ? '' : 's'} of Ø${strand.wireDiameterMm} mm, each ${strand.lengthMm.toFixed(1)} mm long. The tails are already included.`
    });
  }
  steps.push({
    step: step++,
    title: 'Build the lay',
    detail: `Hold the strands together and twist them ${(weave.layAngleDeg ?? 0).toFixed(0)}° against the axis — one turn in ${(weave.layLengthMm ?? 0).toFixed(1)} mm. The finished cord is ${(weave.cordDiameterMm ?? 0).toFixed(2)} mm across.`
  });
  steps.push({
    step: step++,
    title: 'Watch the bend',
    detail: `Every strand bends to ${(weave.transitionRadiusMm ?? 0).toFixed(2)} mm (${(weave.transitionBendFactor ?? 0).toFixed(2)}× the wire diameter) around the bundle. Keep the pull even so the strands sit on each other and not on each other's edges.`,
    warning:
      (weave.transitionBendFactor ?? 0) < 1.5
        ? 'This bend is tight. Use a longer lay or a thicker strand.'
        : undefined
  });
  steps.push({
    step: step++,
    title: 'Finish the ends',
    detail: 'Bind the tails of the strands around the core, trim them flush and burnish the end so it does not catch.'
  });
  return steps;
}

/** The bench steps for a whip-stitch. */
function whipAssemblySteps(weave: SolvedWeave): WeaveAssemblyStep[] {
  const cutList = weaveCutList(weave);
  const core = cutList.find((entry) => entry.role === 'base');
  const whip = cutList.find((entry) => entry.role === 'weft');
  const steps: WeaveAssemblyStep[] = [];
  let step = 1;
  if (core) {
    steps.push({
      step: step++,
      title: 'Cut the core',
      detail: `Cut the core wire of Ø${core.wireDiameterMm} mm, ${core.lengthMm.toFixed(1)} mm long.`
    });
  }
  if (whip) {
    steps.push({
      step: step++,
      title: 'Cut the whipping wire',
      detail: `Cut ${whip.lengthMm.toFixed(1)} mm of Ø${whip.wireDiameterMm} mm whipping wire. The tails are already included.`
    });
  }
  steps.push({
    step: step++,
    title: 'Wind the coil',
    detail: `Hold the core straight and wind the whipping wire on with a pitch of ${(weave.coilPitchMm ?? 0).toFixed(2)} mm — ${(weave.turns ?? 0)} coils over ${(weave.whippedLengthMm ?? 0).toFixed(1)} mm. The coil is ${(weave.coilDiameterMm ?? 0).toFixed(2)} mm across.`,
    warning: 'Keep the coils side by side. A coil that rides over its neighbour will not lie flat.'
  });
  steps.push({
    step: step++,
    title: 'Watch the bend',
    detail: `The whipping wire bends to ${(weave.transitionRadiusMm ?? 0).toFixed(2)} mm (${(weave.transitionBendFactor ?? 0).toFixed(2)}× the wire diameter) around the core.`,
    warning:
      (weave.transitionBendFactor ?? 0) < 1.5
        ? 'This bend is tight. Use a thicker core or a thinner whipping wire.'
        : undefined
  });
  steps.push({
    step: step++,
    title: 'Tuck the ends',
    detail: 'Bend the last coil over the tail and press it flat with pliers, then push the wire end back under the coil.'
  });
  return steps;
}

/** The bench steps for weaving a shape. */
function shapeAssemblySteps(weave: SolvedWeave): WeaveAssemblyStep[] {
  const cutList = weaveCutList(weave);
  const base = cutList.find((entry) => entry.role === 'base');
  const weft = cutList.find((entry) => entry.role === 'weft');
  const crossing = weave.shapeMode === 'crossing';
  const stations = weave.strands.filter((strand) => strand.role === 'weft').length;
  const hoops = weave.strands.filter((strand) => strand.role === 'base').length;
  const steps: WeaveAssemblyStep[] = [];
  let step = 1;

  if (base) {
    steps.push({
      step: step++,
      title: 'Cut the base wires',
      detail: `Cut ${base.count} base wire${base.count === 1 ? '' : 's'} of Ø${base.wireDiameterMm} mm, each ${base.lengthMm.toFixed(1)} mm long — the length of the outline.${base.count > 1 ? ` Every one of them is bent into the same shape, so cut them all to the same length.` : ''}`
    });
  }
  if (weft) {
    steps.push({
      step: step++,
      title: 'Cut the weaving wires',
      detail: `Cut ${weft.count} weaving wire${weft.count === 1 ? '' : 's'} of Ø${weft.wireDiameterMm} mm, each ${weft.lengthMm.toFixed(1)} mm long. There is one per station, and the tails are already included.`
    });
  }
  steps.push({
    step: step++,
    title: crossing ? 'Bend the rings' : 'Bend the hoops',
    detail: crossing
      ? `Bend each base wire into the outline and set it on a round former ${(weave.bundleWidthMm ?? 0).toFixed(1)} mm wide in total: the wires are nested rings, each one outside the last.`
      : `Bend each base wire into the outline and close it into a hoop. The hoops are stacked on top of each other, ${(weave.stackHeightMm ?? 0).toFixed(1)} mm tall.`,
    warning: 'Work the bends around a former, not around a corner: the wire keeps its shape only if the bend is spread out.'
  });
  steps.push({
    step: step++,
    title: 'Stack the base wires',
    detail: `Lay the ${hoops} base wire${hoops === 1 ? '' : 's'} one on top of the other and pin them at the rim so they cannot roll. They sit ${((weave.baseGapMm ?? 0) + (base?.wireDiameterMm ?? 0)).toFixed(2)} mm apart — the weaving wire has to be able to slip over the rim, so leave that gap open.`,
    warning:
      (weave.transitionBendFactor ?? 0) < 1.5
        ? 'This bend is tight. Open the stack or use a thinner weaving wire.'
        : undefined
  });
  steps.push({
    step: step++,
    title: crossing ? 'Spiral the weaving wires' : 'Thread the weaving wires',
    detail: crossing
      ? `Work the weaving wires outwards across the rings: at every ring the wire passes under it where the cell is filled and over it where the cell is open. The draft is read ring by ring.`
      : `Work the weaving wires through the stack: at every hoop the wire passes inside it where the cell is filled and outside it where the cell is open. The wire changes sides in the gap between two hoops, so the gap has to stay open.`,
    warning: 'Never pull the weaving wire hard against the base wires: the wire kinks if it is bent too sharply.'
  });
  steps.push({
    step: step++,
    title: 'Keep the stations even',
    detail: `The ${stations} weaving wires sit ${(weave.stationPitchMm ?? 0).toFixed(2)} mm apart along the outline. Push each one down to the outline before the next, so the stations stay the same distance apart all the way round.`
  });
  steps.push({
    step: step++,
    title: 'Watch the bend',
    detail: `Every time the weaving wire changes side it bends to a ${(weave.transitionRadiusMm ?? 0).toFixed(2)} mm radius (${(weave.transitionBendFactor ?? 0).toFixed(2)}× the wire diameter). If the stack does not open far enough the wire will crease — spread the hoops by hand before pulling the pick through.`,
    warning:
      (weave.transitionBendFactor ?? 0) < 1.5
        ? 'This bend is tight. Use a thinner weaving wire or leave more room between the base wires.'
        : undefined
  });
  steps.push({
    step: step++,
    title: 'Finish and trim',
    detail: 'Twist the tails of the last weaving wire around the bundle, pull the shape flat against the outline and trim the tails. Leave a little slack in the tails until the wire has relaxed.'
  });
  return steps;
}

/** The bench steps for weaving the panel. */
export function weaveAssemblySteps(weave: SolvedWeave): WeaveAssemblyStep[] {
  if (weave.technique === 'cord') return cordAssemblySteps(weave);
  if (weave.technique === 'whip') return whipAssemblySteps(weave);
  if (weave.technique === 'shape') return shapeAssemblySteps(weave);

  const cutList = weaveCutList(weave);
  const base = cutList.find((entry) => entry.role === 'base');
  const weft = cutList.find((entry) => entry.role === 'weft');
  const steps: WeaveAssemblyStep[] = [];

  let step = 1;
  if (base) {
    steps.push({
      step: step++,
      title: 'Cut the base wires',
      detail: `Cut ${base.count} base wire${base.count === 1 ? '' : 's'} of Ø${base.wireDiameterMm} mm, each ${base.lengthMm.toFixed(1)} mm long.`
    });
  }
  if (weft) {
    const spread = weft.lengthMm - weft.minLengthMm;
    steps.push({
      step: step++,
      title: 'Cut the weaving wire',
      detail: `Cut ${weft.count} weaving wire${weft.count === 1 ? '' : 's'} of Ø${weft.wireDiameterMm} mm, each ${weft.lengthMm.toFixed(1)} mm long. The tie-off turns and tails are already included.${
        spread > 0.05 ? ` The picks differ by up to ${spread.toFixed(1)} mm — cut them all to the longest and trim after weaving.` : ''
      }`
    });
  }
  steps.push({
    step: step++,
    title: 'Set the base wires',
    detail: `Lay the base wires parallel and straight on a flat bench. They rest ${weave.baseGapMm.toFixed(2)} mm apart and open to ${weave.transitionGapMm.toFixed(2)} mm wherever the weaving wire dives between them.`
  });
  steps.push({
    step: step++,
    title: 'Tie on the first pick',
    detail: 'Wrap the first weaving wire around the end base wire, then work across the panel following the draft: over where the cell is filled, under where it is open.'
  });
  steps.push({
    step: step++,
    title: 'Work the picks',
    detail: `Beat each pick up against the previous one so the panel stays ${weave.pickSpacingMm.toFixed(2)} mm per pick. Keep an even pull — the weaving wire grips only when the base wires stay tight against each other.`,
    warning: 'Never pull the weaving wire hard against the base wires: the wire kinks if it is bent too sharply.'
  });
  const bendFactor = bendFactorOf(weave.transitionRadiusMm, weft?.wireDiameterMm ?? 1);
  steps.push({
    step: step++,
    title: 'Watch the dive',
    detail: `Every time the weaving wire changes side it dives through the gap with a bend radius of ${weave.transitionRadiusMm.toFixed(2)} mm (${bendFactor.toFixed(2)}× the wire diameter). If the base wires do not open far enough the wire will crease — spread the pair by hand before pulling the pick through.`,
    warning: bendFactor < 1.5 ? 'This bend is tight. Use a thinner weaving wire or leave more room between the base wires.' : undefined
  });
  steps.push({
    step: step++,
    title: 'Finish and trim',
    detail: 'Wrap the last pick around the end base wire, pull the panel flat and trim the tails. Leave a little slack in the tails until the panel has relaxed.'
  });
  return steps;
}
