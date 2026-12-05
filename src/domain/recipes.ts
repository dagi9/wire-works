import type { ObjectId } from './ids';
import type { CurveSegment } from '../geometry/curves';
import { ellipseSegments } from '../geometry/shapes';
import type { Vec2 } from '../math/vector';
import { WIRE_GAUGE_DIAMETER_MM } from './catalogueSeeds';
import { BEND_RADIUS_FACTOR } from './wireMechanics';
import type { Recipe, RecipeInstance, RecipePath, RecipeRelation, RecipeStep } from './library';

/**
 * E26 — the technique toolbox.
 *
 * Twelve techniques the maker uses again and again: a stone in a bezel, a
 * prong setting, a wrapped stone, a bail for a bead, a bead on a head pin, an
 * eye pin loop, a jump ring, a coil, a spiral, an ear wire, a cuff and a
 * finger ring.
 *
 * Every recipe builds *real* content: components, wire paths and relations.
 * What it builds is ordinary document content — the maker can move it, change
 * it, and the checks of the project run on it like on everything else.
 *
 * The steps of the techniques are ported from the prototype's
 * `generateInstructions` (the description, the materials, the tools, the time
 * and the warnings) and the resin numbers from the prototype's `resin.ts`
 * (`RESIN_TYPES`, the meniscus and the cure schedule). The logic is ported,
 * the files are not.
 */

const DEG = Math.PI / 180;

/** A wire path built from segments. */
function path(
  id: string,
  segments: CurveSegment[],
  wireDiameterMm: number,
  extra: Partial<RecipePath> = {}
): RecipePath {
  return { id, segments, wireDiameterMm, ...extra };
}

/**
 * A closed circle: one full arc.
 *
 * A single arc of 360° is the honest way to draw a ring — the jig reads a
 * closed curve as a wrap, and the cut list counts it once.
 */
export function circleArcs(centre: Vec2, radiusMm: number): CurveSegment[] {
  return [
    {
      type: 'arc',
      center: { ...centre },
      radiusMm,
      startAngleRad: 0,
      sweepAngleRad: 2 * Math.PI
    }
  ];
}

/** An open circle (a cuff, an earring hook) — the same arcs without the closing. */
export function openCircleArcs(centre: Vec2, radiusMm: number, gapDeg: number): CurveSegment[] {
  const sweep = (360 - gapDeg) / 4;
  const segments: CurveSegment[] = [];
  for (let i = 0; i < 4; i += 1) {
    segments.push({
      type: 'arc',
      center: { ...centre },
      radiusMm,
      startAngleRad: (gapDeg / 2 + i * sweep) * DEG,
      sweepAngleRad: sweep * DEG
    });
  }
  return segments;
}

/**
 * A smooth curve through a list of points (Catmull-Rom, read as cubic Béziers).
 *
 * The spiral needs a curve that winds inwards without a corner at every
 * sample; a chain of cubics gives the maker a path the jig can read as a bend
 * instead of a polygon.
 */
export function smoothSegments(points: Vec2[]): CurveSegment[] {
  if (points.length < 2) return [];
  const segments: CurveSegment[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    segments.push({
      type: 'cubic',
      p0: p1,
      p1: { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 },
      p2: { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 },
      p3: p2
    });
  }
  return segments;
}

/**
 * A spiral: the wire winds inwards (a flat spiral, not a coil).
 *
 * The spiral is fitted with Hermite tangents taken from the true spiral, so
 * every bend of the fitted curve keeps the radius of the spiral itself. A
 * spline through sample points alone cuts the corners and would report a bend
 * that the wire never makes.
 */
export function spiralSegments(
  centre: Vec2,
  outerRadiusMm: number,
  innerRadiusMm: number,
  turns: number
): CurveSegment[] {
  const samples = Math.max(8, Math.round(turns * 12));
  const totalSweepRad = turns * 2 * Math.PI;
  const stepRad = totalSweepRad / samples;
  // The spiral winds inwards at a constant rate: dr/dθ.
  const slopeMmPerRad = (innerRadiusMm - outerRadiusMm) / totalSweepRad;
  const pointAt = (t: number): Vec2 => {
    const angle = t * totalSweepRad;
    const radius = outerRadiusMm + (innerRadiusMm - outerRadiusMm) * t;
    return { x: centre.x + Math.cos(angle) * radius, y: centre.y + Math.sin(angle) * radius };
  };
  const tangentAt = (t: number): Vec2 => {
    const angle = t * totalSweepRad;
    const radius = outerRadiusMm + (innerRadiusMm - outerRadiusMm) * t;
    return {
      x: (slopeMmPerRad * Math.cos(angle) - radius * Math.sin(angle)) * stepRad,
      y: (slopeMmPerRad * Math.sin(angle) + radius * Math.cos(angle)) * stepRad
    };
  };
  const segments: CurveSegment[] = [];
  for (let i = 0; i < samples; i += 1) {
    const t0 = i / samples;
    const t1 = (i + 1) / samples;
    const p0 = pointAt(t0);
    const p1 = pointAt(t1);
    const m0 = tangentAt(t0);
    const m1 = tangentAt(t1);
    segments.push({
      type: 'cubic',
      p0,
      p1: { x: p0.x + m0.x / 3, y: p0.y + m0.y / 3 },
      p2: { x: p1.x - m1.x / 3, y: p1.y - m1.y / 3 },
      p3: p1
    });
  }
  return segments;
}

/**
 * A helix around a mandrel: the coil a maker winds and slides off.
 *
 * Every turn is a full circle; the wire climbs one pitch (the wire diameter)
 * per turn, so the turns lie side by side.
 */
