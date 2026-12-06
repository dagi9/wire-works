import { sampleCurve, type CurveSegment } from '../geometry/curves';
import { segmentEndpoints } from '../geometry/curveEdit';
import { ellipsePolygon, rectanglePolygon } from '../geometry/polygon';
import type { FeatureReleaseLabel } from './confidence';
import type { ObjectId } from './ids';
import type { Vec2 } from '../math/vector';

/**
 * E21 component objects.
 *
 * A component is a *physical thing* the wire has to work around: a stone, a bead,
 * a resin cavity or a purchased finding. Components live in the document next to
 * sketches and strands so the maker can design *with* them instead of guessing.
 *
 * Naming converges with `docs/spec/object-taxonomy.md`:
 *   stone  -> `Setting`   (a stone held by a setting)
 *   bead   -> `Bead`
 *   resin  -> `ResinRegion`
 *   finding-> `Closure` / purchased component
 *
 * All dimensions are millimetres, all angles degrees (project invariant).
 */

export type ComponentKind = 'stone' | 'bead' | 'resin' | 'finding';

export const COMPONENT_KINDS: readonly ComponentKind[] = ['stone', 'bead', 'resin', 'finding'];

export type StoneSettingType = 'bezel' | 'prong' | 'wire-wrap' | 'channel';

export const STONE_SETTING_TYPES: readonly StoneSettingType[] = ['bezel', 'prong', 'wire-wrap', 'channel'];

export type FindingType =
  | 'earring-hook'
  | 'jump-ring'
  | 'head-pin'
  | 'eye-pin'
  | 'clasp'
  | 'bail'
  | 'connector';

export const FINDING_TYPES: readonly FindingType[] = [
  'earring-hook',
  'jump-ring',
  'head-pin',
  'eye-pin',
  'clasp',
  'bail',
  'connector'
];

/** One segment of a component outline (the traced silhouette of a stone, bead, cavity or finding). */
export interface ComponentOutlineCurve {
  id: ObjectId;
  segment: CurveSegment;
}

/** A closed loop of outline curves; together they describe the component silhouette. */
export interface ComponentOutline {
  id: ObjectId;
  curves: ComponentOutlineCurve[];
}

export interface ComponentBase {
  id: ObjectId;
  name: string;
  /** Centre of the component in document space (mm). */
  position: Vec2;
  /** Optional traced silhouette; when present it is the authoritative shape. */
  outline?: ComponentOutline;
  /** Hidden components stay in the document but are not rendered or picked. */
  visible?: boolean;
  /** E23: field bindings — component field -> project parameter name. */
  parameterRefs?: Record<string, string>;
  confidence: FeatureReleaseLabel;
}

export interface StoneObject extends ComponentBase {
  type: 'stone';
  /** Girdle width of the stone (mm). */
  widthMm: number;
  /** Girdle height of the stone (mm). */
  heightMm: number;
  /** Stone depth, pavilion to table (mm). */
  depthMm: number;
  facetCount: number;
  settingType: StoneSettingType;
}

export interface BeadObject extends ComponentBase {
  type: 'bead';
  outerDiameterMm: number;
  /** Bore diameter the wire passes through (mm). */
  holeDiameterMm: number;
  material?: string;
  /** 0 = fully transparent, 1 = fully opaque. */
  opacity: number;
}

export interface CureStep {
  layerIndex: number;
  thicknessMm: number;
  uvTimeSec: number;
  lampWatts: number;
}

export interface ResinObject extends ComponentBase {
  type: 'resin';
  /** Cavity footprint width (mm). */
  widthMm: number;
  /** Cavity footprint height (mm). */
  heightMm: number;
  /** Pour depth (mm). */
  depthMm: number;
  layerCount: number;
  cureSchedule?: CureStep[];
}

export interface FindingObject extends ComponentBase {
  type: 'finding';
  findingType: FindingType;
  /** Wire gauge of the finding (mm). */
  wireDiameterMm: number;
  /** Overall length of the finding (mm). */
  lengthMm: number;
  /** Hole or loop diameter, when the finding has one (mm). */
  holeDiameterMm?: number;
}

export type ComponentObject = StoneObject | BeadObject | ResinObject | FindingObject;

/** Payload used to create a component. */
export type ComponentSpec =
  | {
      kind: 'stone';
      name: string;
      position?: Vec2;
      widthMm: number;
      heightMm: number;
      depthMm: number;
      facetCount?: number;
      settingType?: StoneSettingType;
    }
  | {
      kind: 'bead';
      name: string;
      position?: Vec2;
      outerDiameterMm: number;
      holeDiameterMm: number;
      material?: string;
      opacity?: number;
    }
  | {
      kind: 'resin';
      name: string;
      position?: Vec2;
      widthMm: number;
      heightMm: number;
      depthMm: number;
      layerCount?: number;
      cureSchedule?: CureStep[];
    }
  | {
      kind: 'finding';
      name: string;
      position?: Vec2;
      findingType: FindingType;
      wireDiameterMm: number;
      lengthMm: number;
      holeDiameterMm?: number;
    };

