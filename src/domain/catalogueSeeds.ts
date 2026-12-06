import type { WireTemper } from './material';
import { BEND_RADIUS_FACTOR } from './wireMechanics';

/**
 * E21 catalogue seeds.
 *
 * Pure seed data harvested from `reference/prototype/src/models.ts` (the prototype
 * is reference-only and is never built). Where the prototype table was wrong it
 * was corrected against the standard AWG diameter table — the prototype rows for
 * gauges 5–9 were non-monotonic and are fixed here, not in the prototype.
 *
 * These seeds feed the built-in catalogue first; a supplier CSV import arrives later.
 */

export interface WireGaugeSpec {
  /** Gauge label, e.g. "20" (AWG / jewellery wire gauge). */
  gauge: string;
  /** Nominal wire diameter in mm. */
  diameterMm: number;
  /** Minimum bend radius in mm per temper (temper factor x diameter). */
  minBendRadiusMm: Record<WireTemper, number>;
}

function bendRadiusByTemper(diameterMm: number): Record<WireTemper, number> {
  return {
    'dead-soft': diameterMm * BEND_RADIUS_FACTOR['dead-soft'],
    'half-hard': diameterMm * BEND_RADIUS_FACTOR['half-hard'],
    'full-hard': diameterMm * BEND_RADIUS_FACTOR['full-hard'],
    unknown: diameterMm * BEND_RADIUS_FACTOR.unknown
  };
}

/**
 * Gauge diameters in millimetres.
 *
 * Jewellery gauges 10–28 are the standard AWG values the prototype already used
 * and are kept verbatim. The prototype rows 0–9 were corrupt (gauge 5 was larger
 * than gauge 6, so the table was not monotonic) and are corrected here to the
 * AWG geometric series; the prototype files themselves are left untouched.
 */
const GAUGE_DIAMETERS_MM: ReadonlyArray<readonly [string, number]> = [
  ['0000', 11.684],
  ['000', 10.407],
  ['00', 9.265],
  ['0', 8.255],
  ['1', 7.348],
  ['2', 6.544],
  ['3', 5.828],
  ['4', 5.189],
  ['5', 4.62],
  ['6', 4.115],
  ['7', 3.664],
  ['8', 3.264],
  ['9', 2.905],
  ['10', 2.588],
  ['11', 2.31],
  ['12', 2.05],
  ['13', 1.83],
  ['14', 1.63],
  ['15', 1.45],
  ['16', 1.29],
  ['17', 1.14],
  ['18', 1.02],
  ['19', 0.91],
  ['20', 0.81],
  ['21', 0.72],
  ['22', 0.64],
  ['23', 0.57],
  ['24', 0.51],
  ['25', 0.46],
  ['26', 0.41],
  ['27', 0.36],
  ['28', 0.32],
  ['29', 0.286],
  ['30', 0.255],
  ['31', 0.227],
  ['32', 0.202],
  ['33', 0.18],
  ['34', 0.16],
  ['35', 0.143],
  ['36', 0.127],
  ['37', 0.114],
  ['38', 0.102],
  ['39', 0.091],
  ['40', 0.081]
];
export const WIRE_GAUGE_SPECS: readonly WireGaugeSpec[] = GAUGE_DIAMETERS_MM.map(([gauge, diameterMm]) => ({
  gauge,
  diameterMm,
  minBendRadiusMm: bendRadiusByTemper(diameterMm)
}));

/** Fast lookup by gauge label. */
export const WIRE_GAUGE_DIAMETER_MM: Readonly<Record<string, number>> = Object.fromEntries(
  WIRE_GAUGE_SPECS.map((spec) => [spec.gauge, spec.diameterMm])
);

/** The gauges koko wire works offers in the built-in catalogue (the jewellery working range). */
export const JEWELLERY_GAUGE_LABELS: readonly string[] = [
  '28',
  '26',
  '24',
  '22',
  '20',
  '18',
  '16',
  '14',
  '12',
  '10'
];

