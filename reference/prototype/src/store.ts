/** Wire Works CAD - Reactive Store */
import { ref, computed, reactive } from 'vue';
import { 
  Project, BezierPath, WirePath, BeadString, JigBoard, ResinPour,
  JigAdvisory, PrintSettings, Point2D, WireProperties
} from './models';
import { v4 as uuidv4 } from 'uuid';

export interface Store {
  project: Project;
  selectedId: string | null;
  ui: {
    activePanel: 'properties' | 'layers' | 'export' | 'jig' | 'resin';
    zoom: number;
    panX: number;
    panY: number;
  };
  grid: {
    visible: boolean;
    spacingMm: number;
    snapToGrid: boolean;
  };
}

const project = ref<Project>({
  id: uuidv4(),
  name: 'New Project',
  unit: 'mm',
  toleranceMm: 0.01,
  elements: []
});

const selectedId = ref<string | null>(null);

const ui = reactive({
  activePanel: 'properties' as 'properties' | 'layers' | 'export' | 'jig' | 'resin',
  zoom: 1,
  panX: 0,
  panY: 0
});

const grid = reactive({
  visible: true,
  spacingMm: 10,
  snapToGrid: true
});

export const store = {
  project,
  selectedId,
  ui,
  grid
};

// Selectors
export function getSelectedElement(): BezierPath | WirePath | BeadString | JigBoard | ResinPour | undefined {
  const id = selectedId.value;
  if (!id) return undefined;
  return project.value.elements.find(el => el.id === id);
}

export function getPathById(id: string): BezierPath | undefined {
  return project.value.elements.find(el => el.type === 'path' && el.id === id) as any;
}

export function getWirePathById(id: string): WirePath | undefined {
  return project.value.elements.find(el => el.type === 'wire') as any;
}

// Mutations
export function addPath(path?: Partial<BezierPath>): BezierPath {
  const newPath: BezierPath = {
    id: uuidv4(),
    name: path?.name || `Path ${project.value.elements.filter(e => e.type === 'path').length + 1}`,
    points: path?.points || [
      { type: 'move', position: { x: 100, y: 100 } },
      { type: 'line', position: { x: 200, y: 100 } },
      { type: 'line', position: { x: 200, y: 200 } },
      { type: 'line', position: { x: 100, y: 200 } },
      { type: 'close' }
    ],
    closed: path?.closed ?? true,
    selected: true
  };
  project.value.elements.push(newPath);
  selectedId.value = newPath.id;
  return newPath;
}

export function addWirePath(curveId: string, wire: WireProperties): WirePath {
  const newWire: WirePath = {
    id: uuidv4(),
    curveId,
    wire,
    totalLengthMm: 0,
    bendWarnings: []
  };
  project.value.elements.push(newWire);
  return newWire;
}

export function addJigBoard(board?: Partial<JigBoard>): JigBoard {
  const newBoard: JigBoard = {
    id: uuidv4(),
    name: board?.name || 'Jig Board',
    widthMm: board?.widthMm || 300,
    heightMm: board?.heightMm || 200,
    thicknessMm: board?.thicknessMm || 12,
    pegs: [],
    channelLines: []
  };
  project.value.elements.push(newBoard);
  return newBoard;
}

export function addPeg(boardId: string, peg: Partial<JigBoard['pegs'][0] & { x: number; y: number }): any {
  const board = project.value.elements.find(e => e.type === 'jig' && e.id === boardId) as JigBoard;
  if (!board) return null;
  
  const newPeg = {
    id: uuidv4(),
    x: peg.x,
    y: peg.y,
    role: peg.role || 'anchor' as const,
    cutToMm: peg.cutToMm,
    protrusionMm: peg.protrusionMm ?? 48
  };
  board.pegs.push(newPeg);
  return newPeg;
}

export function select(id: string | null) {
  selectedId.value = id;
}

export function updateProject(name: string) {
  project.value.name = name;
}

export function saveState(): string {
  return JSON.stringify({
    project: project.value,
    ui: { ...ui },
    grid: { ...grid }
  });
}

export function loadState(json: string) {
  const state = JSON.parse(json);
  if (state.project) project.value = state.project;
  if (state.ui) Object.assign(ui, state.ui);
  if (state.grid) Object.assign(grid, state.grid);
}

// Jig advisors
export function generateJigAdvisory(project: Project): JigAdvisory[] {
  const advisories: JigAdvisory[] = [];
  
  for (const elem of project.elements) {
    if (elem.type === 'path' || elem.type === 'wire') {
      // Logic: closed paths with > 3 bends need guidance
      const warnings = (elem as any).bendWarnings || [];
      const errorCount = warnings.filter((w: BendWarning) => w.severity === 'error').length;
      const warningCount = warnings.filter((w: BendWarning) => w.severity === 'warning').length;
      
      if (errorCount > 0 || warningCount > 2) {
        advisories.push({
          featureId: elem.id,
          verdict: 'jig-required',
          reason: 'Multiple tight bends require a jig for precision',
          jigType: 'peg-board',
          pegCount: 3 + errorCount * 2
        });
      } else if (warningCount > 0) {
        advisories.push({
          featureId: elem.id,
          verdict: 'jig-recommended',
          reason: 'Bend analysis suggests jig for consistent results',
          jigType: 'peg-board',
          pegCount: 2
        });
      } else {
        advisories.push({
          featureId: elem.id,
          verdict: 'freehand',
          reason: 'Geometry suitable for freehand work',
          jigType: 'peg-board',
          pegCount: 0
        });
      }
    }
  }
  
  return advisories;
}