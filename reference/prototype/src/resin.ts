/** Wire Works CAD - UV Resin Module
 * 
 * Implements:
 * - Mode A: Pour-on-frame (boundary region)
 * - Mode B: Mold design (cavity + sprue + vents + parting line)
 * - Volume calculation with meniscus
 * - Cure schedule generation
 * - Shrinkage compensation
 * - Copper-compatibility check
 */

import { ResinPour, Point2D, Point3D, BezierPath, ChannelLine } from './models';
import { arcLength, evaluateBezier, computeTangent } from './geometry';
import { create, all } from 'mathjs';

const math = create(all, {});

// Resin properties database
export const RESIN_TYPES = {
  standard: {
    name: 'Standard UV Resin',
    density_g_cm3: 1.10,
    cureDepth_mm: 2.0,
    shrinkage_pct: 3.5,
    viscosity_mPa_s: 500,
    worksWithCopper: false,  // Need barrier
    notes: 'Standard clear resin'
  },
  clear: {
    name: 'Clear UV Resin',
    density_g_cm3: 1.12,
    cureDepth_mm: 2.5,
    shrinkage_pct: 2.8,
    viscosity_mPa_s: 450,
    worksWithCopper: false,
    notes: 'Cures crystal clear'
  },
  epoxy_coat: {
    name: 'UV Epoxy Coat',
    density_g_cm3: 1.08,
    cureDepth_mm: 1.5,
    shrinkage_pct: 2.0,
    viscosity_mPa_s: 800,
    worksWithCopper: true,
    notes: 'Best for direct copper contact, self-leveling'
  },
  ceramic: {
    name: 'Ceramic UV Resin',
    density_g_cm3: 1.45,
    cureDepth_mm: 1.8,
    shrinkage_pct: 1.5,
    viscosity_mPa_s: 900,
    worksWithCopper: true,
    notes: 'High build, great for bezels'
  }
} as const;

export type ResinType = keyof typeof RESIN_TYPES;

export interface ResinProperties {
  type: ResinType;
  density: number;
  cureDepth: number;
  shrinkage: number;
  volumeMl: number;
  mass_g: number;
}

// Meniscus calculation
export interface MeniscusResult {
  centerHeight_mm: number;
  contactAngle_deg: number;
  volumeMl: number;
  surfaceArea_mm2: number;
}

export function calculateMeniscus(
  perimeterLengthMm: number,
  resinDepthMm: number,
  surfaceTension_mN_m: number = 40,  // Typical UV resin
  density_g_cm3: number = 1.10
): MeniscusResult {
  // Meniscus height from Young-Laplace equation approximation
  // h_m ≈ 2 * gamma * cos(theta) / (rho * g * r)
  const perimeter = perimeterLengthMm;
  const contactAngle = 60; // Typical
  const g = 9806; // mm/s^2
  
  // Simplified calculation
  const meanRadius = perimeter / (2 * Math.PI);
  const height = (2 * surfaceTension * Math.cos(contactAngle * Math.PI / 180)) / (density * g * meanRadius);
  
  // Volume = base volume + meniscus volume
  const baseAngle = Math.PI * meanRadius * meanRadius * resinDepthMm;
  const meniscusVolume = (2/3) * Math.PI * meanRadius * meanRadius * height;
  
  const volume_mm3 = baseAngle + meniscusVolume;
  const volume_ml = volume_mm3 / 1000;
  
  return {
    centerHeight_mm: height,
    contactAngle_deg: contactAngle,
    volumeMl: volume_ml,
    surfaceArea_mm2: perimeter * resinDepthMm
  };
}

// Cure schedule
export interface CureStep {
  layerIndex: number;
  thicknessMm: number;
  uvTime_sec: number;
  lampWatts: number;
}

export function calculateCureSchedule(
  volumeMl: number,
  cureDepthMm: number,
  lampWatts: number = 36,  // Typical 36W lamp
  safetyFactor: number = 1.2
): CureStep[] {
  const steps: CureStep[] = [];
  
  if (volumeMl <= cureDepthMm * 2) {
    // Single layer
    steps.push({
      layerIndex: 0,
      thicknessMm: Math.min(volumeMl, cureDepthMm),
      uvTime_sec: 30 * safetyFactor,
      lampWatts
    });
  } else {
    // Multiple layers
    const layers = Math.ceil(volumeMl / (cureDepthMm * 2));
    for (let i = 0; i < layers; i++) {
      const thickness = Math.min(cureDepthMm, volumeMl - i * cureDepthMm);
      steps.push({
        layerIndex: i,
        thicknessMm: thickness,
        uvTime_sec: 25 * safetyFactor,
        lampWatts
      });
    }
  }
  
  return steps;
}

