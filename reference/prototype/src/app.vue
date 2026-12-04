<template>
  <div class="wire-works-app">
    <!-- Toolbar -->
    <div id="toolbar">
      <button class="btn" @click="newProject">New</button>
      <button class="btn" @click="saveProject">Save</button>
      <button class="btn" @click="importProject">Import</button>
      <div class="spacer"></div>
      <button class="btn" v-tooltip="'Pen Tool'">
        <svg width="16" height="16" viewBox="0 0 24 24"><path fill="currentColor" d="M5 21h14v-2H5v2zm10-4h-4l4-4z"/></svg>
      </button>
      <button class="btn" v-tooltip="'Wire Tool'">
        <svg width="16" height="16" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
      </button>
      <button class="btn" v-tooltip="'Bead Tool'">
        <svg width="16" height="16" viewBox="0 0 24 24"><path fill="currentColor" d:M3 13h18v-2H3v2zm0 5h18v-2H3v2z"/></svg>
      </button>
      <button class="btn" v-tooltip="'Jig Builder'">
        <svg width="16" height="16" viewBox="0 0 24 24"><path fill="currentColor" d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5v14z"/></svg>
      </button>
    </div>

    <!-- Sidebar -->
    <div id="sidebar">
      <!-- Layers Panel -->
      <div class="panel">
        <h3>Layers</h3>
        <div v-for="element in project.elements" :key="element.id" class="layer-item">
          <span class="layer-name">{{ (element as any).name || element.id.substring(0, 8) }}</span>
          <input type="checkbox" :checked="element.selected" @change="selectElement(element.id)" />
        </div>
      </div>

      <!-- Properties Panel -->
      <div class="panel">
        <h3>Properties</h3>
        <div v-if="selectedElement" class="property-item">
          <span class="property-label">{{ selectedElement.type }}</span>
          <div v-if="selectedElement.type === 'path'" class="property-control">
            <input type="text" v-model="selectedElement.name" />
            <label><input type="checkbox" v-model="selectedElement.closed" /> Closed</label>
          </div>
        </div>
      </div>
    </div>

    <!-- Main View -->
    <div id="main-view">
      <!-- SVG Canvas -->
      <div id="svg-container">
        <div id="grid" v-if="grid.visible"></div>
        <svg :width="canvasSize.width" :height="canvasSize.height" 
             @mousedown="startDraw" @mousemove="draw" @mouseup="endDraw"
             style="position: absolute; background: #0a0a0a;">
          <!-- Grid lines -->
          <g id="grid-content" v-if="grid.visible">
            <line v-for="x in gridLinesX" :key="'v' + x" :x1="x" :y1="0" :x2="x" :y2="canvasSize.height" 
                  stroke="#333" stroke-width="1" />
            <line v-for="y in gridLinesY" :key="'h' + y" :x1="0" :y1="y" :x2="canvasSize.width" :y2="y" 
                  stroke="#333" stroke-width="1" />
          </g>
          
          <!-- Paths -->
          <g v-for="path in paths" :key="path.id">
            <path :d="pathToSvg(path)" :stroke="pathStyle(path)" 
                  :stroke-width="2" :fill="path.closed ? 'rgba(0,255,130,0.2)' : 'none'"
                  :class="{ selected: path.selected }" />
          </g>
          
          <!-- Pegs (for jig) -->
          <g v-for="board in jigBoards" :key="board.id">
            <rect :x="board.x" :y="board.y" :width="board.widthMm" :height="board.heightMm" 
                  fill="#8b4513" stroke="#555" stroke-width="2" />
            <circle v-for="peg in board.pegs" :key="peg.id"
                    :cx="peg.x" :cy="peg.y" :r="3" fill="#c0c0c0" />
          </g>
        </svg>
      </div>

      <!-- Status Bar -->
      <div id="status-bar">
        <span>{{ statusMessage }}</span>
        <div class="unit-display">
          Zoom: {{ (ui.zoom * 100).toFixed(0) }}%
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, reactive, onMounted } from 'vue';
import { store, addPath, select } from './store';
import { BezierPath, Point2D } from './models';
import { Units } from './units';

const project = computed(() => store.project);
const selectedId = computed(() => store.selectedId);
const ui = computed(() => store.ui);
const grid = computed(() => store.grid);

