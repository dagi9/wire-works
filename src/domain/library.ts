import type { ObjectId } from './ids';
import type { ComponentSpec, FindingType } from './components';
import { BEAD_SEEDS, WIRE_GAUGE_DIAMETER_MM, WIRE_GAUGE_SPECS } from './catalogueSeeds';
import { DEFAULT_BEAD_HOLE_CLEARANCE_MM } from './components';
import type { CurveSegment } from '../geometry/curves';

/**
 * E26 — the component library and the technique toolbox.
 *
 * The maker asked for a toolbox: a catalogue of the parts and the techniques
 * they use, so that a new design does not start from zero. The library has two
 * layers:
 *
 *   - the **built-in catalogue** — the seeds below (gauges, beads, findings) and
 *     the technique recipes in `src/domain/recipes.ts`. It ships with the app.
 *   - the **user library** — the entries the maker saved from their own work.
 *     They are parametric: an entry holds the *numbers* of a part, not a frozen
 *     shape, so inserting it gives a live object that can still be edited.
 *
 * An entry is data: it is serialisable, it carries its own tags and it never
 * depends on the geometry of the project it came from.
 */

/** What a library entry describes. */
export type LibraryEntryKind = 'stone' | 'bead' | 'finding' | 'recipe' | 'technique';

export const LIBRARY_ENTRY_KINDS: readonly LibraryEntryKind[] = [
  'stone',
  'bead',
  'finding',
  'recipe',
  'technique'
];

/** The kinds of entries that describe a physical part. */
export const LIBRARY_COMPONENT_KINDS: readonly LibraryEntryKind[] = ['stone', 'bead', 'finding'];

export interface LibraryEntry {
  id: ObjectId;
  kind: LibraryEntryKind;
  name: string;
  /** Free tags for the search ("wrap", "earring", "20g"). */
  tags: string[];
  /** The numbers of the entry — a parametric entry, not frozen geometry. */
  params: Record<string, number | string>;
  /** Where the entry came from. */
  source: 'builtin' | 'user';
  /** One line for the panel. */
  description?: string;
  /** The component kind the entry describes (component entries only). */
  componentKind?: 'stone' | 'bead' | 'finding';
  /** The recipe the entry points at (recipe and technique entries only). */
  recipeId?: ObjectId;
}

/** The library of a project: the entries the maker saved, keyed by entry id. */
export type LibraryStore = Record<ObjectId, LibraryEntry>;

/* -------------------------------------------------------------------------
 * Recipes — the techniques of the toolbox.
 * ---------------------------------------------------------------------- */

/** A number the maker can change when they insert a technique. */
export interface RecipeParam {
  name: string;
  label: string;
  /** The value used when the maker does not change it. */
  default: number;
  min?: number;
  max?: number;
  /** The unit of the value ("mm", "turns", "degrees"). */
  unit?: string;
}

/** One step of a technique. */
export interface RecipeStep {
  id: string;
  title: string;
  description: string;
  materials?: string[];
  tools?: string[];
  /** The time the step takes (minutes) — a workshop estimate. */
  timeMin?: number;
  warnings?: string[];
}

/** A wire path of a recipe, in the local millimetres of the recipe. */
export interface RecipePath {
  /** The local id of the path inside the recipe. */
  id: string;
  /** The segments of the path. */
  segments: CurveSegment[];
  /** The wire diameter (mm). */
  wireDiameterMm: number;
  closed?: boolean;
  /** The local id of the component this path wraps around. */
  wrapsComponent?: string;
  /** The gap between the part and the wire (mm). */
  wrapClearanceMm?: number;
}

/** A relation an instance creates; it refers to the local ids of the recipe. */
export interface RecipeRelation {
  id: string;
  type: 'wrapAround';
  /** The local id of the component that drives the relation. */
  driver: string;
  /** The local id of the path the relation drives. */
  target: string;
  clearanceMm: number;
  wireDiameterMm: number;
  /** The bend radius of the corners of the frame (mm). */
  cornerRadiusMm?: number;
}

/** What a technique builds when it is inserted. */
export interface RecipeInstance {
  components: { id: string; spec: ComponentSpec }[];
  paths: RecipePath[];
  relations: RecipeRelation[];
  /** The name of the group the instance becomes. */
  groupName: string;
}