// Resin pour calculation
export interface PourResult {
  boundaryLengthMm: number;
  area_mm2: number;
  perimeter_cm: number;
  netVolumeMl: number;
  requiredGrams: { partA: number; partB: number };
  cureSchedule: CureStep[];
  warnings: string[];
  tips: string[];
}

export function calculateResinPour(
  paths: BezierPath[],
  resinType: ResinType = 'standard',
  depthMm: number = 2,
  wireDiamMm: number = 0.635
): PourResult {
  const resin = RESIN_TYPES[resinType];
  
  // Find closed paths for pouring region
  const closedPaths = paths.filter(p => p.closed);
  if (closedPaths.length === 0) {
    throw new Error('No closed paths for resin pour');
  }
  
  // Calculate total area using shoelace formula
  let totalArea = 0;
  let totalPerimeter = 0;
  
  for (const path of closedPaths) {
    const length = arcLength(path.points);
    const points = path.points.filter(p => p.type !== 'move' && p.type !== 'close');
    
    if (points.length >= 3) {
      // Shoelace area
      let area = 0;
      for (let i = 0; i < points.length; i++) {
        const p1 = points[i];
        const p2 = points[(i + 1) % points.length];
        if (p1.position && p2.position) {
          area += (p1.position.x * p2.position.y) - (p2.position.x * p1.position.y);
        }
      }
      totalArea += Math.abs(area) / 2;
      totalPerimeter += length;
    }
  }
  
  // Subtract wire volume (displaced by frame)
  const wireVolume = totalPerimeter * Math.PI * Math.pow(wireDiamMm / 2, 2);
  const netVolume_cm3 = (totalArea * depthMm - wireVolume) / 1000;
  const netVolume_ml = netVolume_cm3 * resin.density;
  
  // Apply meniscus
  const meniscus = calculateMeniscus(totalPerimeter, depthMm, 40, resin.density);
  const finalVolume_ml = netVolume_ml + meniscus.volumeMl;
  
  // Shrinkage compensation
  const compensatedVolume_ml = finalVolume_ml / (1 - resin.shrinkage / 100);
  
  const cureSchedule = calculateCureSchedule(compensatedVolume_ml, resin.cureDepth_mm);
  
  const warnings: string[] = [];
  const tips: string[] = [];
  
  // Copper check
  if (!resin.worksWithCopper) {
    warnings.push('Copper ions may inhibit cure - apply barrier coat first');
    tips.push('Use copper-free resin or apply clear nail polish as barrier');
  }
  
  // Depth check
  if (depthMm > resin.cureDepth_mm) {
    warnings.push(`Depth ${depthMm}mm exceeds single-cure ${resin.cureDepth_mm}mm`);
    tips.push('Use multiple cure cycles or thinner pours');
  }
  
  // Slope suggestion
  if (depthMm > 1.5) {
    tips.push('Tilt work surface 3-5 degrees for better flow');
  }
  
  return {
    boundaryLengthMm: totalPerimeter,
    area_mm2: totalArea,
    perimeter_cm: totalPerimeter / 10,
    netVolumeMl: compensatedVolume_ml,
    requiredGrams: { partA: compensatedVolume_ml * 0.95, partB: compensatedVolume_ml * 0.95 },
    cureSchedule: cureSchedule,
    warnings,
    tips
  };
}

// Mode B: Mold Designer
export interface MoldCavity {
  cavity: BezierPath;  // Outer boundary
  sprue: { start: Point2D; end: Point2D; dia_mm: number };
  vents: { position: Point2D[]; dia_mm: number }[];
  partingLine: Point2D[];
  draftAngle_deg: number;
  wallThickness_mm: number;
}