export function helixSegments(centre: Vec2, radiusMm: number, pitchMm: number, turns: number): CurveSegment[] {
  const count = Math.max(1, Math.round(turns));
  const segments: CurveSegment[] = [];
  for (let i = 0; i < count; i += 1) {
    const y = centre.y + i * pitchMm;
    segments.push({
      type: 'arc',
      center: { x: centre.x, y },
      radiusMm,
      startAngleRad: -90 * DEG,
      sweepAngleRad: 2 * Math.PI
    });
    if (i < count - 1) {
      segments.push({
        type: 'line',
        start: { x: centre.x, y: y - radiusMm },
        end: { x: centre.x, y: y + pitchMm - radiusMm }
      });
    }
  }
  return segments;
}

/** A rectangle with rounded corners: four lines and four arcs. */
export function roundedRectSegments(
  centre: Vec2,
  widthMm: number,
  heightMm: number,
  radiusMm: number
): CurveSegment[] {
  const r = Math.min(radiusMm, widthMm / 2, heightMm / 2);
  const x0 = centre.x - widthMm / 2 + r;
  const x1 = centre.x + widthMm / 2 - r;
  const y0 = centre.y - heightMm / 2 + r;
  const y1 = centre.y + heightMm / 2 - r;
  return [
    { type: 'line', start: { x: x0, y: centre.y - heightMm / 2 }, end: { x: x1, y: centre.y - heightMm / 2 } },
    {
      type: 'arc',
      center: { x: x1, y: y0 },
      radiusMm: r,
      startAngleRad: -90 * DEG,
      sweepAngleRad: 90 * DEG
    },
    { type: 'line', start: { x: centre.x + widthMm / 2, y: y0 }, end: { x: centre.x + widthMm / 2, y: y1 } },
    {
      type: 'arc',
      center: { x: x1, y: y1 },
      radiusMm: r,
      startAngleRad: 0,
      sweepAngleRad: 90 * DEG
    },
    { type: 'line', start: { x: x1, y: centre.y + heightMm / 2 }, end: { x: x0, y: centre.y + heightMm / 2 } },
    {
      type: 'arc',
      center: { x: x0, y: y1 },
      radiusMm: r,
      startAngleRad: 90 * DEG,
      sweepAngleRad: 90 * DEG
    },
    { type: 'line', start: { x: centre.x - widthMm / 2, y: y1 }, end: { x: centre.x - widthMm / 2, y: y0 } },
    {
      type: 'arc',
      center: { x: x0, y: y0 },
      radiusMm: r,
      startAngleRad: 180 * DEG,
      sweepAngleRad: 90 * DEG
    }
  ];
}

/** The resin types of the prototype, ported as data. */
export interface ResinTypeSeed {
  id: string;
  name: string;
  /** The density in g/cm³. */
  density: number;
  /** The depth the lamp cures in one pass (mm). */
  cureDepthMm: number;
  /** The shrinkage in per cent. */
  shrinkagePct: number;
  /** The viscosity in mPa·s. */
  viscosity: number;
  /** Can the resin touch copper directly? */
  worksWithCopper: boolean;
  notes: string;
}

/** The resin types of the catalogue (ported from the prototype's `RESIN_TYPES`). */
export const RESIN_TYPE_SEEDS: readonly ResinTypeSeed[] = [
  {
    id: 'standard',
    name: 'Standard UV resin',
    density: 1.1,
    cureDepthMm: 2.0,
    shrinkagePct: 3.5,
    viscosity: 500,
    worksWithCopper: false,
    notes: 'Standard clear resin'
  },
  {
    id: 'clear',
    name: 'Clear UV resin',
    density: 1.12,
    cureDepthMm: 2.5,
    shrinkagePct: 2.8,
    viscosity: 450,
    worksWithCopper: false,
    notes: 'Cures crystal clear'
  },
  {
    id: 'epoxy-coat',
    name: 'UV epoxy coat',
    density: 1.08,
    cureDepthMm: 1.5,
    shrinkagePct: 2.0,
    viscosity: 800,
    worksWithCopper: true,
    notes: 'Best for direct copper contact, self-leveling'
  },
  {
    id: 'ceramic',
    name: 'Ceramic UV resin',
    density: 1.45,
    cureDepthMm: 1.8,
    shrinkagePct: 1.5,
    viscosity: 900,
    worksWithCopper: true,
    notes: 'High build, great for bezels'
  }
];

/**
 * The height of the meniscus of a resin in a round cavity (mm).
 *
 * Ported from the prototype's `calculateMeniscus`: the height follows from the
 * surface tension, the contact angle, the density and the mean radius of the
 * cavity.
 */
export function calculateMeniscusHeightMm(
  perimeterLengthMm: number,
  density = 1.1,
  surfaceTension = 40,
  contactAngleDeg = 60
): number {
  if (!Number.isFinite(perimeterLengthMm) || perimeterLengthMm <= 0) {
    throw new Error('The perimeter of the cavity must be a positive number');
  }
  const meanRadius = perimeterLengthMm / (2 * Math.PI);
  const g = 9806; // mm/s²
  return (
    (2 * surfaceTension * Math.cos(contactAngleDeg * DEG)) / (density * g * meanRadius)
  );
}

/**
 * The cure schedule of a resin pour (ported from the prototype's
 * `calculateCureSchedule`): one layer per pass of the lamp.
 */