/**
 * A technique of the toolbox.
 *
 * A recipe is code, not data: it carries the steps of the technique and a
 * builder that turns the maker's numbers into real components, wire paths and
 * relations. What it builds is ordinary document content — editable,
 * checkable and, once inserted, no longer a recipe at all.
 */
export interface Recipe {
  id: ObjectId;
  kind: 'recipe' | 'technique';
  name: string;
  tags: string[];
  description: string;
  /** The numbers the maker can change. */
  params: RecipeParam[];
  /** The steps of the technique. */
  steps: RecipeStep[];
  /** The confidence of the numbers the recipe carries. */
  confidence: 'Heuristic' | 'Exact' | 'Measured';
  /** Build the instance: the components, the wire paths and the relations. */
  build: (params: Record<string, number>) => RecipeInstance;
}

/** The parameters of a recipe with the maker's values filled in. */
export function recipeParams(recipe: Recipe, overrides: Record<string, number> = {}): Record<string, number> {
  const values: Record<string, number> = {};
  for (const param of recipe.params) {
    const override = overrides[param.name];
    const raw = override === undefined ? param.default : override;
    if (!Number.isFinite(raw)) throw new Error(`Recipe parameter ${param.name} must be a number`);
    if (param.min !== undefined && raw < param.min) {
      throw new Error(`Recipe parameter ${param.name} must be at least ${param.min}`);
    }
    if (param.max !== undefined && raw > param.max) {
      throw new Error(`Recipe parameter ${param.name} must be at most ${param.max}`);
    }
    values[param.name] = raw;
  }
  for (const name of Object.keys(overrides)) {
    if (!(name in values)) throw new Error(`Unknown recipe parameter: ${name}`);
  }
  return values;
}

/** The steps of a recipe with their time and their warnings. */
export function recipeTimeMin(recipe: Recipe): number {
  return recipe.steps.reduce((sum, step) => sum + (step.timeMin ?? 0), 0);
}


/* -------------------------------------------------------------------------
 * Seeds — the built-in catalogue.
 * ---------------------------------------------------------------------- */

/** A gauge of wire with the use it is meant for (Appendix G). */
export interface GaugeSeed {
  /** The gauge label, e.g. "20". */
  gauge: string;
  /** The wire diameter in mm. */
  diameterMm: number;
  /** What the maker uses it for. */
  use: string;
  tags: string[];
}

/**
 * The gauges the library offers, with their typical use.
 *
 * The diameters come from the corrected AWG series in `catalogueSeeds.ts`
 * (the prototype's rows 0–9 were corrupt); the uses are the workshop rule of
 * Appendix G.
 */
export const LIBRARY_GAUGE_SEEDS: readonly GaugeSeed[] = [
  { gauge: '28', diameterMm: WIRE_GAUGE_DIAMETER_MM['28'], use: 'coil detail', tags: ['wire', 'fine', 'coil'] },
  { gauge: '26', diameterMm: WIRE_GAUGE_DIAMETER_MM['26'], use: 'fine wrap', tags: ['wire', 'fine', 'wrap'] },
  { gauge: '24', diameterMm: WIRE_GAUGE_DIAMETER_MM['24'], use: 'wrapping wire', tags: ['wire', 'wrap'] },
  { gauge: '22', diameterMm: WIRE_GAUGE_DIAMETER_MM['22'], use: 'wrap / bail', tags: ['wire', 'wrap', 'bail'] },
  { gauge: '20', diameterMm: WIRE_GAUGE_DIAMETER_MM['20'], use: 'components, earring wire', tags: ['wire', 'component', 'earring'] },
  { gauge: '18', diameterMm: WIRE_GAUGE_DIAMETER_MM['18'], use: 'earring wire, jump rings', tags: ['wire', 'earring', 'jump-ring'] },
  { gauge: '16', diameterMm: WIRE_GAUGE_DIAMETER_MM['16'], use: 'jump rings, bracelets', tags: ['wire', 'jump-ring', 'bracelet'] },
  { gauge: '14', diameterMm: WIRE_GAUGE_DIAMETER_MM['14'], use: 'bangles, cuffs', tags: ['wire', 'cuff', 'bangle'] },
  { gauge: '12', diameterMm: WIRE_GAUGE_DIAMETER_MM['12'], use: 'heavy cuffs', tags: ['wire', 'cuff', 'heavy'] }
];