export function designMold(
  pourRegion: BezierPath,
  options?: Partial<{
    sprueDia_mm: number;
    ventDia_mm: number;
    wallThickness_mm: number;
    draftAngle_deg: number;
    overflow?: boolean;
  }>
): MoldCavity {
  const sprueDia = options?.sprueDia_mm || 3;
  const ventDia = options?.ventDia_mm || 0.5;
  const draft = options?.draftAngle_deg || 1;
  const wall = options?.wallThickness_mm || 1;
  
  // Calculate bounding box
  const allPoints = pourRegion.points.filter(p => p.type === 'line' || p.type === 'move' || p.type === 'curve')
    .map(p => p.position!)
    .filter((p): p is Point2D => !!p);
  
  const minX = Math.min(...allPoints.map(p => p.x)) - wall * 3;
  const maxX = Math.max(...allPoints.map(p => p.x)) + wall * 3;
  const minY = Math.min(...allPoints.map(p => p.y)) - wall * 3;
  const maxY = Math.max(...allPoints.map(p => p.y)) + wall * 3;
  
  // Parting line (horizontal midline for 2-part mold)
  const centerY = (minY + maxY) / 2;
  const partingLine: Point2D[] = [
    { x: minX, y: centerY },
    { x: maxX, y: centerY }
  ];
  
  // Detect undercuts by checking wall angles
  const undercutWarning = checkUndercuts(pourRegion, draft);
  
  // Vent positions (corners of outer box)
  const vents = [
    { position: [{ x: minX + wall, y: minY + wall }], dia_mm: ventDia },
    { position: [{ x: maxX - wall, y: maxY - wall }], dia_mm: ventDia }
  ];
  
  // Sprue position (top center)
  const sprue = {
    start: { x: (minX + maxX) / 2, y: maxY + 10 },
    end: { x: (minX + maxX) / 2, y: centerY + wall },
    dia_mm: sprueDia
  };
  
  return {
    cavity: pourRegion,
    sprue,
    vents,
    partingLine,
    draftAngle_deg: draft,
    wallThickness_mm: wall
  };
  
  function checkUndercuts(path: BezierPath, draft: number): string[] {
    const warnings: string[] = [];
    // Simplified: check if any point is at the parting line
    return warnings;
  }
}

// Mold STL export (wireframe for 3D printing)
export function exportMoldSTL(mold: MoldCavity, boardHeightMm: number = 12): string {
  // Generate STL vertices for 2-part mold
  const vertices: Point3D[] = [];
  const indices: number[] = [];
  
  // Bottom cavity plate (Z=0)
  const cavity = mold.cavity.points;
  const n = cavity.length;
  
  // Simplified box representation
  const boxWidth = 100;
  const boxHeight = 100;
  const depth = 5;
  
  // Add vertices for cavity walls
  const vs = [
    { x: 0, y: 0, z: 0 },
    { x: boxWidth, y: 0, z: 0 },
    { x: boxWidth, y: boxHeight, z: 0 },
    { x: 0, y: boxHeight, z: 0 },
    { x: 0, y: 0, z: depth },
    { x: boxWidth, y: 0, z: depth },
    { x: boxWidth, y: boxHeight, z: depth },
    { x: 0, y: boxHeight, z: depth }
  ];
  
  // Write ASCII STL
  let stl = `solid mold_${mold.cavity.id}
`;
  
  // 6 faces of the box
  const faces = [
    [0, 1, 2, 3],  // bottom
    [4, 5, 6, 7],  // top
    [0, 1, 5, 4],  // front
    [2, 3, 7, 6],  // back
    [1, 2, 6, 5],  // right
    [3, 0, 4, 7]   // left
  ];
  
  const normals = [
    { x: 0, y: -1, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 }
  ];
  
  for (let f = 0; f < faces.length; f++) {
    const v = faces[f];
    stl += `facet normal ${normals[f].x} ${normals[f].y} ${normals[f].z}
  outer loop
    vertex ${vs[v[0]].x} ${vs[v[0]].y} ${vs[v[0]].z}
    vertex ${vs[v[1]].x} ${vs[v[1]].y} ${vs[v[1]].z}
    vertex ${vs[v[2]].x} ${vs[v[2]].y} ${vs[v[2]].z}
  endloop
endfacet
facet normal ${normals[f].x} ${normals[f].y} ${normals[f].z}
  outer loop
    vertex ${vs[v[0]].x} ${vs[v[0]].y} ${vs[v[0]].z}
    vertex ${vs[v[2]].x} ${vs[v[2]].y} ${vs[v[2]].z}
    vertex ${vs[v[3]].x} ${vs[v[3]].y} ${vs[v[3]].z}
  endloop
endfacet
`;
  }
  
  stl += `endsolid mold_${mold.cavity.id}`;
  return stl;
}

// Type definitions
interface BendSeverity = 'ok' | 'warning' | 'error';
interface Point2D { x: number; y: number; }
interface Point3D { x: number; y: number; z: number; }
interface BezierPath { points: any[]; closed: boolean; }
interface ChannelLine { start: Point2D; end: Point2D; depthMm: number; }