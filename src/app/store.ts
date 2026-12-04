import { create } from 'zustand';
import type { Project } from '../domain/project';
import { baseFromProject, rebuildDocument, createDocument, dispatch, serializeDocument, parseDocument, type DocumentState } from '../document/store';
import type { Command, CommandEnvelope } from '../document/commands';
import type { ObjectId } from '../domain/ids';
import { AutosaveController } from '../document/autosave';
import { parseCommandLine, withProject } from './commandLine';
import { logger } from '../platform/logging';
import { jobManager, type Job } from '../platform/jobs';
import { DEFAULT_VIEW, clampView, fitView, panByPx, zoomCenter, type CanvasSize, type ViewTransform } from './canvas/viewTransform';
import type { Bounds } from './sketchGeometry';
import type { Guide } from './canvas/snap';
import type { ShapeKind } from '../geometry/shapes';
import { collectClipboardCurves, findCurveOwner, type ClipboardCurve } from './clipboard';
import { createId } from '../domain/ids';

const storage = window.localStorage;
const autosave = new AutosaveController(storage);

export type ToolId = 'select' | 'pan' | 'pen' | 'knife' | 'shape';

export interface AppState {
  base: Project;
  doc: DocumentState;
  future: CommandEnvelope[];
  status: string;
  jobs: Job[];
  activeSketchId?: ObjectId;
  /** UI-only state (never part of the replayable document). */
  tool: ToolId;
  /** Which shape the shape tool places. */
  shapeKind: ShapeKind;
  view: ViewTransform;
  selectedCurveIds: ObjectId[];
  canvasSize: CanvasSize;
  guides: Guide[];
  guidePlacement: 'v' | 'h' | null;
  snapEnabled: boolean;
  clipboard: ClipboardCurve[] | null;
  clipboardPasteCount: number;
  dispatchCommand: (command: Command) => boolean;
  runCommandLine: (input: string) => boolean;
  setActiveSketch: (sketchId?: ObjectId) => void;
  undo: () => void;
  redo: () => void;
  newDocument: (name?: string) => void;
  saveNow: () => void;
  setTool: (tool: ToolId) => void;
  setShapeKind: (kind: ShapeKind) => void;
  setView: (view: ViewTransform) => void;
  zoomCenterBy: (factor: number) => void;
  fitViewTo: (bounds: Bounds) => void;
  panBy: (dxPx: number, dyPx: number) => void;
  setCanvasSize: (size: CanvasSize) => void;
  setSelection: (ids: ObjectId[]) => void;
  toggleCurveSelected: (id: ObjectId, additive: boolean) => void;
  clearSelection: () => void;
  setGuidePlacement: (axis: 'v' | 'h' | null) => void;
  placeGuide: (axis: 'v' | 'h', pos: number) => void;
  removeGuide: (id: string) => void;
  clearGuides: () => void;
  toggleSnap: () => void;
  copySelection: () => boolean;
  cutSelection: () => void;
  pasteClipboard: () => void;
  duplicateSelection: () => void;
  toggleCurveVisible: (curveId: string) => void;
}

function recovered(): { base: Project; doc: DocumentState } {
  const saved = autosave.load();
  if (saved) {
    const base = baseFromProject(saved.project);
    return { base, doc: rebuildDocument(base, saved.commands) };
  }
  const doc = createDocument('Untitled project');
  return { base: doc.project, doc };
}

const initial = recovered();