/** A purchased finding of the catalogue. */
export interface FindingSeed {
  id: string;
  name: string;
  findingType: FindingType;
  /** The gauge of the wire the finding is made of ("18"). */
  gauge: string;
  /** The wire diameter (mm). */
  wireDiameterMm: number;
  /** The overall length (mm). */
  lengthMm: number;
  /** The hole or loop diameter (mm). */
  holeDiameterMm?: number;
  tags: string[];
}

/**
 * The purchased findings of the catalogue.
 *
 * The jump rings follow the workshop rule of Appendix G: the wire of a jump
 * ring is 10–18 g. The hole of a jump ring is its inner diameter: the outer
 * diameter minus two wire diameters.
 */
export const LIBRARY_FINDING_SEEDS: readonly FindingSeed[] = [
  {
    id: 'finding-ear-wire-20g',
    name: 'Ear wire 20 g',
    findingType: 'earring-hook',
    gauge: '20',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['20'],
    lengthMm: 20,
    holeDiameterMm: 1.2,
    tags: ['finding', 'earring', 'hook']
  },
  {
    id: 'finding-jump-ring-18g-4mm',
    name: 'Jump ring 18 g · Ø4 mm',
    findingType: 'jump-ring',
    gauge: '18',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['18'],
    lengthMm: 4,
    holeDiameterMm: 4 - 2 * WIRE_GAUGE_DIAMETER_MM['18'],
    tags: ['finding', 'jump-ring', 'closure']
  },
  {
    id: 'finding-jump-ring-16g-5mm',
    name: 'Jump ring 16 g · Ø5 mm',
    findingType: 'jump-ring',
    gauge: '16',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['16'],
    lengthMm: 5,
    holeDiameterMm: 5 - 2 * WIRE_GAUGE_DIAMETER_MM['16'],
    tags: ['finding', 'jump-ring', 'closure']
  },
  {
    id: 'finding-jump-ring-14g-6mm',
    name: 'Jump ring 14 g · Ø6 mm',
    findingType: 'jump-ring',
    gauge: '14',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['14'],
    lengthMm: 6,
    holeDiameterMm: 6 - 2 * WIRE_GAUGE_DIAMETER_MM['14'],
    tags: ['finding', 'jump-ring', 'closure']
  },
  {
    id: 'finding-jump-ring-12g-8mm',
    name: 'Jump ring 12 g · Ø8 mm',
    findingType: 'jump-ring',
    gauge: '12',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['12'],
    lengthMm: 8,
    holeDiameterMm: 8 - 2 * WIRE_GAUGE_DIAMETER_MM['12'],
    tags: ['finding', 'jump-ring', 'closure']
  },
  {
    id: 'finding-jump-ring-10g-10mm',
    name: 'Jump ring 10 g · Ø10 mm',
    findingType: 'jump-ring',
    gauge: '10',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['10'],
    lengthMm: 10,
    holeDiameterMm: 10 - 2 * WIRE_GAUGE_DIAMETER_MM['10'],
    tags: ['finding', 'jump-ring', 'closure']
  },
  {
    id: 'finding-head-pin-20g',
    name: 'Head pin 20 g · 30 mm',
    findingType: 'head-pin',
    gauge: '20',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['20'],
    lengthMm: 30,
    tags: ['finding', 'pin', 'head']
  },
  {
    id: 'finding-head-pin-22g',
    name: 'Head pin 22 g · 25 mm',
    findingType: 'head-pin',
    gauge: '22',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['22'],
    lengthMm: 25,
    tags: ['finding', 'pin', 'head']
  },
  {
    id: 'finding-eye-pin-20g',
    name: 'Eye pin 20 g · 30 mm',
    findingType: 'eye-pin',
    gauge: '20',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['20'],
    lengthMm: 30,
    holeDiameterMm: 1.2,
    tags: ['finding', 'pin', 'eye', 'loop']
  },
  {
    id: 'finding-eye-pin-22g',
    name: 'Eye pin 22 g · 25 mm',
    findingType: 'eye-pin',
    gauge: '22',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['22'],
    lengthMm: 25,
    holeDiameterMm: 1.0,
    tags: ['finding', 'pin', 'eye', 'loop']
  },
  {
    id: 'finding-bail-20g',
    name: 'Bail 20 g',
    findingType: 'bail',
    gauge: '20',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['20'],
    lengthMm: 6,
    holeDiameterMm: 1.2,
    tags: ['finding', 'bail', 'pendant']
  },
  {
    id: 'finding-clasp-20g',
    name: 'Clasp 20 g',
    findingType: 'clasp',
    gauge: '20',
    wireDiameterMm: WIRE_GAUGE_DIAMETER_MM['20'],
    lengthMm: 12,
    holeDiameterMm: 1.6,
    tags: ['finding', 'clasp', 'closure']
  }
];

