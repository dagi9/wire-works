/** Wire Works CAD - Jig Builder Module
 * 
 * Implements:
 * - Peg board designer with 6 mm default pegs
 * - Human factors advisory engine
 * - Wrap solver for wire planning
 * - 1:1 scale print export (SVG + PDF)
 * - Multi-level jig support (top plate at Z = H)
 */

import { 
  JigBoard, JigPeg, Point2D, Point3D, 
  JigAdvisory, PrintSettings, Project, BendWarning, WIRE_GAUGES
} from './models';
import { arcLength, evaluateBezier, computeTangent } from './geometry';
import { create, all } from 'mathjs';

const math = create(all, {});

// Peg hardware specs (N6-50 and N6-60 nails)
export const NAIL_SPECS = {
  base: { diaMm: 6.0, headDiaMm: 9.0, headHeightMm: 2.0 },
  cuts: {
    anchor: { protrusionMm: 15, cutLengthMm: 35 },
    pivot: { protrusionMm: 38, cutLengthMm: 48 },
    mandrel: { protrusionMm: 48, cutLengthMm: 58 },
    stop: { protrusionMm: 25, cutLengthMm: 35 },
    tension: { protrusionMm: 35, cutLengthMm: 45 },
    registration: { protrusionMm: 25, cutLengthMm: 35 },
    clamp: { protrusionMm: 30, cutLengthMm: 40 },
    gauge: { protrusionMm: 20, cutLengthMm: 30 }
  }
};

// Human factors rules for jig design
export interface HumanFactorsRule {
  minPegSpacingMm: number;
  minPegToEdgeMm: number;
  minFingerHookMm: number;
  maxToolWidthMm: number;
  boardThicknessMm: number;
}

export const HUMAN_FACTORS: HumanFactorsRule = {
  minPegSpacingMm: 12,
  minPegToEdgeMm: 10,
  minFingerHookMm: 6,
  maxToolWidthMm: 25,
  boardThicknessMm: 12
};

// Create a jig board with default settings
export function createJigBoard(
  options?: Partial<JigBoard> & { 
    widthMm?: number; 
    heightMm?: number; 
    pegs?: JigPeg[] 
  }
): JigBoard {
  return {
    id: crypto.randomUUID(),
    name: options?.name || `Jig ${Date.now()}`,
    widthMm: options?.widthMm || 300,
    heightMm: options?.heightMm || 200,
    thicknessMm: options?.thicknessMm || 12,
    pegs: options?.pegs || [],
    channelLines: options?.channelLines
  };
}

// Add a peg to a board
export function addPegToBoard(board: JigBoard, peg: Partial<JigPeg> & { x: number; y: number }): JigPeg {
  // Validate positioning
  const valid = validatePegPosition(board, peg.x, peg.y);
  if (!valid.valid) {
    console.warn(`Peg placement warning: ${valid.reason}`);
  }
  
  const newPeg: JigPeg = {
    id: crypto.randomUUID(),
    x: peg.x,
    y: peg.y,
    role: peg.role || 'anchor',
    protrusionMm: peg.protrusionMm ?? 48,
    cutToMm: peg.cutToMm
  };
  
  board.pegs.push(newPeg);
  return newPeg;
}

// Validate peg position against human factors
export function validatePegPosition(board: JigBoard, x: number, y: number): { valid: boolean; reason: string } {
  // Edge clearance
  if (x < HUMAN_FACTORS.minPegToEdgeMm || 
      x > board.widthMm - HUMAN_FACTORS.minPegToEdgeMm ||
      y < HUMAN_FACTORS.minPegToEdgeMm || 
      y > board.heightMm - HUMAN_FACTORS.minPegToEdgeMm) {
    return { valid: false, reason: 'Too close to board edge' };
  }
  
  // Spacing from other pegs
  for (const other of board.pegs) {
    const dist = math.distance({ x, y }, { x: other.x, y: other.y });
    if (dist < HUMAN_FACTORS.minPegSpacingMm) {
      return { valid: false, reason: `Too close to peg ${other.id}` };
    }
  }
  
  return { valid: true, reason: 'OK' };
}