export function calculateCureSchedule(
  volumeMl: number,
  cureDepthMm: number,
  lampWatts = 36,
  safetyFactor = 1.2
): { layerIndex: number; thicknessMm: number; uvTimeSec: number; lampWatts: number }[] {
  if (!Number.isFinite(volumeMl) || volumeMl <= 0) throw new Error('The pour volume must be positive');
  if (!Number.isFinite(cureDepthMm) || cureDepthMm <= 0) throw new Error('The cure depth must be positive');
  const steps: { layerIndex: number; thicknessMm: number; uvTimeSec: number; lampWatts: number }[] = [];
  if (volumeMl <= cureDepthMm * 2) {
    steps.push({
      layerIndex: 0,
      thicknessMm: Math.min(volumeMl, cureDepthMm),
      uvTimeSec: 30 * safetyFactor,
      lampWatts
    });
    return steps;
  }
  const layers = Math.ceil(volumeMl / (cureDepthMm * 2));
  for (let i = 0; i < layers; i += 1) {
    steps.push({
      layerIndex: i,
      thicknessMm: Math.min(cureDepthMm, volumeMl - i * cureDepthMm),
      uvTimeSec: 25 * safetyFactor,
      lampWatts
    });
  }
  return steps;
}

/** The steps every recipe starts with: cut the wire. */
function cutWireStep(wireDiameterMm: number, lengthMm: number): RecipeStep {
  return {
    id: 'cut-wire',
    title: 'Cut the wire',
    description: `Cut ${lengthMm.toFixed(0)} mm of Ø${wireDiameterMm.toFixed(2)} mm wire for the section.`,
    materials: [`Ø${wireDiameterMm.toFixed(2)} mm wire`],
    tools: ['Wire cutters', 'Measuring tape'],
    timeMin: 5
  };
}

/* -------------------------------------------------------------------------
 * The geometry a technique needs to be makeable.
 * ---------------------------------------------------------------------- */

const SQRT2 = Math.SQRT2;

/**
 * The bend radius the app assumes when it does not know the temper.
 *
 * A recipe cannot read the material batch of the project it lands in, so it
 * uses the conservative factor — the same one the makeability engine uses when
 * the project has no batch. The maker who knows their wire (dead-soft, 1.0×)
 * can change the corner radius of the frame afterwards.
 */
export function assumedMinBendRadiusMm(wireDiameterMm: number): number {
  return BEND_RADIUS_FACTOR.unknown * wireDiameterMm;
}

/** The frame of a stone that the wire can really bend. */
export interface WrapFrameGeometry {
  /** The gap between the wire surface and the part (mm) — what the maker asked for. */
  clearanceMm: number;
  /** The radius of the corners of the frame (mm) — a bend the wire can hold. */
  cornerRadiusMm: number;
  /** The distance of the wire centreline from the outline of the part (mm). */
  offsetMm: number;
}

/**
 * The frame of a part that the wire can really bend.
 *
 * Two rules fight each other here:
 *
 *   - the **corner of the frame is a bend**, so it has to hold the radius the
 *     wire can take in its temper;
 *   - the **frame has to clear the part** all the way round, with the same
 *     working gap the maker asked for.
 *
 * A corner that is rounded more than the gap cuts into the corner of the part:
 * the fillet of the frame swings back towards the part, so the gap at the
 * corner shrinks to `r − √2 (r − d)` — the distance from the part corner to
 * the wire centreline. The offset grows until that distance is the gap the
 * maker asked for, and the result is a frame that hugs the part as closely as
 * the bend allows.
 */
export function wrapFrameGeometry(
  wireDiameterMm: number,
  partWidthMm: number,
  partHeightMm: number,
  requestedClearanceMm: number,
  minBendRadiusMm: number
): WrapFrameGeometry {
  const wireRadiusMm = wireDiameterMm / 2;
  // The corner of the frame is a bend: it has to hold the radius of the wire.
  let cornerRadiusMm = Math.max(minBendRadiusMm, wireRadiusMm + requestedClearanceMm);
  // The distance of the centreline from the outline: the working gap plus the
  // radius of the wire, grown until the rounded corner keeps that gap too.
  const neededOffsetMm =
    (wireRadiusMm + requestedClearanceMm + cornerRadiusMm * (SQRT2 - 1)) / SQRT2;
  const offsetMm = Math.max(wireRadiusMm + requestedClearanceMm, neededOffsetMm);
  // The straight edges have to survive: the frame of a small part cannot hold
  // a big bend. The maker gets the biggest corner that fits — and a finding
  // from the makeability engine when the bend is then too tight.
  const maxCornerRadiusMm = Math.min(
    (partWidthMm + 2 * offsetMm) / 2,
    (partHeightMm + 2 * offsetMm) / 2
  );
  if (cornerRadiusMm > maxCornerRadiusMm) cornerRadiusMm = Math.max(maxCornerRadiusMm, wireRadiusMm);
  return {
    clearanceMm: offsetMm - wireRadiusMm,
    cornerRadiusMm,
    offsetMm
  };
}

/**
 * The working gap between a wire and the part it stands next to (mm).
 *
 * The gap is a tenth of the wire diameter, but never less than a tenth of a
 * millimetre — enough for the wire to move without touching the stone.
 */
export function workingGapMm(wireDiameterMm: number): number {
  return Math.max(0.1, wireDiameterMm * 0.1);
}

/* -------------------------------------------------------------------------
 * The techniques.
 * ---------------------------------------------------------------------- */