/** Partial change applied to an existing component; `kind` must match the object. */
export type ComponentUpdate =
  | {
      kind: 'stone';
      name?: string;
      position?: Vec2;
      widthMm?: number;
      heightMm?: number;
      depthMm?: number;
      facetCount?: number;
      settingType?: StoneSettingType;
      visible?: boolean;
      /** E23: field bindings — component field -> project parameter name. */
      parameterRefs?: Record<string, string>;
    }
  | {
      kind: 'bead';
      name?: string;
      position?: Vec2;
      outerDiameterMm?: number;
      holeDiameterMm?: number;
      material?: string;
      opacity?: number;
      visible?: boolean;
      /** E23: field bindings — component field -> project parameter name. */
      parameterRefs?: Record<string, string>;
    }
  | {
      kind: 'resin';
      name?: string;
      position?: Vec2;
      widthMm?: number;
      heightMm?: number;
      depthMm?: number;
      layerCount?: number;
      cureSchedule?: CureStep[];
      visible?: boolean;
      /** E23: field bindings — component field -> project parameter name. */
      parameterRefs?: Record<string, string>;
    }
  | {
      kind: 'finding';
      name?: string;
      position?: Vec2;
      findingType?: FindingType;
      wireDiameterMm?: number;
      lengthMm?: number;
      holeDiameterMm?: number;
      visible?: boolean;
      /** E23: field bindings — component field -> project parameter name. */
      parameterRefs?: Record<string, string>;
    };