/** The bead seeds of the catalogue (shared with the E21 component catalogue). */
export const LIBRARY_BEAD_SEEDS = BEAD_SEEDS;

/**
 * The workshop rule for a bead bore (Appendix G).
 *
 * "0.8 mm hole → ≤ 20 g" and so on. The rule speaks of the *thickness* of the
 * wire: a bore of that size takes a wire of that gauge or a finer one. A lower
 * gauge number is a thicker wire, so "finer" means a *higher* number.
 *
 * The seeds are guidance, not certification — the maker still measures their
 * stock.
 */
export const BEAD_HOLE_GAUGE_RULES: readonly { holeMm: number; gaugeLimit: string }[] = [
  { holeMm: 0.8, gaugeLimit: '20' },
  { holeMm: 1.0, gaugeLimit: '20' },
  { holeMm: 1.3, gaugeLimit: '18' },
  { holeMm: 1.6, gaugeLimit: '16' },
  { holeMm: 2.0, gaugeLimit: '14' }
];

/** The gauges the workshop uses (the range of the catalogue). */
export const LIBRARY_GAUGE_RANGE = { thinnest: '12', finest: '28' } as const;

/** The thinnest wire the workshop uses (the fallback when nothing else fits). */
export const THINNEST_GAUGE = LIBRARY_GAUGE_RANGE.finest;

/**
 * The workshop rule for a bore of `holeMm`: the gauge the maker reaches for.
 *
 * The rule is a table of round numbers ("a 1.3 mm bore takes 18 g"), so a bore
 * between two rows takes the limit of the row below it. It is guidance — the
 * exact answer is `maxGaugeForHoleMm`, which measures the wire.
 */
export function workshopGaugeForHoleMm(holeMm: number): string {
  if (!Number.isFinite(holeMm) || holeMm <= 0) throw new Error('Bore diameter must be a positive number');
  let best: { holeMm: number; gaugeLimit: string } | undefined;
  for (const rule of BEAD_HOLE_GAUGE_RULES) {
    if (rule.holeMm > holeMm) continue;
    if (!best || rule.holeMm > best.holeMm) best = rule;
  }
  return best?.gaugeLimit ?? THINNEST_GAUGE;
}

/**
 * The thickest wire that passes through a bore of `holeMm`.
 *
 * The app keeps `clearanceMm` between the wire and the wall of the bore, so
 * the answer is stricter than the workshop rule: a 1.0 mm bore takes 20 g with
 * the clearance, a 0.8 mm bore only 22 g.
 */
export function maxGaugeForHoleMm(holeMm: number, clearanceMm = DEFAULT_BEAD_HOLE_CLEARANCE_MM): string {
  if (!Number.isFinite(holeMm) || holeMm <= 0) throw new Error('Bore diameter must be a positive number');
  const maxWireMm = holeMm - clearanceMm;
  let best: string | undefined;
  for (const spec of WIRE_GAUGE_SPECS) {
    const gauge = Number(spec.gauge);
    if (gauge < Number(LIBRARY_GAUGE_RANGE.thinnest) || gauge > Number(LIBRARY_GAUGE_RANGE.finest)) continue;
    if (spec.diameterMm > maxWireMm) continue;
    // A lower gauge number is a thicker wire: keep the thickest that fits.
    if (best === undefined || gauge < Number(best)) best = spec.gauge;
  }
  // Nothing fits: the thinnest wire of the workshop is the answer, and the
  // caller sees it as "does not fit" through `gaugeFitsHole`.
  return best ?? THINNEST_GAUGE;
}

