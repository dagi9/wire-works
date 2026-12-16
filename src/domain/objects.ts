import type { CurveSegment } from '../geometry/curves';
import type { CalculationConfidence, FeatureReleaseLabel } from './confidence';
import type { ComponentKind, ComponentObject } from './components';
import type { ObjectId } from './ids';
import type { CalibrationSet, WireBatch } from './material';
import type { PatternId } from '../features/weave/engine/patterns/library';
import type { WeaveDiagnostic } from '../features/weave/engine/matrix/rules';
import type { WeavePlacement } from '../features/weave/engine/geometry/placement';
import type { WeaveOverrides, WeaveRecipe, WeaveStrandRecord } from '../features/weave/engine/recipe';
import type { SketchWarpOperation } from '../geometry/sketchWarp';
import type { Vec2 } from '../math/vector';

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

/**
 * E27 — a reference image under the sketch.
 *
 * The maker's entry point is a sketch: a photo of a stone, a drawing of a
 * clasp, a screenshot of a pattern. The underlay is that reference, and it is
 * placed at a **known scale** (`mmPerPx`), so the maker can measure the piece
 * off the picture instead of guessing.
 *
 * The record is document data: it survives a save, a reload and a replay.
 */
export interface UnderlayRecord {
  /** The image as a data URL (`data:image/…`). */
  dataUrl: string;
  /** How many millimetres one pixel of the image measures. */
  mmPerPx: number;
  /** 0 = invisible, 1 = fully opaque. */
  opacity: number;
  /** A locked underlay is a fixed reference: it is not moved or picked. */
  locked: boolean;
  /** Where the top-left corner of the image sits in document millimetres. */
  originMm?: Vec2;
  /** Natural pixel size of the image. */
  pixelWidth?: number;
  pixelHeight?: number;
}

/** Validate an underlay record; throws with an explicit message on the first problem. */
export function validateUnderlay(underlay: UnderlayRecord): void {
  if (!underlay || typeof underlay.dataUrl !== 'string' || !underlay.dataUrl.trim()) {
    throw new Error('Underlay needs an image data URL');
  }
  if (!Number.isFinite(underlay.mmPerPx) || underlay.mmPerPx <= 0) {
    throw new Error('Underlay scale must be a positive number of millimetres per pixel');
  }
  if (!Number.isFinite(underlay.opacity) || underlay.opacity < 0 || underlay.opacity > 1) {
    throw new Error('Underlay opacity must be between 0 and 1');
  }
  if (typeof underlay.locked !== 'boolean') {
    throw new Error('Underlay lock flag must be a boolean');
  }
  if (underlay.originMm && (!Number.isFinite(underlay.originMm.x) || !Number.isFinite(underlay.originMm.y))) {
    throw new Error('Underlay origin must have finite x/y coordinates');
  }
  if (underlay.pixelWidth !== undefined && (!Number.isFinite(underlay.pixelWidth) || underlay.pixelWidth <= 0)) {
    throw new Error('Underlay pixel width must be a positive number');
  }
  if (underlay.pixelHeight !== undefined && (!Number.isFinite(underlay.pixelHeight) || underlay.pixelHeight <= 0)) {
    throw new Error('Underlay pixel height must be a positive number');
  }
}

export interface SketchObject {
  type: 'sketch';
  id: ObjectId;
  name: string;
  curveIds: ObjectId[];
  curves: Record<ObjectId, SketchCurveRecord>;
  confidence: FeatureReleaseLabel;
  /** Set on a mirrored copy: the sketch this one was mirrored from. */
  mirroredFrom?: ObjectId;
  /** E27: the reference image under this sketch, at a known scale. */
  underlay?: UnderlayRecord;
  /** Embedded smart-object contents. Embedded sketches are not top-level scene objects. */
  weaveOwner?: {
    weaveId: ObjectId;
    target: 'master' | 'base';
    /** Stable recipe key (`base:<end>`) when target is `base`. */
    baseKey?: string;
  };
}

/** One editable sketch stored inside a woven object. */
export interface EmbeddedWeaveSketch {
  sketchId: ObjectId;
  /** Curve order used to resolve the path. */
  curveIds: ObjectId[];
  /** Master contours are closed; an individual base-wire sketch may be open. */
  closed: boolean;
  /** Original, non-destructive warp operations in evaluation order. */
  warp: SketchWarpOperation[];
  /** Weave-controlled height of a captured base wire; master sketches use zero. */
  zMm?: number;
  /** Stable station seam and orientation for closed paths. */
  seamCurveId?: ObjectId;
  seamEnd?: 'start' | 'end';
  winding?: 1 | -1;
}