export interface ComponentBoundsMm {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Default working gap kept between a stone and the seat that holds it (mm). */
export const DEFAULT_STONE_SEAT_WORKING_GAP_MM = 0.2;

/** Default total clearance left between a wire and the wall of a bead bore (mm). */
export const DEFAULT_BEAD_HOLE_CLEARANCE_MM = 0.1;

/** Maximum gap tolerated between two connected outline curves (mm). */
export const OUTLINE_JOIN_TOLERANCE_MM = 0.05;

export function isComponentObject(value: unknown): value is ComponentObject {
  if (typeof value !== 'object' || value === null) return false;
  const type = (value as { type?: unknown }).type;
  return type === 'stone' || type === 'bead' || type === 'resin' || type === 'finding';
}

export function componentKind(component: ComponentObject): ComponentKind {
  return component.type;
}

/**
 * E24: the spec that recreates a component.
 *
 * A copied group has to carry its parts with it, so the clipboard needs the
 * inverse of `component.add`: a spec that describes the same part.
 */
export function componentSpecFrom(component: ComponentObject): ComponentSpec {
  switch (component.type) {
    case 'stone':
      return {
        kind: 'stone',
        name: component.name,
        position: { ...component.position },
        widthMm: component.widthMm,
        heightMm: component.heightMm,
        depthMm: component.depthMm,
        facetCount: component.facetCount,
        settingType: component.settingType
      };
    case 'bead':
      return {
        kind: 'bead',
        name: component.name,
        position: { ...component.position },
        outerDiameterMm: component.outerDiameterMm,
        holeDiameterMm: component.holeDiameterMm,
        material: component.material,
        opacity: component.opacity
      };
    case 'resin':
      return {
        kind: 'resin',
        name: component.name,
        position: { ...component.position },
        widthMm: component.widthMm,
        heightMm: component.heightMm,
        depthMm: component.depthMm,
        layerCount: component.layerCount,
        cureSchedule: component.cureSchedule?.map((step) => ({ ...step }))
      };
    case 'finding':
      return {
        kind: 'finding',
        name: component.name,
        position: { ...component.position },
        findingType: component.findingType,
        wireDiameterMm: component.wireDiameterMm,
        lengthMm: component.lengthMm,
        holeDiameterMm: component.holeDiameterMm
      };
  }
}

function requirePositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a positive finite number`);
  }
}

function segmentPoints(segment: CurveSegment, count = 24): Vec2[] {
  const kind = segment.type === 'line' ? 'line' : segment.type === 'arc' ? 'arc' : 'cubic';
  return sampleCurve({ id: 'outline', kind, closed: false, segment }, count);
}

/** Sample points of a whole outline, used for rendering, bounds and hit testing. */
export function outlinePoints(outline: ComponentOutline): Vec2[] {
  return outline.curves.flatMap((curve) => segmentPoints(curve.segment));
}

/** Axis-aligned footprint of the primitive shape of a component (mm). */
export function componentFootprintMm(component: ComponentObject): { widthMm: number; heightMm: number } {
  switch (component.type) {
    case 'stone':
      return { widthMm: component.widthMm, heightMm: component.heightMm };
    case 'bead':
      return { widthMm: component.outerDiameterMm, heightMm: component.outerDiameterMm };
    case 'resin':
      return { widthMm: component.widthMm, heightMm: component.heightMm };
    case 'finding':
      return { widthMm: component.lengthMm, heightMm: component.wireDiameterMm };
  }
}

/**
 * Bounding box of a component in document millimetres.
 * The traced outline wins over the primitive footprint when both exist.
 */
export function componentBoundsMm(component: ComponentObject): ComponentBoundsMm {
  if (component.outline && component.outline.curves.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of outlinePoints(component.outline)) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    if (Number.isFinite(minX)) return { minX, minY, maxX, maxY };
  }
  const { widthMm, heightMm } = componentFootprintMm(component);
  const { x, y } = component.position;
  return {
    minX: x - widthMm / 2,
    minY: y - heightMm / 2,
    maxX: x + widthMm / 2,
    maxY: y + heightMm / 2
  };
}

/** Centre of a component in document millimetres. */
export function componentCentreMm(component: ComponentObject): Vec2 {
  const bounds = componentBoundsMm(component);
  return { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
}

/**
 * Clearance that must stay between a stone and the wire that seats it.
 * The seat wire needs its own diameter plus a working gap so the seat can be
 * formed and removed without loading the stone.
 */
export function stoneSeatClearanceMm(
  stone: StoneObject,
  wireDiameterMm: number,
  workingGapMm: number = DEFAULT_STONE_SEAT_WORKING_GAP_MM
): number {
  if (!stone || stone.type !== 'stone') throw new Error('stoneSeatClearanceMm requires a stone');
  requirePositive(wireDiameterMm, 'Seat wire diameter');
  if (!Number.isFinite(workingGapMm) || workingGapMm < 0) {
    throw new Error('Seat working gap must be a finite non-negative number');
  }
  return wireDiameterMm + workingGapMm;
}

/** Overall width a stone seat needs, including clearance on both sides (mm). */
export function stoneSeatRequiredWidthMm(
  stone: StoneObject,
  wireDiameterMm: number,
  workingGapMm: number = DEFAULT_STONE_SEAT_WORKING_GAP_MM
): number {
  return stone.widthMm + 2 * stoneSeatClearanceMm(stone, wireDiameterMm, workingGapMm);
}

/**
 * Largest wire diameter that still passes through a bead bore of `holeMm`.
 * The result is the bore minus a total clearance; it never goes below zero.
 */
export function beadPassableWireMaxMm(
  holeMm: number,
  totalClearanceMm: number = DEFAULT_BEAD_HOLE_CLEARANCE_MM
): number {
  requirePositive(holeMm, 'Bead hole diameter');
  if (!Number.isFinite(totalClearanceMm) || totalClearanceMm < 0) {
    throw new Error('Bead hole clearance must be a finite non-negative number');
  }
  return Math.max(0, holeMm - totalClearanceMm);
}

export interface FindingDefaultSize {
  lengthMm: number;
  wireDiameterMm: number;
  holeDiameterMm?: number;
}

/** Catalogue defaults for the purchased findings koko wire works ships with (mm). */
export function findingDefaultSizeMm(findingType: FindingType): FindingDefaultSize {
  switch (findingType) {
    case 'earring-hook':
      return { lengthMm: 20, wireDiameterMm: 0.8, holeDiameterMm: 1.2 };
    case 'jump-ring':
      return { lengthMm: 5, wireDiameterMm: 0.8, holeDiameterMm: 5 - 2 * 0.8 };
    case 'head-pin':
      return { lengthMm: 30, wireDiameterMm: 0.6 };
    case 'eye-pin':
      return { lengthMm: 30, wireDiameterMm: 0.6, holeDiameterMm: 1.5 };
    case 'clasp':
      return { lengthMm: 12, wireDiameterMm: 0.8, holeDiameterMm: 1.6 };
    case 'bail':
      return { lengthMm: 6, wireDiameterMm: 0.6, holeDiameterMm: 1.2 };
    case 'connector':
      return { lengthMm: 8, wireDiameterMm: 0.8, holeDiameterMm: 1.2 };
  }
}

/** Shape of a component without a traced outline, derived from its primitive dimensions. */
export function componentShapePoints(component: ComponentObject): { points: Vec2[]; closed: boolean } {
  if (component.outline && component.outline.curves.length > 0) {
    return { points: outlinePoints(component.outline), closed: true };
  }
  const { x, y } = component.position;
  switch (component.type) {
    case 'stone':
      return { points: rectanglePolygon({ x, y }, component.widthMm, component.heightMm), closed: true };
    case 'bead':
      return { points: ellipsePolygon({ x, y }, component.outerDiameterMm / 2, component.outerDiameterMm / 2), closed: true };
    case 'resin':
      return { points: rectanglePolygon({ x, y }, component.widthMm, component.heightMm), closed: true };
    case 'finding':
      return { points: rectanglePolygon({ x, y }, component.lengthMm, component.wireDiameterMm), closed: true };
  }
}

/** Validate that a set of outline curves forms one closed loop. */
export function validateOutline(curves: ComponentOutlineCurve[]): void {
  if (!Array.isArray(curves) || curves.length < 3) {
    throw new Error('Component outline requires at least 3 curves');
  }
  const ids = new Set<string>();
  for (const curve of curves) {
    if (!curve || typeof curve.id !== 'string' || !curve.id) {
      throw new Error('Component outline curves require an id');
    }
    if (ids.has(curve.id)) throw new Error(`Duplicate component outline curve id: ${curve.id}`);
    ids.add(curve.id);
    if (!curve.segment || typeof curve.segment.type !== 'string') {
      throw new Error(`Component outline curve ${curve.id} requires a segment`);
    }
  }
  for (let i = 0; i < curves.length; i++) {
    const current = curves[i];
    const next = curves[(i + 1) % curves.length];
    const [, end] = segmentEndpoints(current.segment);
    const [start] = segmentEndpoints(next.segment);
    const gap = Math.hypot(end.x - start.x, end.y - start.y);
    if (gap > OUTLINE_JOIN_TOLERANCE_MM) {
      throw new Error(
        `Component outline must be a closed loop: curve ${current.id} ends ${gap.toFixed(3)} mm away from curve ${next.id}`
      );
    }
  }
}

/** Validate a component object; throws with an explicit message on the first problem. */
export function validateComponent(component: ComponentObject): void {
  if (!component || !isComponentObject(component)) {
    throw new Error('Component must be a stone, bead, resin or finding object');
  }
  if (!component.name || !component.name.trim()) {
    throw new Error('Component name is required');
  }
  if (!Number.isFinite(component.position?.x) || !Number.isFinite(component.position?.y)) {
    throw new Error('Component position must have finite x/y coordinates');
  }
  switch (component.type) {
    case 'stone': {
      requirePositive(component.widthMm, 'Stone width');
      requirePositive(component.heightMm, 'Stone height');
      requirePositive(component.depthMm, 'Stone depth');
      if (!Number.isInteger(component.facetCount) || component.facetCount < 1) {
        throw new Error('Stone facet count must be a positive integer');
      }
      if (!STONE_SETTING_TYPES.includes(component.settingType)) {
        throw new Error(`Unsupported stone setting type: ${String(component.settingType)}`);
      }
      break;
    }
    case 'bead': {
      requirePositive(component.outerDiameterMm, 'Bead outer diameter');
      requirePositive(component.holeDiameterMm, 'Bead hole diameter');
      if (component.holeDiameterMm >= component.outerDiameterMm) {
        throw new Error('Bead hole diameter must be smaller than the bead outer diameter');
      }
      if (!Number.isFinite(component.opacity) || component.opacity < 0 || component.opacity > 1) {
        throw new Error('Bead opacity must be between 0 and 1');
      }
      break;
    }
    case 'resin': {
      requirePositive(component.widthMm, 'Resin width');
      requirePositive(component.heightMm, 'Resin height');
      requirePositive(component.depthMm, 'Resin depth');
      if (!Number.isInteger(component.layerCount) || component.layerCount < 1) {
        throw new Error('Resin layer count must be a positive integer');
      }
      if (component.cureSchedule) {
        for (const step of component.cureSchedule) {
          requirePositive(step.thicknessMm, 'Cure step thickness');
          requirePositive(step.uvTimeSec, 'Cure step UV time');
          requirePositive(step.lampWatts, 'Cure step lamp power');
        }
      }
      break;
    }
    case 'finding': {
      requirePositive(component.wireDiameterMm, 'Finding wire diameter');
      requirePositive(component.lengthMm, 'Finding length');
      if (!FINDING_TYPES.includes(component.findingType)) {
        throw new Error(`Unsupported finding type: ${String(component.findingType)}`);
      }
      if (component.holeDiameterMm !== undefined) {
        requirePositive(component.holeDiameterMm, 'Finding hole diameter');
        if (component.holeDiameterMm >= component.lengthMm) {
          throw new Error('Finding hole diameter must be smaller than the finding length');
        }
      }
      break;
    }
  }
  if (component.outline) {
    validateOutline(component.outline.curves);
  }
}