// Generate jig advisories based on design
export function generateJigAdvisory(project: Project, board: JigBoard): JigAdvisory[] {
  const advisories: JigAdvisory[] = [];
  
  for (const elem of project.elements) {
    if (elem.type === 'path' || elem.type === 'wire') {
      const curve = elem as any;
      const warnings = curve.bendWarnings || [];
      const errorCount = warnings.filter((w: BendWarning) => w.severity === 'error').length;
      const warningCount = warnings.filter((w: BendWarning) => w.severity === 'warning').length;
      
      // Estimate pegs needed
      let pegCount = 0;
      let jigType: 'peg-board' | 'multi-level' = 'peg-board';
      
      if (errorCount > 0) {
        pegCount = 3 + errorCount * 2;
        jigType = 'multi-level';
      } else if (warningCount > 2) {
        pegCount = 2 + warningCount;
      } else if (warningCount > 0) {
        pegCount = 2;
      } else {
        pegCount = 0;
      }
      
      const wire = (elem as any).wire;
      const gaugeMm = WIRE_GAUGES[wire?.gauge as keyof typeof WIRE_GAUGES] || 0.635;
      
      // Check for spirals or wraps that need mandrels
      const length = arcLength(curve.points || []);
      const isWrap = curve.closed && length < 50 && gaugeMm < 0.8;
      
      if (isWrap) {
        jigType = 'multi-level';
        pegCount += 1;
      }
      
      advisories.push({
        featureId: elem.id,
        verdict: errorCount > 0 ? 'jig-required' : warningCount > 0 ? 'jig-recommended' : 'freehand',
        reason: errorCount > 0 
          ? `${errorCount} tight bends require jig` 
          : warningCount > 0 
            ? `Bend analysis suggests jig` 
            : 'Suitable for freehand work',
        jigType,
        pegCount
      });
    }
  }
  
  // Aggregate peg count for shared board
  const totalPegs = advisories.reduce((sum, a) => sum + Math.max(0, a.pegCount), 0);
  
  return advisories;
}

// Wrap solver - compute wire path around pegs
export interface WrapSolution {
  wirePath3D: Point3D[];
  segmentLengths: number[];
  releaseOrder: number[];
  toolNotes: string[];
  bendWarnings: BendWarning[];
}

export function solveWireWrap(
  board: JigBoard,
  wireGaugeMm: number,
  startPegId: string,
  pathDefinition: string
): WrapSolution {
  const startPeg = board.pegs.find(p => p.id === startPegId);
  if (!startPeg) {
    throw new Error(`Peg ${startPegId} not found`);
  }
  
  // Parse path definition - simple format: "P1->P2->P3|wrap:P1:3 turns"
  const segments: number[] = [];
  const wirePath: Point3D[] = [];
  const bendWarnings: BendWarning[] = [];
  const toolNotes: string[] = [];
  
  // Start at peg
  let currentX = startPeg.x;
  let currentY = startPeg.y;
  wirePath.push({ x: currentX, y: currentY, z: 0 });
  
  // Simple path parsing
  const moves = pathDefinition.split('|');
  
  for (const move of moves) {
    if (move.startsWith('wrap:')) {
      // Wrap around specified peg
      const [, pegId, turnsStr] = move.split(':');
      const peg = board.pegs.find(p => p.id === pegId);
      if (!peg) continue;
      
      const turns = parseInt(turnsStr) || 1;
      const pitch = wireGaugeMm * 1.25; // Slight lift
      
      for (let t = 0; t <= turns; t++) {
        const angle = (t / turns) * 2 * Math.PI;
        wirePath.push({
          x: peg.x + peg.protrusionMm * Math.cos(angle),
          y: peg.y + peg.protrusionMm * Math.sin(angle),
          z: t * pitch
        });
      }
      
      toolNotes.push(`Wrap ${turns} turns around peg ${pegId}`);
    } else if (move.startsWith('go:')) {
      // Move to another peg
      const [, pegId] = move.split(':');
      const peg = board.pegs.find(p => p.id === pegId);
      if (peg) {
        wirePath.push({ x: peg.x, y: peg.y, z: 0 });
      }
    }
  }
  
  // Calculate segment lengths
  for (let i = 1; i < wirePath.length; i++) {
    const prev = wirePath[i-1];
    const curr = wirePath[i];
    const len = math.distance(prev, curr);
    segments.push(len);
  }
  
  // Check bends
  for (let i = 1; i < wirePath.length - 1; i++) {
    const prev = wirePath[i-1];
    const curr = wirePath[i];
    const next = wirePath[i+1];
    
    const v1 = { x: curr.x - prev.x, y: curr.y - prev.y };
    const v2 = { x: next.x - curr.x, y: next.y - curr.y };
    
    const dot = v1.x * v2.x + v1.y * v2.y;
    const mag1 = math.norm(v1);
    const mag2 = math.norm(v2);
    
    if (mag1 > 0 && mag2 > 0) {
      const angle = Math.acos(dot / (mag1 * mag2)) * 180 / Math.PI;
      const radius = wireGaugeMm / (2 * Math.sin(angle / 360 * Math.PI));
      
      bendWarnings.push({
        pointIndex: i,
        radiusMm: radius,
        minRadiusMm: BEND_RADIUS['half-hard'] * wireGaugeMm,
        severity: radius < BEND_RADIUS['half-hard'] * wireGaugeMm ? 'error' : 
                  radius < BEND_RADIUS['half-hard'] * wireGaugeMm * 1.5 ? 'warning' : 'ok',
        reason: radius < BEND_RADIUS['half-hard'] * wireGaugeMm 
          ? 'Bend radius too tight' : ''
      });
    }
  }
  
  // Release order
  const releaseOrder = Array.from({ length: wirePath.length }, (_, i) => i);
  
  return {
    wirePath3D: wirePath,
    segmentLengths: segments,
    releaseOrder,
    toolNotes,
    bendWarnings
  };
}

