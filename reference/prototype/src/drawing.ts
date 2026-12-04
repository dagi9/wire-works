/** Wire Works CAD - Drawing Sheet Module
 * 
 * Implements:
 * - Title block (ISO 21500 style)
 * - Dimensioning (linear, angular, radius)
 * - BOM table
 * - Cut list generation
 * - PDF export
 */

import { Project, BezierPath, WirePath, BeadString, JigBoard, ResinPour, PrintSettings } from './models';
import { arcLength } from './geometry';
import { Units } from './units';
import { create, all } from 'mathjs';

const math = create(all, {});

export interface TitleBlock {
  title: string;
  revision: string;
  scale: string;
  date: string;
  designer: string;
  drawer: string;
  checker: string;
}

export interface Dimension {
  type: 'linear' | 'angular' | 'radial' | 'diameter';
  start?: { x: number; y: number };
  end?: { x: number; y: number };
  radius?: number;
  angle?: number;
  value: number;
  unit: 'mm' | 'inches';
  tolerance?: string;
  text?: string;
}

export interface DrawingSheet {
  titleBlock: TitleBlock;
  dimensions: Dimension[];
  boms: BillOfMaterials[];
  cutLists: CutList[];
}

export interface BillOfMaterials {
  item: number;
  description: string;
  material: string;
  quantity: number;
  unit: string;
  notes?: string;
}

export interface CutList {
  id: string;
  component: string;
  wire: string;
  lengthMm: number;
  pieces: number;
  notes?: string;
}

// Generate title block
export function createTitleBlock(
  project: Project,
  options?: Partial<TitleBlock>
): TitleBlock {
  return {
    title: options?.title || project.name,
    revision: options?.revision || 'A',
    scale: options?.scale || '1:1',
    date: options?.date || new Date().toISOString().split('T')[0],
    designer: options?.designer || 'Wire Works Studio',
    drawer: options?.drawer || '',
    checker: options?.checker || '',
  };
}

// Generate cut list from project
export function generateCutList(project: Project): CutList[] {
  const cutLists: CutList[] = [];
  
  // Wire paths
  for (const elem of project.elements) {
    if (elem.type === 'wire') {
      const wirePath = elem as WirePath;
      const curve = project.elements.find(e => e.type === 'path' && (e as any).id === wirePath.curveId) as BezierPath | undefined;
      
      if (curve) {
        const lengthMm = arcLength(curve.points);
        const gauge = wirePath.wire.gauge;
        
        cutLists.push({
          id: wirePath.id,
          component: `Wire ${gauge}AWG ${wirePath.wire.temper}`,
          wire: `${gauge} AWG`,
          lengthMm: Math.round(lengthMm * 100) / 100,
          pieces: 1,
          notes: `Temper: ${wirePath.wire.temper}, Finish: ${wirePath.wire.finish}`
        });
      }
    }
  }
  
  // Aggregate by gauge
  const aggregated: Record<string, { total: number; wire: string; temper: string; finish: string }> = {};
  
  for (const item of cutLists) {
    const key = item.wire;
    if (!aggregated[key]) {
      aggregated[key] = { total: 0, wire: item.wire, temper: '', finish: '' };
    }
    aggregated[key].total += item.lengthMm;
    if (item.notes) {
      // Extract temper and finish from notes
      const match = item.notes.match(/Temper: (\w+).*Finish: (\w+)/);
      if (match) {
        aggregated[key].temper = match[1];
        aggregated[key].finish = match[2];
      }
    }
  }
  
  // Return aggregated list
  return Object.entries(aggregated).map(([wire, data], i) => ({
    id: `cut-${i}`,
    component: `${data.wire} ${data.temper} ${data.finish}`,
    wire: data.wire,
    lengthMm: Math.round(data.total * 100) / 100,
    pieces: 1,
    notes: data.temper ? `Temper: ${data.temper}` : ''
  }));
}