export const useAppStore = create<AppState>((set, get) => ({
  base: initial.base,
  doc: initial.doc,
  future: [],
  status: 'Ready',
  jobs: jobManager.list(),
  activeSketchId: initial.doc.project.objectIds[0],
  tool: 'select',
  shapeKind: 'rect',
  view: DEFAULT_VIEW,
  selectedCurveIds: [],
  canvasSize: { width: 800, height: 600 },
  guides: [],
  guidePlacement: null,
  snapEnabled: true,
  clipboard: null,
  clipboardPasteCount: 0,
  dispatchCommand: (command) => {
    try {
      const doc = dispatch(get().doc, command);
      const patch: Partial<AppState> = { doc, future: [], status: `OK: ${command.type}` };
      if (command.type === 'sketch.add' || command.type === 'svg.import') patch.activeSketchId = doc.project.objectIds[doc.project.objectIds.length - 1];
      set(patch);
      autosave.schedule(doc);
      logger.info('command applied', { type: command.type });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      set({ status: `Error: ${message}` });
      logger.error('command rejected', { type: command.type, message });
      return false;
    }
  },
  runCommandLine: (input) => {
    const parsed = withProject(parseCommandLine(input), get().doc.project.id, get().activeSketchId);
    if (!parsed.ok) {
      set({ status: parsed.error });
      return false;
    }
    return get().dispatchCommand(parsed.command);
  },
  setActiveSketch: (sketchId) => set({ activeSketchId: sketchId }),
  undo: () => {
    const { doc, base, future } = get();
    if (doc.commands.length === 0) return;
    const commands = doc.commands.slice(0, -1);
    const undone = doc.commands[doc.commands.length - 1];
    set({ doc: rebuildDocument(base, commands), future: [undone, ...future], status: 'Undo' });
    autosave.schedule(get().doc);
  },
  redo: () => {
    const { doc, base, future } = get();
    if (future.length === 0) return;
    const [next, ...rest] = future;
    const commands = [...doc.commands, next];
    set({ doc: rebuildDocument(base, commands), future: rest, status: 'Redo' });
    autosave.schedule(get().doc);
  },
  newDocument: (name = 'Untitled project') => {
    const doc = createDocument(name);
    autosave.clear();
    set({ base: doc.project, doc, future: [], activeSketchId: undefined, selectedCurveIds: [], guides: [], guidePlacement: null, clipboard: null, clipboardPasteCount: 0, status: `New document: ${name}` });
    logger.info('new document', { id: doc.project.id });
  },
  saveNow: () => {
    autosave.flush(get().doc);
    set({ status: 'Saved' });
  },
  setTool: (tool) => set({ tool }),
  setShapeKind: (shapeKind) => set({ shapeKind }),
  setView: (view) => set({ view: clampView(view) }),
  zoomCenterBy: (factor) => set((s) => ({ view: zoomCenter(s.view, s.canvasSize, factor) })),
  fitViewTo: (bounds) => set((s) => ({ view: fitView(bounds, s.canvasSize) })),
  panBy: (dxPx, dyPx) => set((s) => ({ view: panByPx(s.view, s.canvasSize, dxPx, dyPx) })),
  setCanvasSize: (canvasSize) => set({ canvasSize }),
  setSelection: (selectedCurveIds) => set({ selectedCurveIds }),
  toggleCurveSelected: (id, additive) =>
    set((s) => ({
      selectedCurveIds: additive
        ? s.selectedCurveIds.includes(id)
          ? s.selectedCurveIds.filter((x) => x !== id)
          : [...s.selectedCurveIds, id]
        : [id]
    })),
  clearSelection: () => set({ selectedCurveIds: [] }),
  setGuidePlacement: (guidePlacement) => set({ guidePlacement }),
  placeGuide: (axis, pos) =>
    set((s) => ({
      guides: [...s.guides, { id: `guide_${Date.now().toString(36)}_${Math.round(Math.abs(pos) * 100)}`, axis, pos }],
      guidePlacement: null
    })),
  removeGuide: (id) => set((s) => ({ guides: s.guides.filter((g) => g.id !== id) })),
  clearGuides: () => set({ guides: [] }),
  toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),
  copySelection: () => {
    const { doc, selectedCurveIds } = get();
    if (selectedCurveIds.length === 0) {
      set({ status: 'Nothing selected to copy' });
      return false;
    }
    const clipboard = collectClipboardCurves(doc.project, selectedCurveIds);
    set({ clipboard, clipboardPasteCount: 0, status: `Copied ${clipboard.length} curve(s)` });
    return true;
  },
  cutSelection: () => {
    const { doc, selectedCurveIds } = get();
    if (selectedCurveIds.length === 0) {
      set({ status: 'Nothing selected to cut' });
      return;
    }
    const clipboard = collectClipboardCurves(doc.project, selectedCurveIds);
    set({ clipboard, clipboardPasteCount: 0 });
    const bySketch = new Map<string, string[]>();
    for (const object of Object.values(doc.project.objects)) {
      if (object.type !== 'sketch') continue;
      for (const id of selectedCurveIds) {
        if (object.curves[id]) {
          const list = bySketch.get(object.id) ?? [];
          list.push(id);
          bySketch.set(object.id, list);
        }
      }
    }
    for (const [sketchId, ids] of bySketch) {
      for (const curveId of ids) {
        get().dispatchCommand({ type: 'curve.remove', projectId: doc.project.id, sketchId, curveId, at: new Date().toISOString() } as never);
      }
    }
    set({ selectedCurveIds: [], status: `Cut ${clipboard.length} curve(s)` });
  },
  pasteClipboard: () => {
    const { clipboard, clipboardPasteCount, activeSketchId, doc } = get();
    if (!clipboard || clipboard.length === 0) {
      set({ status: 'Clipboard is empty' });
      return;
    }
    let sketchId = activeSketchId;
    if (!sketchId) {
      get().dispatchCommand({ type: 'sketch.add', projectId: doc.project.id, name: 'Pasted sketch', at: new Date().toISOString() } as never);
      sketchId = get().activeSketchId;
      if (!sketchId) return;
    }
    const offset = 2 * (clipboardPasteCount + 1);
    const idSeed = createId('paste');
    const projectId = get().doc.project.id;
    const ok = get().dispatchCommand({
      type: 'curves.paste',
      projectId,
      sketchId,
      curves: clipboard,
      offsetX: offset,
      offsetY: offset,
      idSeed,
      at: new Date().toISOString()
    } as never);
    if (ok) {
      set({ clipboardPasteCount: clipboardPasteCount + 1, selectedCurveIds: clipboard.map((_, i) => `${idSeed}_${i}`), status: `Pasted ${clipboard.length} curve(s) (+${offset} mm)` });
    }
  },
  duplicateSelection: () => {
    const { doc, selectedCurveIds, activeSketchId } = get();
    if (selectedCurveIds.length === 0) {
      set({ status: 'Nothing selected to duplicate' });
      return;
    }
    const payload = collectClipboardCurves(doc.project, selectedCurveIds);
    if (payload.length === 0) return;
    let sketchId = activeSketchId;
    if (!sketchId) {
      get().dispatchCommand({ type: 'sketch.add', projectId: doc.project.id, name: 'Duplicated curves', at: new Date().toISOString() } as never);
      sketchId = get().activeSketchId;
      if (!sketchId) return;
    }
    const idSeed = createId('dup');
    const ok = get().dispatchCommand({
      type: 'curves.paste',
      projectId: get().doc.project.id,
      sketchId,
      curves: payload,
      offsetX: 2,
      offsetY: 2,
      idSeed,
      at: new Date().toISOString()
    } as never);
    if (ok) set({ selectedCurveIds: payload.map((_, i) => `${idSeed}_${i}`), status: `Duplicated ${payload.length} curve(s)` });
  },
  toggleCurveVisible: (curveId) => {
    const { doc } = get();
    const owner = findCurveOwner(doc.project, curveId);
    if (!owner) return;
    get().dispatchCommand({
      type: 'curve.setVisible',
      projectId: doc.project.id,
      sketchId: owner.sketchId,
      curveId,
      visible: !owner.visible,
      at: new Date().toISOString()
    } as never);
  }
}));

jobManager.subscribe((job) => {
  useAppStore.setState({ jobs: jobManager.list() });
});

export function exportCurrentDocumentJson(): string {
  return serializeDocument(useAppStore.getState().doc);
}

export function importDocumentJson(json: string): boolean {
  try {
    const parsed = parseDocument(json);
    const base = baseFromProject(parsed.project);
    useAppStore.setState({
      base,
      doc: rebuildDocument(base, parsed.commands),
      future: [],
      activeSketchId: parsed.project.objectIds[0],
      selectedCurveIds: [],
      guides: [],
      guidePlacement: null,
      status: 'Imported document'
    });
    autosave.schedule(useAppStore.getState().doc);
    return true;
  } catch (error) {
    useAppStore.setState({ status: `Import failed: ${error instanceof Error ? error.message : String(error)}` });
    return false;
  }
}