const canvasSize = ref({ width: 800, height: 600 });
const isDrawing = ref(false);
const currentTool = ref<'pen' | 'wire' | 'bead' | 'jig'>('pen');
const statusMessage = ref('Ready');

const selectedElement = computed(() => {
  return project.value.elements.find(el => el.id === selectedId.value);
});

const paths = computed(() => {
  return project.value.elements.filter(e => e.type === 'path') as BezierPath[];
});

const jigBoards = computed(() => {
  return project.value.elements.filter(e => e.type === 'jig') as any[];
});

function pathToSvg(p: BezierPath): string {
  let d = '';
  for (let i = 0; i < p.points.length; i++) {
    const pt = p.points[i];
    switch (pt.type) {
      case 'move':
        d += `M ${pt.position?.x || 0} ${pt.position?.y || 0}`;
        break;
      case 'line':
        d += ` L ${pt.position?.x || 0} ${pt.position?.y || 0}`;
        break;
      case 'curve':
        d += ` C ${pt.control1?.x || 0} ${pt.control1?.y || 0} ${pt.control2?.x || 0} ${pt.control2?.y || 0} ${pt.position?.x || 0} ${pt.position?.y || 0}`;
        break;
      case 'arc':
        const center = pt.control1!;
        const start = p.points[i-1]?.position!;
        const end = pt.position!;
        d += ` A ${pt.radius || 10} ${pt.radius || 10} 0 0 1 ${end.x} ${end.y}`;
        break;
      case 'close':
        d += ' Z';
        break;
    }
  }
  return d;
}

function pathStyle(p: BezierPath): string {
  if (p.selected) return 'lime';
  return '#00c2cb';
}

// Grid calculations
const gridLinesX = computed(() => {
  const lines = [];
  for (let x = 0; x <= canvasSize.value.width; x += grid.value.spacingMm) {
    lines.push(x);
  }
  return lines;
});

const gridLinesY = computed(() => {
  const lines = [];
  for (let y = 0; y <= canvasSize.value.height; y += grid.value.spacingMm) {
    lines.push(y);
  }
  return lines;
});

// Event handlers
let startX = 0, startY = 0;
let currentPath: any = null;

function startDraw(e: MouseEvent) {
  if ((e.target as HTMLElement).tagName === 'SVG') {
    isDrawing.value = true;
    startX = e.offsetX;
    startY = e.offsetY;
    if (currentTool === 'pen') {
      currentPath = addPath();
      statusMessage.value = 'Drawing path. Click to add points. Press Esc to finish.';
    }
  }
}

function draw(e: MouseEvent) {
  if (!isDrawing.value) return;
}

function endDraw() {
  isDrawing.value = false;
  statusMessage.value = 'Drawing complete.';
}

// Project management
function newProject() {
  addPath({ closed: false, points: [{ type: 'move', position: { x: 400, y: 300 } }] });
  statusMessage.value = 'New project created.';
}

function saveProject() {
  const json = JSON.stringify(project.value, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'project.json';
  a.click();
  URL.revokeObjectURL(url);
  statusMessage.value = 'Project saved.';
}

function importProject() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = (e: any) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result as string);
          // Import logic here
          statusMessage.value = 'Project imported.';
        } catch (err) {
          statusMessage.value = 'Import failed.';
        }
      };
      reader.readAsText(file);
    }
  };
  input.click();
}

function selectElement(id: string) {
  select(id);
}

onMounted(() => {
  canvasSize.value = {
    width: document.getElementById('svg-container')!.clientWidth,
    height: document.getElementById('svg-container')!.clientHeight - 24 // status bar
  };
});
</script>

<style scoped>
.spacer { flex: 1; }
.panel { padding: 8px; border-bottom: 1px solid #333; }
.panel h3 { font-size: 12px; margin-bottom: 8px; color: #888; }
.layer-item { display: flex; justify-content: space-between; padding: 2px 0; }
.layer-name { font-size: 11px; }
.property-item { font-size: 11px; padding: 4px; }
.property-label { color: #888; display: block; margin-bottom: 4px; }
.property-control { display: flex; gap: 8px; align-items: center; }
</style>