/** Is the wire of this gauge thick enough to pass through the bore? */
export function gaugeFitsHole(gauge: string, holeMm: number, clearanceMm = DEFAULT_BEAD_HOLE_CLEARANCE_MM): boolean {
  const diameter = WIRE_GAUGE_DIAMETER_MM[gauge];
  if (diameter === undefined) throw new Error(`Unknown wire gauge: ${gauge}`);
  return diameter + clearanceMm <= holeMm;
}

/* -------------------------------------------------------------------------
 * Entries — the parametric description of a part.
 * ---------------------------------------------------------------------- */

/** The parameters of a stone entry. */
export interface StoneEntryParams {
  widthMm: number;
  heightMm: number;
  depthMm: number;
  facetCount?: number;
}

/** The parameters of a bead entry. */
export interface BeadEntryParams {
  outerDiameterMm: number;
  holeDiameterMm: number;
  material?: string;
}

/** The parameters of a finding entry. */
export interface FindingEntryParams {
  findingType: FindingType;
  wireDiameterMm: number;
  lengthMm: number;
  holeDiameterMm?: number;
}

/** Validate an entry; throws with an explicit message on the first problem. */
export function validateLibraryEntry(entry: LibraryEntry): void {
  if (!entry || typeof entry.id !== 'string' || !entry.id) throw new Error('A library entry needs an id');
  if (!LIBRARY_ENTRY_KINDS.includes(entry.kind)) {
    throw new Error(`Unsupported library entry kind: ${String(entry.kind)}`);
  }
  if (!entry.name || !entry.name.trim()) throw new Error('A library entry needs a name');
  if (!Array.isArray(entry.tags)) throw new Error('A library entry needs a list of tags');
  if (entry.source !== 'builtin' && entry.source !== 'user') {
    throw new Error(`Unsupported library entry source: ${String(entry.source)}`);
  }
  if (!entry.params || typeof entry.params !== 'object') {
    throw new Error('A library entry needs its parameters');
  }
  if (LIBRARY_COMPONENT_KINDS.includes(entry.kind) && !entry.componentKind) {
    throw new Error(`A ${entry.kind} entry needs its component kind`);
  }
}

/** The entry of a component: the inverse of `componentSpecFromEntry`. */
export function libraryEntryFromComponent(
  id: ObjectId,
  component: { type: 'stone' | 'bead' | 'finding'; name: string },
  params: Record<string, number | string>,
  source: LibraryEntry['source'] = 'user',
  tags: string[] = []
): LibraryEntry {
  const entry: LibraryEntry = {
    id,
    kind: component.type,
    name: component.name,
    tags: [...tags],
    params: { ...params },
    source,
    componentKind: component.type
  };
  validateLibraryEntry(entry);
  return entry;
}

/**
 * The component spec an entry describes.
 *
 * The entry holds numbers, so the maker can change a dimension when they
 * insert it — the inserted object is a live object, not a copy of a shape.
 */
