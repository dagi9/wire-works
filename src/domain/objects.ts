import type { CurveSegment } from '../geometry/curves';
import type { CalculationConfidence, FeatureReleaseLabel } from './confidence';
import type { ComponentKind, ComponentObject } from './components';
import type { ObjectId } from './ids';
import type { CalibrationSet, WireBatch } from './material';
import type { PatternId } from '../weave/patterns/library';
import type { WeaveDiagnostic } from '../weave/matrix/rules';
import type { WeaveOverrides, WeaveRecipe, WeaveStrandRecord } from '../weave/recipe';

export interface SketchCurveRecord {
  id: ObjectId;
  kind: 'line' | 'arc' | 'cubic';
  closed: boolean;
  segment: CurveSegment;
  /** Optional per-curve wire diameter override (mm); falls back to the project wireDiameter parameter. */
  wireDiameterMm?: number;
  /** Hidden curves are kept in the document but not rendered/pickable/snapped. Defaults to visible. */
  visible?: boolean;
}

export interface SketchObject {
  type: 'sketch';
  id: ObjectId;
  name: string;
  curveIds: ObjectId[];
  curves: Record<ObjectId, SketchCurveRecord>;
  confidence: FeatureReleaseLabel;
}

export interface StrandObject {
  type: 'strand';
  id: ObjectId;
  name: string;
  sketchId: ObjectId;
  materialBatchId?: ObjectId;
  confidence: FeatureReleaseLabel;
}

export interface Crossing {
  id: ObjectId;
  warpIndex: number;
  weftIndex: number;
  xMm: number;
  yMm: number;
  /** Which strand passes over at this crossing. */
  over: 'warp' | 'weft';
}

export interface WeaveObject {
  type: 'weave';
  id: ObjectId;
  name: string;
  widthMm: number;
  heightMm: number;
  warpCount: number;
  weftCount: number;
  wireDiameterMm: number;
  pattern: PatternId;
  crossingIds: ObjectId[];
  crossings: Record<ObjectId, Crossing>;
  confidence: FeatureReleaseLabel;
  /** Version 2 of the weave engine: a parametric recipe plus solved strands. */
  version?: 2;
  /** The parametric recipe the weave was built from. */
  recipe?: WeaveRecipe;
  /** Hand-made changes on top of the recipe. */
  overrides?: WeaveOverrides;
  /** The solved 3D strands. */
  strands?: WeaveStrandRecord[];
  /** Problems found while solving. */
  diagnostics?: WeaveDiagnostic[];
}

export type DomainObject = SketchObject | StrandObject | WeaveObject | ComponentObject;

export type FeatureKind = 'sketch' | 'strand' | 'jig' | 'weave' | ComponentKind;

export interface Feature {
  id: ObjectId;
  kind: FeatureKind;
  name: string;
  objectId: ObjectId;
  confidence: FeatureReleaseLabel;
  /** Calculation provenance for any derived value shown in the UI. */
  calculationConfidence?: CalculationConfidence;
}

export interface Peg {
  id: ObjectId;
  role: string;
  xMm: number;
  yMm: number;
  diameterMm: number;
  exposedLengthMm: number;
  cutLengthMm: number;
}

export interface JigOperation {
  id: ObjectId;
  seq: number;
  description: string;
  tool: 'drill' | 'saw' | 'hammer' | 'pliers' | 'hand-form';
  pegIds?: ObjectId[];
}

export interface JigBoard {
  type: 'jigBoard';
  id: ObjectId;
  name: string;
  boardThicknessMm: number;
  pegDiameterMm: number;
  widthMm: number;
  heightMm: number;
  pegIds: ObjectId[];
  pegs: Record<ObjectId, Peg>;
  operations: JigOperation[];
  confidence: FeatureReleaseLabel;
}

export interface ExportManifest {
  id: ObjectId;
  kind: 'step-ap242' | 'pdf-1to1' | 'svg' | 'dxf' | 'stl' | '3mf' | 'csv';
  fileName: string;
  createdAt: string;
  units: { length: 'mm'; angle: 'degree' };
  tolerances: { modellingMm: number; fabricationMm: number; printScaleMmPer100Mm: number };
  softwareVersion: string;
  schema: string;
  geometryHash?: string;
  calibrationSetId?: ObjectId;
  materialBatchIds: ObjectId[];
  note?: string;
}

export type ProjectRecords = {
  materials: Record<ObjectId, WireBatch>;
  calibrations: Record<ObjectId, CalibrationSet>;
  objects: Record<ObjectId, DomainObject>;
  features: Record<ObjectId, Feature>;
  jigs: Record<ObjectId, JigBoard>;
  exports: Record<ObjectId, ExportManifest>;
  fixtures: Record<ObjectId, import('./validation').CalibrationFixture>;
  measurements: Record<ObjectId, import('./validation').CalibrationMeasurement>;
  specimens: Record<ObjectId, import('./validation').PhysicalTestSpecimen>;
  testResults: Record<ObjectId, import('./validation').PhysicalTestResult>;
};