const bezelStone: Recipe = {
  id: 'rcp_bezel_stone' as ObjectId,
  kind: 'technique',
  name: 'Bezel stone',
  tags: ['stone', 'setting', 'bezel'],
  description: 'A stone held in a frame of wire that runs around its girdle.',
  confidence: 'Heuristic',
  params: [
    { name: 'stoneWidthMm', label: 'Stone width', default: 8, min: 1, max: 60, unit: 'mm' },
    { name: 'stoneHeightMm', label: 'Stone height', default: 6, min: 1, max: 60, unit: 'mm' },
    { name: 'stoneDepthMm', label: 'Stone depth', default: 4, min: 0.5, max: 40, unit: 'mm' },
    { name: 'wireDiameterMm', label: 'Wire diameter', default: 0.8, min: 0.2, max: 3, unit: 'mm' },
    { name: 'clearanceMm', label: 'Clearance', default: 0.2, min: 0, max: 2, unit: 'mm' }
  ],
  steps: [
    cutWireStep(0.8, 0),
    {
      id: 'seat',
      title: 'Seat the stone',
      description: 'Hold the stone on the mandrel and press the frame wire against the girdle.',
      materials: ['Stone', 'Mandrel'],
      tools: ['Round-nose pliers'],
      timeMin: 10
    },
    {
      id: 'corners',
      title: 'Form the corners',
      description: 'Bend the wire over the corners of the stone; the radius of the corner has to hold the bend of the wire.',
      materials: [],
      tools: ['Round-nose pliers'],
      timeMin: 15,
      warnings: ['Make a test piece before a tight corner.']
    }
  ],
  build: (params) => {
    const stoneWidthMm = params.stoneWidthMm;
    const stoneHeightMm = params.stoneHeightMm;
    const wireDiameterMm = params.wireDiameterMm;
    const frame = wrapFrameGeometry(
      wireDiameterMm,
      stoneWidthMm,
      stoneHeightMm,
      params.clearanceMm,
      assumedMinBendRadiusMm(wireDiameterMm)
    );
    const frameWidth = stoneWidthMm + 2 * frame.offsetMm;
    const frameHeight = stoneHeightMm + 2 * frame.offsetMm;
    return {
      components: [
        {
          id: 'stone',
          spec: {
            kind: 'stone',
            name: 'Bezel stone',
            position: { x: 0, y: 0 },
            widthMm: stoneWidthMm,
            heightMm: stoneHeightMm,
            depthMm: params.stoneDepthMm,
            settingType: 'bezel'
          }
        }
      ],
      paths: [
        path(
          'frame',
          roundedRectSegments(
            { x: 0, y: 0 },
            frameWidth,
            frameHeight,
            frame.cornerRadiusMm
          ),
          wireDiameterMm,
          { wrapsComponent: 'stone', wrapClearanceMm: frame.clearanceMm }
        )
      ],
      relations: [
        {
          id: 'wrap',
          type: 'wrapAround',
          driver: 'stone',
          target: 'frame',
          clearanceMm: frame.clearanceMm,
          wireDiameterMm,
          cornerRadiusMm: frame.cornerRadiusMm
        }
      ],
      groupName: 'bezel stone'
    };
  }
};

const prongStone: Recipe = {
  id: 'rcp_prong_stone' as ObjectId,
  kind: 'technique',
  name: 'Prong stone',
  tags: ['stone', 'setting', 'prong'],
  description: 'A stone held by four prongs that rise over its girdle.',
  confidence: 'Heuristic',
  params: [
    { name: 'stoneWidthMm', label: 'Stone width', default: 8, min: 1, max: 60, unit: 'mm' },
    { name: 'stoneHeightMm', label: 'Stone height', default: 6, min: 1, max: 60, unit: 'mm' },
    { name: 'stoneDepthMm', label: 'Stone depth', default: 4, min: 0.5, max: 40, unit: 'mm' },
    { name: 'wireDiameterMm', label: 'Wire diameter', default: 0.6, min: 0.2, max: 3, unit: 'mm' },
    { name: 'prongHeightMm', label: 'Prong height', default: 3, min: 0.5, max: 20, unit: 'mm' }
  ],
  steps: [
    cutWireStep(0.6, 0),
    {
      id: 'prongs',
      title: 'Form the prongs',
      description: 'Cut four short lengths of wire and bend a hook at the end of each one.',
      materials: ['Stone'],
      tools: ['Round-nose pliers', 'Flush cutters'],
      timeMin: 20
    },
    {
      id: 'seat',
      title: 'Seat the prongs',
      description: 'Press the prongs over the girdle of the stone, two on each side.',
      materials: [],
      tools: ['Chain-nose pliers'],
      timeMin: 10
    }
  ],
  build: (params) => {
    const wireDiameterMm = params.wireDiameterMm;
    const prongHeightMm = params.prongHeightMm;
    const halfWidth = params.stoneWidthMm / 2;
    const halfHeight = params.stoneHeightMm / 2;
    // A prong stands *beside* the girdle and is pressed over it at the bench.
    // The app keeps the wire body outside the stone, so the prong waits at the
    // working gap from the edge of the stone.
    const gapMm = workingGapMm(wireDiameterMm);
    const offsetMm = wireDiameterMm / 2 + gapMm;
    const corners: { x: number; y: number }[] = [
      { x: -halfWidth - offsetMm, y: -halfHeight },
      { x: halfWidth + offsetMm, y: -halfHeight },
      { x: halfWidth + offsetMm, y: halfHeight },
      { x: -halfWidth - offsetMm, y: halfHeight }
    ];
    return {
      components: [
        {
          id: 'stone',
          spec: {
            kind: 'stone',
            name: 'Prong stone',
            position: { x: 0, y: 0 },
            widthMm: params.stoneWidthMm,
            heightMm: params.stoneHeightMm,
            depthMm: params.stoneDepthMm,
            settingType: 'prong'
          }
        }
      ],
      paths: corners.map((corner, index) =>
        path(
          `prong-${index + 1}`,
          [
            {
              type: 'line',
              start: { x: corner.x, y: corner.y - prongHeightMm / 2 },
              end: { x: corner.x, y: corner.y + prongHeightMm / 2 }
            }
          ],
          wireDiameterMm
        )
      ),
      relations: [],
      groupName: 'prong stone'
    };
  }
};

