/** Wire Works CAD - Core Data Models */

// Wire gauge table (AWG to mm)
export const WIRE_GAUGES = {
  "0000": 11.68, "000": 10.16, "00": 8.26, "0": 6.35,
  "1": 5.54, "2": 5.08, "3": 4.57, "4": 4.11, "5": 3.96,
  "6": 4.11, "7": 3.66, "8": 3.26, "9": 2.95, "10": 2.59,
  "11": 2.31, "12": 2.05, "13": 1.83, "14": 1.63, "15": 1.45,
  "16": 1.29, "17": 1.14, "18": 1.02, "19": 0.91, "20": 0.81,
  "21": 0.72, "22": 0.64, "23": 0.57, "24": 0.51, "25": 0.46,
  "26": 0.41, "27": 0.36, "28": 0.32, "29": 0.29, "30": 0.26,
  "31": 0.23, "32": 0.20, "33": 0.18, "34": 0.16, "35": 0.14,
  "36": 0.13, "37": 0.11, "38": 0.10, "39": 0.09, "40": 0.08
} as const;

export type WireGauge = keyof typeof WIRE_GAUGES | number;

export interface WireProperties {
  gauge: WireGauge;
  temper: 'dead-soft' | 'half-hard' | 'full-hard';
  finish: 'bright' | 'antique' | 'patina' | 'raw';
}

// Bend radius constraints by temper
export const BEND_RADIUS = {
  'dead-soft': 0.0,      // Minimum: 0 (can kink)
  'half-hard': 0.5,      // 0.5 × wire diameter
  'full-hard': 2.0       // 2 × wire diameter
} as const;

export interface Point2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface CurvePoint {
  type: 'move' | 'curve' | 'line' | 'arc' | 'close';
  /** For move, line, arc, close: single position */
  /** For curve: control1, control2, end */
  position?: Point2D;
  control1?: Point2D;
  control2?: Point2D;
}

export interface BezierPath {
  id: string;
  name?: string;
  points: CurvePoint[];
  closed: boolean;
  selected?: boolean;
}

export interface WirePath {
  id: string;
  curveId: string;
  wire: WireProperties;
  // Live properties
  totalLengthMm: number;
  bendWarnings: BendWarning[];
}

export interface BendWarning {
  pointIndex: number;
  radiusMm: number;
  minRadiusMm: number;
  severity: 'ok' | 'warning' | 'error';
  reason: string;
}

export interface BeadSpec {
  id: string;
  name: string;
  holeRadiusMm: number;
  outerRadiusMm: number;
  material?: string;
  opacity: number;
}

export interface BeadString {
  id: string;
  pathId: string;
  beads: BeadSpec[];
  fitMode: 'pitch' | 'exact';
  pitchMm: number;
}

export interface JigBoard {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  pegs: JigPeg[];
  channelLines?: ChannelLine[];
}

export interface JigPeg {
  id: string;
  x: number;
  y: number;
  role: 'anchor' | 'pivot' | 'mandrel' | 'stop' | 'tension' | 'registration' | 'clamp' | 'gauge';
  cutToMm?: number;  // for cut-length nails
  protrusionMm: number;
}

export interface ChannelLine {
  start: Point2D;
  end: Point2D;
  depthMm: number;
}

export interface ResinPour {
  id: string;
  boundaryPathId: string;
  depthMm: number;
  layerCount: number;
  volumeMl: number;
  cureSchedule: CureStep[];
}

export interface CureStep {
  layerIndex: number;
  thicknessMm: number;
  uvTimeSec: number;
  lampWatts: number;
}

export interface Project {
  id: string;
  name: string;
  unit: 'mm' | 'inches';
  toleranceMm: number;
  elements: ProjectElement[];
}

export type ProjectElement = 
  | BezierPath
  | WirePath
  | BeadString
  | JigBoard
  | ResinPour;

// Jig advisors
export interface JigAdvisory {
  featureId: string;
  verdict: 'freehand' | 'jig-recommended' | 'jig-required';
  reason: string;
  jigType: 'peg-board' | 'multi-level' | 'mandrel' | 'clamp';
  pegCount: number;
}

// Scale settings for printing
export interface PrintSettings {
  scale: number;  // 1 = 1:1
  dpi: 300 | 600 | 1200;
  tiling?: {
    enabled: boolean;
    tabloidWidthMm: number;
    tabloidHeightMm: number;
  };
  verificationBar: {
    scaleBarMm: number;
    tickCount: number;
  };
}