// Generate BOM
export function generateBOM(project: Project): BillOfMaterials[] {
  const boms: BillOfMaterials[] = [];
  let item = 1;
  
  // Wires
  const wireItems = new Map<string, number>();
  for (const elem of project.elements) {
    if (elem.type === 'wire') {
      const w = elem as WirePath;
      const name = `Copper wire ${w.wire.gauge}AWG ${w.wire.temper}`;
      wireItems.set(name, (wireItems.get(name) || 0) + 1);
    }
  }
  
  for (const [desc, qty] of wireItems) {
    boms.push({
      item: item++,
      description: desc,
      material: 'Cu (99.9%)',
      quantity: qty,
      unit: 'pieces',
      notes: 'Dead soft temper recommended for forming'
    });
  }
  
  // Beads
  for (const elem of project.elements) {
    if (elem.type === 'beadstring') {
      const bs = elem as BeadString;
      const beadCount = bs.beads.length;
      boms.push({
        item: item++,
        description: `Bead string (${beadCount} beads)`,
        material: 'Glass / Quartz',
        quantity: beadCount,
        unit: 'pcs',
        notes: 'Hole size matches wire gauge'
      });
    }
  }
  
  // Jig materials
  for (const elem of project.elements) {
    if (elem.type === 'jig') {
      const jig = elem as JigBoard;
      boms.push({
        item: item++,
        description: 'MDF jig board',
        material: `MDF ${jig.thicknessMm}mm`,
        quantity: 1,
        unit: 'pc',
        notes: `Size: ${jig.widthMm} × ${jig.heightMm} mm`
      });
      
      // Pegs - estimate
      const pegCount = jig.pegs.length;
      if (pegCount > 0) {
        boms.push({
          item: item++,
          description: '6 mm copper wire nails',
          material: 'Cu wire nails',
          quantity: pegCount,
          unit: 'pcs',
          notes: 'Cut to length per jig instructions'
        });
      }
    }
  }
  
  // Resin
  for (const elem of project.elements) {
    if (elem.type === 'resin') {
      const resin = elem as ResinPour;
      boms.push({
        item: item++,
        description: 'UV resin',
        material: 'MMA / Bis-acrylate',
        quantity: resin.volumeMl,
        unit: 'ml',
        notes: 'Apply barrier coat if using with copper'
      });
    }
  }
  
  return boms;
}

// Generate dimensioning from paths
export function generateDimensions(project: Project): Dimension[] {
  const dims: Dimension[] = [];
  
  for (const elem of project.elements) {
    if (elem.type === 'path') {
      const path = elem as BezierPath;
      const length = arcLength(path.points);
      
      dims.push({
        type: 'linear',
        start: path.points[0].position,
        end: path.points[path.points.length - 1].position,
        value: length,
        unit: 'mm',
        text: `${length.toFixed(1)} mm`
      });
      
      // Add bounding box dimensions
      const xs = path.points.map(p => p.position?.x || 0);
      const ys = path.points.map(p => p.position?.y || 0);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      
      dims.push({
        type: 'diameter',
        radius: (maxX - minX) / 2,
        value: maxX - minX,
        unit: 'mm',
        text: `Ø${(maxX - minX).toFixed(1)}`
      });
    }
  }
  
  return dims;
}

// Generate instruction sequence
export interface BuildInstruction {
  step: number;
  description: string;
  materials: string[];
  tools: string[];
  timeMin: number;
  warnings?: string[];
}