const wrapStone: Recipe = {
  id: 'rcp_wrap_stone' as ObjectId,
  kind: 'technique',
  name: 'Wrapped stone',
  tags: ['stone', 'wrap', 'wire-wrap'],
  description: 'A stone held by a single wire that is wrapped around it by hand.',
  confidence: 'Heuristic',
  params: [
    { name: 'stoneWidthMm', label: 'Stone width', default: 8, min: 1, max: 60, unit: 'mm' },
    { name: 'stoneHeightMm', label: 'Stone height', default: 6, min: 1, max: 60, unit: 'mm' },
    { name: 'stoneDepthMm', label: 'Stone depth', default: 4, min: 0.5, max: 40, unit: 'mm' },
    { name: 'wireDiameterMm', label: 'Wire diameter', default: 0.8, min: 0.2, max: 3, unit: 'mm' },
    { name: 'turns', label: 'Turns', default: 3, min: 2, max: 6, unit: 'turns' }
  ],
  steps: [
    cutWireStep(0.8, 0),
    {
      id: 'wrap',
      title: 'Wrap the wire around the stone',
      description: 'Hold the stone on the mandrel and wrap the wire around it, keeping the turns tight and even.',
      materials: ['Stone', 'Mandrel'],
      tools: ['Round-nose pliers'],
      timeMin: 20,
      warnings: ['The wire is worked by hand here: the jig only holds the stone.']
    }
  ],
  build: (params) => {
    const wireDiameterMm = params.wireDiameterMm;
    const frame = wrapFrameGeometry(
      wireDiameterMm,
      params.stoneWidthMm,
      params.stoneHeightMm,
      0.1,
      assumedMinBendRadiusMm(wireDiameterMm)
    );
    const frameWidth = params.stoneWidthMm + 2 * frame.offsetMm;
    const frameHeight = params.stoneHeightMm + 2 * frame.offsetMm;
    return {
      components: [
        {
          id: 'stone',
          spec: {
            kind: 'stone',
            name: 'Wrapped stone',
            position: { x: 0, y: 0 },
            widthMm: params.stoneWidthMm,
            heightMm: params.stoneHeightMm,
            depthMm: params.stoneDepthMm,
            settingType: 'wire-wrap'
          }
        }
      ],
      paths: [
        path(
          'wrap',
          roundedRectSegments({ x: 0, y: 0 }, frameWidth, frameHeight, frame.cornerRadiusMm),
          wireDiameterMm,
          { wrapsComponent: 'stone', wrapClearanceMm: frame.clearanceMm }
        )
      ],
      relations: [
        {
          id: 'wrap',
          type: 'wrapAround',
          driver: 'stone',
          target: 'wrap',
          clearanceMm: frame.clearanceMm,
          wireDiameterMm,
          cornerRadiusMm: frame.cornerRadiusMm
        }
      ],
      groupName: 'wrapped stone'
    };
  }
};

const bailForBead: Recipe = {
  id: 'rcp_bail_for_bead' as ObjectId,
  kind: 'technique',
  name: 'Bail for a bead',
  tags: ['bead', 'bail', 'pendant'],
  description: 'A bead with a bail that carries it on a chain.',
  confidence: 'Heuristic',
  params: [
    { name: 'beadDiameterMm', label: 'Bead diameter', default: 6, min: 1, max: 40, unit: 'mm' },
    { name: 'holeDiameterMm', label: 'Bore diameter', default: 1.1, min: 0.3, max: 10, unit: 'mm' },
    { name: 'wireDiameterMm', label: 'Wire diameter', default: 0.8, min: 0.2, max: 3, unit: 'mm' },
    { name: 'bailLengthMm', label: 'Bail length', default: 6, min: 1, max: 30, unit: 'mm' }
  ],
  steps: [
    cutWireStep(0.8, 0),
    {
      id: 'thread',
      title: 'Thread the bead',
      description: 'Thread the wire through the bore of the bead before anything else is formed.',
      materials: ['Bead'],
      tools: ['Wire cutters'],
      timeMin: 5
    },
    {
      id: 'bail',
      title: 'Form the bail',
      description: 'Make a loop above the bead and press it closed with the bail pliers.',
      materials: [],
      tools: ['Bail pliers', 'Round-nose pliers'],
      timeMin: 10
    }
  ],
  build: (params) => {
    const wireDiameterMm = params.wireDiameterMm;
    // The bail is a loop the wire makes: its radius has to hold a bend the
    // wire can take, and the wire has to fit inside its own loop.
    const bailRadius = Math.max(
      assumedMinBendRadiusMm(wireDiameterMm),
      wireDiameterMm * 2,
      params.bailLengthMm / 3
    );
    const bailTop = -params.beadDiameterMm / 2 - params.bailLengthMm;
    return {
      components: [
        {
          id: 'bead',
          spec: {
            kind: 'bead',
            name: 'Bead with bail',
            position: { x: 0, y: 0 },
            outerDiameterMm: params.beadDiameterMm,
            holeDiameterMm: params.holeDiameterMm
          }
        }
      ],
      paths: [
        path(
          'bail',
          [
            // The wire is threaded through the bore of the bead first.
            {
              type: 'line',
              start: { x: 0, y: 0 },
              end: { x: 0, y: bailTop }
            },
            {
              type: 'arc',
              center: { x: 0, y: bailTop },
              radiusMm: bailRadius,
              startAngleRad: 180 * DEG,
              sweepAngleRad: 180 * DEG
            }
          ],
          wireDiameterMm
        )
      ],
      relations: [],
      groupName: 'bail for bead'
    };
  }
};