export function componentSpecFromEntry(
  entry: LibraryEntry,
  overrides: Record<string, number | string> = {},
  position?: { x: number; y: number }
): ComponentSpec {
  const value = (key: string): number | string | undefined =>
    overrides[key] !== undefined ? overrides[key] : entry.params[key];
  const num = (key: string, fallback: number): number => {
    const raw = value(key);
    const parsed = typeof raw === 'number' ? raw : Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const kind = entry.componentKind ?? (entry.kind as 'stone' | 'bead' | 'finding');
  switch (kind) {
    case 'stone':
      return {
        kind: 'stone',
        name: entry.name,
        position,
        widthMm: num('widthMm', 8),
        heightMm: num('heightMm', 6),
        depthMm: num('depthMm', 4),
        facetCount: num('facetCount', 8),
        settingType: 'bezel'
      };
    case 'bead':
      return {
        kind: 'bead',
        name: entry.name,
        position,
        outerDiameterMm: num('outerDiameterMm', 4),
        holeDiameterMm: num('holeDiameterMm', 1),
        material: typeof value('material') === 'string' ? (value('material') as string) : undefined,
        opacity: 0.6
      };
    case 'finding': {
      const findingType = value('findingType');
      return {
        kind: 'finding',
        name: entry.name,
        position,
        findingType:
          findingType === 'earring-hook' ||
          findingType === 'jump-ring' ||
          findingType === 'head-pin' ||
          findingType === 'eye-pin' ||
          findingType === 'clasp' ||
          findingType === 'bail' ||
          findingType === 'connector'
            ? findingType
            : 'connector',
        wireDiameterMm: num('wireDiameterMm', 0.8),
        lengthMm: num('lengthMm', 10),
        holeDiameterMm: value('holeDiameterMm') !== undefined ? num('holeDiameterMm', 1.2) : undefined
      };
    }
  }
}

/** The parameters of a component, as an entry would carry them. */
export function componentParams(component: {
  type: 'stone' | 'bead' | 'finding';
  name?: string;
  widthMm?: number;
  heightMm?: number;
  depthMm?: number;
  facetCount?: number;
  settingType?: string;
  outerDiameterMm?: number;
  holeDiameterMm?: number;
  material?: string;
  findingType?: FindingType;
  wireDiameterMm?: number;
  lengthMm?: number;
}): Record<string, number | string> {
  switch (component.type) {
    case 'stone':
      return {
        widthMm: component.widthMm ?? 8,
        heightMm: component.heightMm ?? 6,
        depthMm: component.depthMm ?? 4,
        facetCount: component.facetCount ?? 8,
        settingType: component.settingType ?? 'bezel'
      };
    case 'bead':
      return {
        outerDiameterMm: component.outerDiameterMm ?? 4,
        holeDiameterMm: component.holeDiameterMm ?? 1,
        material: component.material ?? 'glass'
      };
    case 'finding':
      return {
        findingType: component.findingType ?? 'connector',
        wireDiameterMm: component.wireDiameterMm ?? 0.8,
        lengthMm: component.lengthMm ?? 10,
        holeDiameterMm: component.holeDiameterMm ?? 1.2
      };
  }
}

/* -------------------------------------------------------------------------
 * Search.
 * ---------------------------------------------------------------------- */

/** Does the entry match the search text and the tag filter? */
export function libraryEntryMatches(entry: LibraryEntry, text: string, tags: string[] = []): boolean {
  const needle = text.trim().toLowerCase();
  if (needle) {
    const haystack = `${entry.name} ${entry.description ?? ''} ${entry.tags.join(' ')} ${Object.values(entry.params).join(' ')}`.toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  if (tags.length === 0) return true;
  return tags.every((tag) => entry.tags.some((entryTag) => entryTag.toLowerCase() === tag.toLowerCase()));
}

/** Every tag of the library, sorted. */
export function libraryTags(entries: LibraryEntry[]): string[] {
  const tags = new Set<string>();
  for (const entry of entries) for (const tag of entry.tags) tags.add(tag);
  return [...tags].sort();
}

/** The built-in entries: the findings and the beads of the catalogue. */
export function builtinLibraryEntries(recipeIds: ObjectId[] = []): LibraryEntry[] {
  const entries: LibraryEntry[] = [];
  for (const seed of LIBRARY_FINDING_SEEDS) {
    entries.push({
      id: `lib_${seed.id}`,
      kind: 'finding',
      name: seed.name,
      tags: [...seed.tags],
      params: {
        findingType: seed.findingType,
        wireDiameterMm: seed.wireDiameterMm,
        lengthMm: seed.lengthMm,
        ...(seed.holeDiameterMm !== undefined ? { holeDiameterMm: seed.holeDiameterMm } : {}),
        gauge: seed.gauge
      },
      source: 'builtin',
      description: `${seed.findingType} · ${seed.gauge} g · ${seed.lengthMm} mm`,
      componentKind: 'finding'
    });
  }
  for (const seed of LIBRARY_BEAD_SEEDS) {
    entries.push({
      id: `lib_${seed.id}`,
      kind: 'bead',
      name: seed.name,
      tags: ['bead', seed.material, seed.shape],
      params: {
        outerDiameterMm: seed.outerDiameterMm,
        holeDiameterMm: seed.holeDiameterMm,
        material: seed.material
      },
      source: 'builtin',
      description: `Ø${seed.outerDiameterMm} mm · bore Ø${seed.holeDiameterMm} mm · ${seed.material}`,
      componentKind: 'bead'
    });
  }
  for (const recipeId of recipeIds) {
    entries.push({
      id: `lib_recipe_${recipeId}`,
      kind: 'technique',
      name: recipeId,
      tags: ['technique'],
      params: {},
      source: 'builtin',
      recipeId
    });
  }
  return entries;
}