export function generateInstructions(project: Project): BuildInstruction[] {
  const instructions: BuildInstruction[] = [];
  let step = 1;
  
  // Phase 1: Prepare jig if needed
  const jig = project.elements.find(e => e.type === 'jig') as JigBoard | undefined;
  if (jig && jig.pegs.length > 0) {
    instructions.push({
      step: step++,
      description: 'Prepare jig: drill peg holes according to 1:1 print',
      materials: ['MDF board', '6mm nails', 'Drill with 3mm bit'],
      tools: ['Drill', 'Pliers', 'Measuring tape'],
      timeMin: 15
    });
    
    instructions.push({
      step: step++,
      description: 'Cut nails to specified protrusion lengths',
      materials: jig.pegs.map(p => `Nail cut to ${p.protrusionMm}mm protrusion`),
      tools: ['Bench cutter', 'Marking gauge'],
      timeMin: 10
    });
  }
  
  // Phase 2: Wire work
  for (const elem of project.elements) {
    if (elem.type === 'wire') {
      instructions.push({
        step: step++,
        description: 'Cut wire to specified lengths',
        materials: [`Wire ${(elem as WirePath).wire.gauge} AWG`],
        tools: ['Wire cutters', 'Measuring tape'],
        timeMin: 5
      });
    }
  }
  
  // Phase 3: Assemble
  instructions.push({
    step: step++,
    description: 'Assemble wire components using prepared jig',
    materials: ['All cut wire', 'Beads as per cut list'],
    tools: ['Round-nose pliers', 'Chain-nose pliers', 'Ruler'],
    timeMin: 30,
    warnings: ['Work in a single session to avoid cold-hardened wire']
  });
  
  // Phase 4: Resin
  const resin = project.elements.find(e => e.type === 'resin') as ResinPour | undefined;
  if (resin) {
    instructions.push({
      step: step++,
      description: 'Mix and pour resin according to schedule',
      materials: ['UV resin', 'Mixing cup', 'Stir stick'],
      tools: ['UV lamp', 'Heat gun (optional)'],
      timeMin: 10
    });
  }
  
  return instructions;
}

// Export drawing to PDF
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export async function exportDrawingPDF(project: Project, settings?: PrintSettings): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4 in points
  
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const titleBlock = createTitleBlock(project);
  const cutList = generateCutList(project);
  const boms = generateBOM(project);
  const instructions = generateInstructions(project);
  
  const { width, height } = page.getSize();
  let y = height - 50;
  
  // Title
  page.drawText(titleBlock.title, {
    x: 50, y, size: 24, font, color: rgb(0, 0, 0)
  });
  y -= 40;
  
  // Title block (partial)
  page.drawText(`Rev: ${titleBlock.revision}  Scale: ${titleBlock.scale}  Date: ${titleBlock.date}`, {
    x: 50, y, size: 12, font, color: rgb(0.3, 0.3, 0.3)
  });
  y -= 30;
  
  // Cut List
  page.drawText('CUT LIST', { x: 50, y, size: 14, font, color: rgb(0, 0, 0) });
  y -= 20;
  
  const cutHeader = ['Component', 'Wire', 'Length (mm)', 'Pieces'];
  for (let i = 0; i < cutHeader.length; i++) {
    page.drawText(cutHeader[i], { x: 50 + i * 120, y, size: 10, font });
  }
  y -= 15;
  
  for (const item of cutList.slice(0, 10)) {
    if (y < 100) { page = doc.addPage([595.28, 841.89]); y = height - 50; }
    page.drawText(item.component, { x: 50, y, size: 9, font });
    page.drawText(item.wire, { x: 170, y, size: 9, font });
    page.drawText(item.lengthMm.toString(), { x: 290, y, y, size: 9, font });
    page.drawText('1', { x: 380, y, size: 9, font });
    y -= 12;
  }
  
  // BOM (if space)
  y -= 10;
  page.drawText('BILL OF MATERIALS', { x: 50, y, size: 14, font, color: rgb(0, 0, 0) });
  y -= 20;
  
  for (const item of boms.slice(0, 10)) {
    if (y < 80) break;
    page.drawText(`${item.item}. ${item.description} (${item.quantity} ${item.unit})`, {
      x: 50, y, size: 9, font
    });
    y -= 12;
  }
  
  return await doc.save();
}