/** The Photoshop-style contents of a woven smart object. */
export interface WeaveSketchContents {
  version: 1;
  master: EmbeddedWeaveSketch;
  /** Independent base-wire sketches, keyed by stable recipe base key. */
  baseWires: Record<string, EmbeddedWeaveSketch>;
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

/**
 * The quantities of a woven panel that the maker can measure at the bench.
 *
 * Every number here is a *prediction*: the solver knows the geometry, but the
 * hand tension, the springback and the way the panel is beaten up move the
 * real numbers. They are therefore the numbers a physical test has to check.
 */
export interface WeaveMetrics {
  /** Widest part of the band, across the base wires, including the dive openings. */
  bandWidthMm: number;
  /** Centre-to-centre distance of two neighbouring weaving wires. */
  pickPitchMm: number;
  /** Free gap between two base wires where the weaving wire dives. */
  diveGapMm: number;
  /** Centre-to-centre distance of two neighbouring base wires. */
  basePitchMm: number;
  /** Length of the longest weaving wire, tip to tip. */
  weftLengthMm: number;
  /** Length of the woven panel along the picks. */
  panelLengthMm: number;
  /** Twisted cord: diameter of the finished cord. */
  cordDiameterMm?: number;
  /** Twisted cord: axial length of one full turn of the lay. */
  layLengthMm?: number;
  /** Twisted cord: length of one strand, tails included. */
  strandLengthMm?: number;
  /** Whip-stitch: diameter of the coil over the wire. */
  coilDiameterMm?: number;
  /** Whip-stitch: axial distance between two coils. */
  coilPitchMm?: number;
  /** Whip-stitch: number of coils. */
  turns?: number;
  /** Woven shape: length around the outline the base wires are bent into. */
  outlineLengthMm?: number;
  /** Woven shape: distance between two neighbouring weaving wires along the outline. */
  stationPitchMm?: number;
  /** Woven shape: height of the stack of base wires. */
  stackHeightMm?: number;
  /** Woven shape: width of the bundle, across the nested rings. */
  bundleWidthMm?: number;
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
  /** The wire batch the panel is cut from; a tested batch validates the panel. */
  materialBatchId?: ObjectId;
  /** The bench-measurable quantities the solver predicts. */
  metrics?: WeaveMetrics;
  /**
   * Where the weave sits in the parent scene — its "smart object" transform.
   *
   * The panel is solved in its own space; this turns and moves it as one
   * object. It is rigid on purpose: scaling a weave would change the length
   * of every wire in it, which is a change of the recipe, not of the layout.
   */
  placement?: WeavePlacement;
  /** Editable master and per-base sketches owned by this woven smart object. */
  sketchContents?: WeaveSketchContents;
}

/**
 * E24 — a group of objects.
 *
 * A group is organisational, not transform-bearing (roadmap decision): it
 * carries a name, its membership and the two flags a maker needs while working
 * (hidden, locked). A group whose members are wire paths is a *named wire
 * section* (`earring hook`, `stone frame`, `bail`) — the unit of the cut list.
 */
export interface GroupObject {
  type: 'group';
  id: ObjectId;
  name: string;
  /**
   * The members of the group. A member id points at a document object (a
   * component, a sketch, a strand) or at a curve inside a sketch — a wire
   * section holds curves.
   */
  memberIds: ObjectId[];
  /** Nested groups. */
  childGroupIds: ObjectId[];
  /** A hidden group stays in the document but is not rendered or picked. */
  visible?: boolean;
  /** A locked group cannot be selected or edited, but stays visible. */
  locked?: boolean;
  confidence: FeatureReleaseLabel;
}

export type DomainObject = SketchObject | StrandObject | WeaveObject | ComponentObject | GroupObject;

export type FeatureKind = 'sketch' | 'strand' | 'jig' | 'weave' | 'group' | ComponentKind;

export interface Feature {
  id: ObjectId;
  kind: FeatureKind;
  name: string;
  objectId: ObjectId;
  confidence: FeatureReleaseLabel;
  /** Calculation provenance for any derived value shown in the UI. */
  calculationConfidence?: CalculationConfidence;
}

/**
 * E25 — the role of a jig peg.
 *
 * The first five roles are ours: a peg that forms a smooth bend (`form`), a
 * peg that forms a sharp corner (`corner`), a peg that holds the wire
 * (`anchor`), a post the wire wraps around (`wrapPost`) and a seat for a
 * stone or a bead (`mandrel`). `stop` and `depth` are the workshop roles: a
 * wire stop and a depth gauge next to a wrap.
 *
 * The prototype's eight roles are kept so an old jig document still loads;
 * `mapPrototypePegRole` maps them onto ours.
 */
export type PegRole =
  | 'form'
  | 'corner'
  | 'anchor'
  | 'wrapPost'
  | 'mandrel'
  | 'stop'
  | 'depth'
  | 'pivot'
  | 'tension'
  | 'registration'
  | 'clamp'
  | 'gauge';

export const PEG_ROLES: readonly PegRole[] = [
  'form',
  'corner',
  'anchor',
  'wrapPost',
  'mandrel',
  'stop',
  'depth',
  'pivot',
  'tension',
  'registration',
  'clamp',
  'gauge'
];

/** The roles the v2 planner emits (the prototype roles are read-only history). */
export type PlannedPegRole = 'form' | 'corner' | 'anchor' | 'wrapPost' | 'mandrel' | 'stop' | 'depth';

/** Map a prototype peg role onto ours. */
export function mapPrototypePegRole(role: string): PlannedPegRole {
  switch (role) {
    case 'pivot':
    case 'tension':
      return 'form';
    case 'registration':
      return 'anchor';
    case 'clamp':
      return 'stop';
    case 'gauge':
      return 'depth';
    case 'mandrel':
      return 'mandrel';
    case 'stop':
      return 'stop';
    case 'anchor':
      return 'anchor';
    default:
      return 'form';
  }
}

/** Is this string a known peg role? */
export function isPegRole(value: unknown): value is PegRole {
  return typeof value === 'string' && (PEG_ROLES as readonly string[]).includes(value);
}

export interface Peg {
  id: ObjectId;
  role: PegRole;
  xMm: number;
  yMm: number;
  diameterMm: number;
  exposedLengthMm: number;
  cutLengthMm: number;
  /** E25: the wire path this peg belongs to. */
  sourceCurveId?: ObjectId;
  /** E25: the position along that path (0…1). */
  curveT?: number;
  /** E25: the radius of the bend this peg forms (mm). */
  bendRadiusMm?: number;
  /** E25: the corner angle this peg forms (degrees). */
  angleDeg?: number;
  /** E25: why this peg is on the board, in the words of the maker. */
  purposeNote?: string;
  /** E25: the peg exists only to host a bench step (a wrap, a closure). */
  requiresBenchWork?: boolean;
}

/**
 * E25 — a bench step: work that happens at the bench and not on the peg board.
 * The step carries the reason and the confidence of the rule that produced it.
 */
export interface BenchStep {
  id: ObjectId;
  /** The order of the step inside the bench work. */
  seq: number;
  /** The short name of the step ("Close the jump ring"). */
  title: string;
  /** What the maker does, in one sentence. */
  description: string;
  /** The reason this step is needed. */
  reason: string;
  /** The object the step belongs to (a group, a curve or a component). */
  subjectId?: ObjectId;
  /** The confidence of the rule that produced the step. */
  confidence: 'Heuristic' | 'Exact' | 'Measured';
  /** The maker can switch the step off (D5). */
  overridden?: boolean;
}

/** The tool a jig operation uses. The bench tools arrive with E25. */
export type JigTool =
  | 'drill'
  | 'saw'
  | 'hammer'
  | 'pliers'
  | 'hand-form'
  | 'mandrel'
  | 'solder'
  | 'loop-closers'
  | 'flush-cutter'
  | 'pin-vise';

export interface JigOperation {
  id: ObjectId;
  seq: number;
  description: string;
  tool: JigTool;
  pegIds?: ObjectId[];
  /** E25: the bench steps that happen at this point of the sequence. */
  benchStepIds?: ObjectId[];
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
  /** E25: the bench work of the piece, merged into the operation sequence. */
  benchSteps?: BenchStep[];
  /** E25: the material of the board ("MDF", "steel", "printed"). */
  boardMaterial?: string;
  /** E25: the jig generator that produced this board ("v1" or "v2"). */
  generator?: 'v1' | 'v2';
  /** E25: the warnings of the board layout (pegs too close, a peg the material cannot hold). */
  warnings?: string[];
  /**
   * E28: where every peg is drilled on the board, in board millimetres.
   *
   * The pegs of the design carry their position in the design; the sheet they
   * are drilled on has its own origin. The placements are the bridge between
   * the two, so the printable jig sheet drills the holes where the plan says.
   */
  boardPlacements?: { pegId: ObjectId; xMm: number; yMm: number; diameterMm: number }[];
  confidence: FeatureReleaseLabel;
}

export interface ExportManifest {
  id: ObjectId;
  kind:
    | 'step-ap242'
    | 'pdf-1to1'
    | 'svg'
    | 'dxf'
    | 'stl'
    | '3mf'
    | 'csv'
    /** E28: the 1:1 jig sheet — the board with its drill coordinates. */
    | 'jig-sheet-1to1'
    /** E28: the printable cut list per named section (HTML/Markdown). */
    | 'cut-list'
    /** E28: the printable assembly checklist (HTML/Markdown). */
    | 'assembly-checklist';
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
