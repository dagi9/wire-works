/**
 * The wire techniques the weave engine can build.
 *
 * A woven panel is one of them, but it is not the only way to bind wire into a
 * shape: a twisted cord and a whip-stitch are made of the same wire, solved
 * with the same rules and checked on the same bench. They share the recipe,
 * the override layer, the cut list and the physical test, so they live in the
 * same document object and in the same panel.
 */
export type WeaveTechnique = 'weave' | 'shape' | 'cord' | 'whip';

export interface TechniqueInfo {
  id: WeaveTechnique;
  /** The name the maker sees. */
  label: string;
  /** One line that says what the technique is. */
  hint: string;
}

export const WEAVE_TECHNIQUES: readonly TechniqueInfo[] = [
  {
    id: 'weave',
    label: 'Woven panel',
    hint: 'Foundation wires with a weaving wire that dives over and under them.'
  },
  {
    id: 'cord',
    label: 'Twisted cord',
    hint: 'Strands laid around each other in a lay, like a rope.'
  },
  {
    id: 'whip',
    label: 'Whip-stitch',
    hint: 'A wire coiled around a core, like a whipped bundle.'
  },
  {
    id: 'shape',
    label: 'Woven shape',
    hint: 'Base wires bent into a shape, bound by a weaving wire that crosses them.'
  }
];

export function techniqueInfo(id: WeaveTechnique): TechniqueInfo {
  return WEAVE_TECHNIQUES.find((entry) => entry.id === id) ?? WEAVE_TECHNIQUES[0];
}

/** The technique of a recipe; a recipe without one is a woven panel. */
export function techniqueOf(value: { technique?: WeaveTechnique } | undefined): WeaveTechnique {
  return value?.technique ?? 'weave';
}

/** Defaults of a twisted cord. */
export const CORD_DEFAULTS = {
  strandCount: 3,
  strandWireMm: 0.8,
  coreWireMm: 0,
  layLengthMm: 12,
  lengthMm: 60,
  layDirection: 1 as 1 | -1,
  tailMm: 10
};

/** Defaults of a whip-stitch. */
export const WHIP_DEFAULTS = {
  coreWireMm: 1.2,
  whipWireMm: 0.3,
  pitchMm: 0.5,
  turns: 12,
  coreTailMm: 10,
  tailMm: 8
};

/**
 * How a shape weave threads its weaving wire through the bundle.
 *
 * `threading` — the weaving wire climbs through the stack of hoops and passes
 * inside or outside each of them.
 *
 * `crossing` — the base wires are nested rings and the weaving wire spirals
 * outwards across them, passing under or over each ring.
 */
export type ShapeWeaveMode = 'threading' | 'crossing';

/** Defaults of a woven shape. */
export const SHAPE_DEFAULTS = {
  shapeMode: 'threading' as ShapeWeaveMode,
  followSketch: false
};