const headPinBead: Recipe = {
  id: 'rcp_head_pin_bead' as ObjectId,
  kind: 'technique',
  name: 'Bead on a head pin',
  tags: ['bead', 'head-pin', 'drop'],
  description: 'A bead threaded on a purchased head pin — the simplest drop there is.',
  confidence: 'Heuristic',
  params: [
    { name: 'beadDiameterMm', label: 'Bead diameter', default: 6, min: 1, max: 40, unit: 'mm' },
    { name: 'holeDiameterMm', label: 'Bore diameter', default: 1.1, min: 0.3, max: 10, unit: 'mm' },
    { name: 'pinLengthMm', label: 'Pin length', default: 30, min: 5, max: 100, unit: 'mm' },
    { name: 'wireDiameterMm', label: 'Pin wire diameter', default: 0.81, min: 0.2, max: 3, unit: 'mm' }
  ],
  steps: [
    {
      id: 'thread',
      title: 'Thread the bead',
      description: 'Thread the bead onto the head pin and push it down to the flat head.',
      materials: ['Bead', 'Head pin'],
      tools: ['Chain-nose pliers'],
      timeMin: 5
    }
  ],
  build: (params) => {
    const wireDiameterMm = params.wireDiameterMm;
    const beadRadius = params.beadDiameterMm / 2;
    // A head pin is a *purchased* part: the maker buys it, threads the bead on
    // and pushes the bead down to the flat head. The pin is therefore a
    // finding and not a wire path — there is nothing to cut.
    // The bead rests against the flat head of the pin, so the two parts touch
    // but do not overlap: the bore of the bead is the hole of the pin in the
    // model, and the head of the pin stops the bead from sliding off.
    const pinCentreX = params.pinLengthMm / 2 + beadRadius;
    return {
      components: [
        {
          id: 'bead',
          spec: {
            kind: 'bead',
            name: 'Bead on head pin',
            position: { x: 0, y: 0 },
            outerDiameterMm: params.beadDiameterMm,
            holeDiameterMm: params.holeDiameterMm
          }
        },
        {
          id: 'head-pin',
          spec: {
            kind: 'finding',
            name: 'Head pin',
            position: { x: pinCentreX, y: 0 },
            findingType: 'head-pin',
            wireDiameterMm,
            lengthMm: params.pinLengthMm
          }
        }
      ],
      paths: [],
      relations: [],
      groupName: 'bead on head pin'
    };
  }
};

const eyePinLoop: Recipe = {
  id: 'rcp_eye_pin_loop' as ObjectId,
  kind: 'technique',
  name: 'Eye pin loop',
  tags: ['loop', 'eye-pin', 'eye'],
  description: 'A wire loop that closes an eye pin — the little ring of a wrapped loop.',
  confidence: 'Heuristic',
  params: [
    { name: 'loopDiameterMm', label: 'Loop diameter', default: 2, min: 0.5, max: 20, unit: 'mm' },
    { name: 'wireDiameterMm', label: 'Wire diameter', default: 0.81, min: 0.2, max: 3, unit: 'mm' },
    { name: 'pinLengthMm', label: 'Pin length', default: 30, min: 5, max: 100, unit: 'mm' }
  ],
  steps: [
    {
      id: 'loop',
      title: 'Form the loop',
      description: 'Wrap the wire around the eye pin three times and trim the tail.',
      materials: ['Eye pin'],
      tools: ['Round-nose pliers', 'Flush cutters'],
      timeMin: 15,
      warnings: ['Three to four turns is the workshop rule.']
    }
  ],
  build: (params) => {
    const wireDiameterMm = params.wireDiameterMm;
    const loopRadius = params.loopDiameterMm / 2;
    // The wire loop closes *around* the eye of the pin: the bore of the pin
    // is the inside of the loop, so the eye is the loop minus the wire.
    const eyeDiameterMm = Math.max(0.8, params.loopDiameterMm - wireDiameterMm);
    return {
      components: [
        {
          id: 'eye-pin',
          spec: {
            kind: 'finding',
            name: 'Eye pin',
            // The eye sits in the loop, at the end of the pin.
            position: { x: params.pinLengthMm / 2, y: 0 },
            findingType: 'eye-pin',
            wireDiameterMm,
            lengthMm: params.pinLengthMm,
            holeDiameterMm: eyeDiameterMm
          }
        }
      ],
      paths: [
        path(
          'loop',
          circleArcs({ x: 0, y: 0 }, loopRadius),
          wireDiameterMm,
          { closed: true }
        )
      ],
      relations: [],
      groupName: 'eye pin loop'
    };
  }
};