export interface BeadSeed {
  id: string;
  name: string;
  /** Outer diameter in mm. */
  outerDiameterMm: number;
  /** Bore diameter in mm. */
  holeDiameterMm: number;
  material: string;
  /** 0 = transparent, 1 = opaque. */
  opacity: number;
  shape: 'round' | 'faceted' | 'cube' | 'pearl';
}

/** Built-in bead catalogue (mm). Hole is always smaller than the outer diameter. */
export const BEAD_SEEDS: readonly BeadSeed[] = [
  { id: 'bead-2mm-spacer', name: '2 mm spacer', outerDiameterMm: 2, holeDiameterMm: 0.6, material: 'silver', opacity: 1, shape: 'round' },
  { id: 'bead-3mm-round', name: '3 mm round', outerDiameterMm: 3, holeDiameterMm: 0.9, material: 'glass', opacity: 0.6, shape: 'round' },
  { id: 'bead-3mm-faceted', name: '3 mm faceted', outerDiameterMm: 3, holeDiameterMm: 0.8, material: 'crystal', opacity: 0.35, shape: 'faceted' },
  { id: 'bead-4mm-round', name: '4 mm round', outerDiameterMm: 4, holeDiameterMm: 1, material: 'glass', opacity: 0.6, shape: 'round' },
  { id: 'bead-4mm-faceted', name: '4 mm faceted', outerDiameterMm: 4, holeDiameterMm: 0.9, material: 'crystal', opacity: 0.35, shape: 'faceted' },
  { id: 'bead-4mm-cube', name: '4 mm cube', outerDiameterMm: 4, holeDiameterMm: 0.9, material: 'glass', opacity: 0.7, shape: 'cube' },
  { id: 'bead-5mm-pearl', name: '5 mm pearl', outerDiameterMm: 5, holeDiameterMm: 1, material: 'pearl', opacity: 0.9, shape: 'pearl' },
  { id: 'bead-6mm-round', name: '6 mm round', outerDiameterMm: 6, holeDiameterMm: 1, material: 'glass', opacity: 0.6, shape: 'round' },
  { id: 'bead-6mm-faceted', name: '6 mm faceted', outerDiameterMm: 6, holeDiameterMm: 1, material: 'crystal', opacity: 0.35, shape: 'faceted' },
  { id: 'bead-6mm-pearl', name: '6 mm pearl', outerDiameterMm: 6, holeDiameterMm: 1.1, material: 'pearl', opacity: 0.9, shape: 'pearl' },
  { id: 'bead-8mm-round', name: '8 mm round', outerDiameterMm: 8, holeDiameterMm: 1.2, material: 'glass', opacity: 0.6, shape: 'round' },
  { id: 'bead-10mm-round', name: '10 mm round', outerDiameterMm: 10, holeDiameterMm: 1.4, material: 'glass', opacity: 0.6, shape: 'round' }
];

export interface ResinPourDefaults {
  /** Pour depth used when a resin region is created (mm). */
  defaultDepthMm: number;
  /** Number of cure layers used when a resin region is created. */
  defaultLayerCount: number;
  /** UV exposure per layer (seconds). */
  defaultUvTimeSec: number;
  /** UV lamp power per layer (watts). */
  defaultLampWatts: number;
  /** Deepest single pour accepted before the cavity needs to be split (mm). */
  maxDepthMm: number;
  /** Thinnest layer that cures reliably (mm). */
  minLayerThicknessMm: number;
  /** Volumetric shrinkage used for volume estimates (ratio). */
  shrinkageFactor: number;
}

/** Resin pour defaults harvested from the prototype `ResinPour` model. */
export const RESIN_POUR_DEFAULTS: ResinPourDefaults = {
  defaultDepthMm: 3,
  defaultLayerCount: 2,
  defaultUvTimeSec: 120,
  defaultLampWatts: 40,
  maxDepthMm: 6,
  minLayerThicknessMm: 1.5,
  shrinkageFactor: 0.02
};