// Export to 1:1 scale SVG
export function exportJigToSVG(board: JigBoard, settings: PrintSettings = { scale: 1, dpi: 300, verificationBar: { scaleBarMm: 100, tickCount: 10 } }): string {
  const scale = settings.scale;
  const widthMm = board.widthMm * scale;
  const heightMm = board.heightMm * scale;
  
  // Convert mm to points (1 mm = 72/25.4 points)
  const mmToPoints = (mm: number) => mm / 25.4 * 72;
  
  let svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${mmToPoints(widthMm)}" height="${mmToPoints(heightMm)}" viewBox="0 0 ${mmToPoints(board.widthMm)} ${mmToPoints(board.heightMm)}">
  <rect x="0" y="0" width="${mmToPoints(board.widthMm)}" height="${mmToPoints(board.heightMm)}" fill="#f5f5dc" stroke="#8b4513" stroke-width="${mmToPoints(0.5)}"/>
  
  <!-- Pegs -->
  ${board.pegs.map(peg => `
    <circle cx="${mmToPoints(peg.x)}" cy="${mmToPoints(peg.y)}" r="${mmToPoints(3)}" fill="#c0c0c0" stroke="#666" stroke-width="${mmToPoints(0.5)}"/>
    <circle cx="${mmToPoints(peg.x)}" cy="${mmToPoints(peg.y)}" r="${mmToPoints(peg.protrusionMm)}" fill="none" stroke="#ff0000" stroke-dasharray="${mmToPoints(1)} ${mmToPoints(1)}" stroke-width="${mmToPoints(0.3)}"/>
    <text x="${mmToPoints(peg.x + 6)}" y="${mmToPoints(peg.y - 6)}" font-size="${mmToPoints(4)}" fill="#333">${peg.role}</text>
  `).join('')}
  
  <!-- Verification bar -->
  <line x1="${mmToPoints(5)}" y1="${mmToPoints(5)}" x2="${mmToPoints(5 + settings.verificationBar.scaleBarMm)}" y2="${mmToPoints(5)}" stroke="#000" stroke-width="${mmToPoints(0.5)}"/>
  ${Array.from({ length: settings.verificationBar.tickCount + 1 }, (_, i) => {
    const pos = i * settings.verificationBar.scaleBarMm / settings.verificationBar.tickCount;
    return `<line x1="${mmToPoints(pos + 5)}" y1="${mmToPoints(0)}" x2="${mmToPoints(pos + 5)}" y2="${mmToPoints(3)}" stroke="#000" stroke-width="${mmToPoints(0.5)}"/>`;
  }).join('')}
  <text x="${mmToPoints(5)}" y="${mmToPoints(12)}" font-size="${mmToPoints(3)}" fill="#333">0</text>
  <text x="${mmToPoints(5 + settings.verificationBar.scaleBarMm)}" y="${mmToPoints(12)}" font-size="${mmToPoints(3)}" fill="#333">${settings.verificationBar.scaleBarMm} mm</text>
  
  <!-- Drill marks -->
  <circle cx="${mmToPoints(10)}" cy="${mmToPoints(board.heightMm - 10)}" r="${mmToPoints(3)}" fill="none" stroke="#ff0000" stroke-width="${mmToPoints(0.3)}"/>
  
  <!-- Title -->
  <text x="${mmToPoints(board.widthMm / 2)}" y="${mmToPoints(5)}" text-anchor="middle" font-size="${mmToPoints(5)}" fill="#333">${board.name}</text>
</svg>`;
  
  return svg;
}

// Export to PDF (using pdf-lib later)
export function exportJigToPDF(board: JigBoard, settings: PrintSettings): Uint8Array {
  // This will use pdf-lib when fully integrated
  const svg = exportJigToSVG(board, settings);
  // Return PDF bytes - placeholder for now
  return new Uint8Array();
}

// Export drill CSV
export function exportDrillCSV(board: JigBoard): string {
  let csv = 'Drill Position,X(mm),Y(mm),Diameter(mm),Notes\n';
  csv += `Datum,0,0,3.0,Reference hole\n`;
  for (const peg of board.pegs) {
    csv += `${peg.id},${peg.x},${peg.y},3.0,Role: ${peg.role}, Protrusion: ${peg.protrusionMm}mm\n`;
  }
  return csv;
}

// Constants
const BEND_RADIUS = {
  dead_soft: 0.0,
  half_hard: 0.5,
  full_hard: 2.0
};

type BendSeverity = 'ok' | 'warning' | 'error';
type JigBoardType = 'peg-board' | 'multi-level';
type PegRole = 'anchor' | 'pivot' | 'mandrel' | 'stop' | 'tension' | 'registration' | 'clamp' | 'gauge';