const jumpRing: Recipe = {
  id: 'rcp_jump_ring' as ObjectId,
  kind: 'technique',
  name: 'Jump ring',
  tags: ['jump-ring', 'closure', 'finding'],
  description: 'A closed ring of wire that joins two things — opened and closed, never soldered.',
  confidence: 'Heuristic',
  params: [
    { name: 'outerDiameterMm', label: 'Outer diameter', default: 5, min: 1, max: 40, unit: 'mm' },
    { name: 'wireDiameterMm', label: 'Wire diameter', default: 1.29, min: 0.2, max: 4, unit: 'mm' }
  ],
  steps: [
    {
      id: 'coil',
      title: 'Coil the wire',
      description: 'Coil the wire around a mandrel of the inner diameter and saw it off.',
      materials: ['Wire'],
      tools: ['Mandrel', 'Saw', 'Flush cutters'],
      timeMin: 20
    },
    {
      id: 'close',
      title: 'Close the ring',
      description: 'Open the ring sideways with two pliers, slip it through the eye and close it — never twist the ends apart.',
      materials: [],
      tools: ['Two pliers', 'Mandrel'],
      timeMin: 10
    }
  ],
  build: (params) => {
    const wireDiameterMm = params.wireDiameterMm;
    const innerRadius = Math.max(0.5, params.outerDiameterMm / 2 - wireDiameterMm);
    return {
      components: [],
      paths: [
        path(
          'ring',
          circleArcs({ x: 0, y: 0 }, innerRadius + wireDiameterMm / 2),
          wireDiameterMm,
          { closed: true }
        )
      ],
      relations: [],
      groupName: 'jump ring'
    };
  }
};

const coil: Recipe = {
  id: 'rcp_coil' as ObjectId,
  kind: 'technique',
  name: 'Coil',
  tags: ['coil', 'wire', 'detail'],
  description: 'A coil of wire around a mandrel — the detail that finishes a piece.',
  confidence: 'Heuristic',
  params: [
    { name: 'coilDiameterMm', label: 'Coil diameter', default: 4, min: 0.5, max: 40, unit: 'mm' },
    { name: 'turns', label: 'Turns', default: 3, min: 1, max: 30, unit: 'turns' },
    { name: 'wireDiameterMm', label: 'Wire diameter', default: 0.51, min: 0.2, max: 3, unit: 'mm' }
  ],
  steps: [
    {
      id: 'wind',
      title: 'Wind the coil',
      description: 'Wind the wire around the mandrel, keeping the turns even and side by side.',
      materials: ['Wire', 'Mandrel'],
      tools: ['Round-nose pliers'],
      timeMin: 15
    },
    {
      id: 'finish',
      title: 'Finish the coil',
      description: 'Slide the coil off the mandrel and press it into a tight spiral.',
      materials: [],
      tools: ['Flush cutters'],
      timeMin: 5
    }
  ],
  build: (params) => {
    const wireDiameterMm = params.wireDiameterMm;
    const radius = Math.max(wireDiameterMm, params.coilDiameterMm / 2);
    const turns = Math.max(1, Math.round(params.turns));
    return {
      components: [],
      paths: [
        path(
          'coil',
          helixSegments({ x: 0, y: radius }, radius, wireDiameterMm, turns),
          wireDiameterMm
        )
      ],
      relations: [],
      groupName: 'coil'
    };
  }
};

const spiral: Recipe = {
  id: 'rcp_spiral' as ObjectId,
  kind: 'technique',
  name: 'Spiral',
  tags: ['spiral', 'wire', 'detail'],
  description: 'A flat spiral of wire that winds inwards.',
  confidence: 'Heuristic',
  params: [
    { name: 'outerDiameterMm', label: 'Outer diameter', default: 10, min: 1, max: 60, unit: 'mm' },
    { name: 'innerDiameterMm', label: 'Inner diameter', default: 3, min: 0.5, max: 50, unit: 'mm' },
    { name: 'turns', label: 'Turns', default: 3, min: 1, max: 20, unit: 'turns' },
    { name: 'wireDiameterMm', label: 'Wire diameter', default: 0.51, min: 0.2, max: 3, unit: 'mm' }
  ],
  steps: [
    {
      id: 'wind',
      title: 'Wind the spiral',
      description: 'Wind the wire inwards on the flat of the bench, keeping the turns even.',
      materials: ['Wire'],
      tools: ['Round-nose pliers', 'Mandrel'],
      timeMin: 20
    }
  ],
  build: (params) => {
    const wireDiameterMm = params.wireDiameterMm;
    // The tightest turn of the spiral is the tightest bend of the wire: the
    // inner diameter is widened to the bend the wire can hold.
    const bendableRadiusMm = assumedMinBendRadiusMm(wireDiameterMm) * 1.1;
    const outer = Math.max(
      params.outerDiameterMm / 2,
      Math.max(params.innerDiameterMm / 2, bendableRadiusMm) + wireDiameterMm
    );
    const inner = Math.max(wireDiameterMm, params.innerDiameterMm / 2, bendableRadiusMm);
    return {
      components: [],
      paths: [
        path(
          'spiral',
          spiralSegments({ x: 0, y: 0 }, outer, inner, Math.max(1, Math.round(params.turns))),
          wireDiameterMm
        )
      ],
      relations: [],
      groupName: 'spiral'
    };
  }
};

const earWireAttach: Recipe = {
  id: 'rcp_ear_wire_attach' as ObjectId,
  kind: 'technique',
  name: 'Ear wire and jump ring',
  tags: ['earring', 'ear-wire', 'jump-ring'],
  description: 'An ear wire and the jump ring that carries the piece.',
  confidence: 'Heuristic',
  params: [
    { name: 'earWireLengthMm', label: 'Ear wire length', default: 20, min: 5, max: 80, unit: 'mm' },
    { name: 'jumpRingDiameterMm', label: 'Jump ring diameter', default: 4, min: 1, max: 30, unit: 'mm' },
    { name: 'wireDiameterMm', label: 'Wire diameter', default: 0.81, min: 0.2, max: 3, unit: 'mm' }
  ],
  steps: [
    {
      id: 'ring',
      title: 'Open the jump ring',
      description: 'Open the jump ring sideways with two pliers — never twist the ends apart.',
      materials: ['Jump ring'],
      tools: ['Two pliers'],
      timeMin: 5
    },
    {
      id: 'hook',
      title: 'Hang the ear wire',
      description: 'Slip the jump ring through the eye of the ear wire and through the loop of the section, then close it.',
      materials: ['Ear wire'],
      tools: ['Two pliers'],
      timeMin: 10
    }
  ],
  build: (params) => {
    const wireDiameterMm = params.wireDiameterMm;
    const ringRadius = Math.max(wireDiameterMm, params.jumpRingDiameterMm / 2 - wireDiameterMm);
    return {
      components: [
        {
          id: 'ear-wire',
          spec: {
            kind: 'finding',
            name: 'Ear wire',
            // The eye of the ear wire is at its end, in the jump ring.
            position: { x: params.earWireLengthMm / 2, y: 0 },
            findingType: 'earring-hook',
            wireDiameterMm,
            lengthMm: params.earWireLengthMm,
            holeDiameterMm: 1.2
          }
        }
      ],
      paths: [
        path(
          'jump-ring',
          circleArcs({ x: 0, y: 0 }, ringRadius),
          wireDiameterMm,
          { closed: true }
        )
      ],
      relations: [],
      groupName: 'ear wire'
    };
  }
};

const cuff: Recipe = {
  id: 'rcp_cuff' as ObjectId,
  kind: 'technique',
  name: 'Cuff',
  tags: ['cuff', 'bracelet', 'wire'],
  description: 'An open cuff of heavy wire with a gap for the wrist.',
  confidence: 'Heuristic',
  params: [
    { name: 'wristMm', label: 'Wrist', default: 60, min: 30, max: 250, unit: 'mm' },
    { name: 'gapDeg', label: 'Gap', default: 45, min: 5, max: 180, unit: 'degrees' },
    { name: 'wireDiameterMm', label: 'Wire diameter', default: 2.05, min: 0.5, max: 6, unit: 'mm' }
  ],
  steps: [
    {
      id: 'bend',
      title: 'Bend the cuff',
      description: 'Bend the wire around the wrist mandrel and leave the gap open.',
      materials: ['Wire'],
      tools: ['Cuff mandrel', 'Round-nose pliers'],
      timeMin: 25
    },
    {
      id: 'ends',
      title: 'Finish the ends',
      description: 'Round the ends of the wire with the file so they do not cut the skin.',
      materials: [],
      tools: ['File'],
      timeMin: 10
    }
  ],
  build: (params) => {
    const wireDiameterMm = params.wireDiameterMm;
    const radius = params.wristMm / 2;
    return {
      components: [],
      paths: [
        path('cuff', openCircleArcs({ x: 0, y: 0 }, radius, params.gapDeg), wireDiameterMm)
      ],
      relations: [],
      groupName: 'cuff'
    };
  }
};

const ring: Recipe = {
  id: 'rcp_ring' as ObjectId,
  kind: 'technique',
  name: 'Finger ring',
  tags: ['ring', 'finger', 'wire'],
  description: 'A closed ring of wire, sized to a finger.',
  confidence: 'Heuristic',
  params: [
    { name: 'fingerMm', label: 'Finger', default: 17, min: 8, max: 40, unit: 'mm' },
    { name: 'wireDiameterMm', label: 'Wire diameter', default: 0.81, min: 0.2, max: 3, unit: 'mm' }
  ],
  steps: [
    {
      id: 'form',
      title: 'Form the ring',
      description: 'Form the wire around the ring mandrel and solder or weld the joint.',
      materials: ['Wire'],
      tools: ['Ring mandrel', 'Soldering iron'],
      timeMin: 20,
      warnings: ['Check the spring of the wire before you set the size.']
    }
  ],
  build: (params) => {
    const wireDiameterMm = params.wireDiameterMm;
    const radius = Math.max(wireDiameterMm, params.fingerMm / 2);
    return {
      components: [],
      paths: [path('ring', circleArcs({ x: 0, y: 0 }, radius), wireDiameterMm, { closed: true })],
      relations: [],
      groupName: 'finger ring'
    };
  }
};

/** Every technique of the toolbox. */
export const RECIPES: readonly Recipe[] = [
  bezelStone,
  prongStone,
  wrapStone,
  bailForBead,
  headPinBead,
  eyePinLoop,
  jumpRing,
  coil,
  spiral,
  earWireAttach,
  cuff,
  ring
];

/** The recipe with this id. */
export function recipeById(id: string): Recipe | undefined {
  return RECIPES.find((recipe) => recipe.id === id);
}

/** The recipes that carry this tag. */
export function recipesByTag(tag: string): Recipe[] {
  const needle = tag.toLowerCase();
  return RECIPES.filter((recipe) => recipe.tags.some((entry) => entry.toLowerCase() === needle));
}

/** Build the instance of a recipe: the components, the paths and the relations. */
export function buildRecipe(recipe: Recipe, params: Record<string, number>): RecipeInstance {
  return recipe.build(params);
}

/**
 * The wire gauge a recipe works with, as a label.
 *
 * The recipes carry the wire diameter in millimetres; the catalogue speaks in
 * gauges, so the maker sees both.
 */
export function gaugeForDiameterMm(diameterMm: number): string | undefined {
  let best: { gauge: string; diameter: number } | undefined;
  for (const [gauge, diameter] of Object.entries(WIRE_GAUGE_DIAMETER_MM)) {
    const difference = Math.abs(diameter - diameterMm);
    if (!best || difference < Math.abs(best.diameter - diameterMm)) best = { gauge, diameter };
  }
  return best?.gauge;
}
