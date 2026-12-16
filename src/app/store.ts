import { create } from 'zustand';
import type { Project } from '../domain/project';
import { baseFromProject, rebuildDocument, createDocument, dispatch, serializeDocument, parseDocument, type DocumentState } from '../document/store';
import type { Command, CommandEnvelope } from '../document/commands';
import type { ObjectId } from '../domain/ids';
import { AutosaveController } from '../document/autosave';
import { parseCommandLine, withProject } from './commandLine';
import { commandStatus } from './actionPresentation';
import { logger } from '../platform/logging';
import { jobManager, type Job } from '../platform/jobs';
import { DEFAULT_VIEW, clampView, fitView, panByPx, zoomCenter, type CanvasSize, type ViewTransform } from './canvas/viewTransform';
import type { Bounds } from './sketchGeometry';
import type { Guide } from './canvas/snap';
import type { ShapeKind } from '../geometry/shapes';
import { collectClipboardCurves, collectClipboardGroup, findCurveOwner, type ClipboardCurve, type ClipboardGroup } from './clipboard';
import { isEntityLocked, isGroupObject, groupMemberRemovals, topLevelGroupOf } from '../domain/groups';
import { createId } from '../domain/ids';

const storage = window.localStorage;
const autosave = new AutosaveController(storage);

export type ToolId = 'select' | 'pan' | 'pen' | 'stroke' | 'knife' | 'shape';

export interface WeaveSketchEditContext {
  kind: 'sketch';
  weaveId: ObjectId;
  sketchId: ObjectId;
  /** Undefined for the master, otherwise the stable base recipe key. */
  baseKey?: string;
}

interface WeaveEditReturnState {
  activeSketchId?: ObjectId;
  selectedCurveIds: ObjectId[];
  viewMode: '2d' | '3d';
  tool: ToolId;
}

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
  /** E24: a copied group travels as one piece. */
  clipboardGroup: ClipboardGroup | null;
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
  /** E24: selects the entity or the group it belongs to. */
  toggleEntitySelected: (id: ObjectId, additive: boolean) => void;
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
  /** The 2D plan or the 3D viewport. */
  viewMode: '2d' | '3d';
  setViewMode: (mode: '2d' | '3d') => void;
  /** The weave whose contents are open — the "smart object" edit space. */
  weaveContentsId: ObjectId | null;
  /** The weave picked in the parent scene. */
  selectedWeaveId: ObjectId | null;
  /** The strand picked inside the contents of a weave. */
  selectedStrandId: ObjectId | null;
  /** Isolated 2D master/base sketch editing inside a woven smart object. */
  weaveSketchEdit: WeaveSketchEditContext | null;
  weaveEditReturn: WeaveEditReturnState | null;
  openWeaveSketch: (weaveId: ObjectId, sketchId: ObjectId, baseKey?: string) => void;
  closeWeaveSketch: () => void;
  /** Move or turn the instance gizmo. */
  gizmoMode: 'translate' | 'rotate';
  openWeaveContents: (weaveId: ObjectId) => void;
  closeWeaveContents: () => void;
  setSelectedWeave: (weaveId: ObjectId | null) => void;
  setSelectedStrand: (strandId: ObjectId | null) => void;
  setGizmoMode: (mode: 'translate' | 'rotate') => void;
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
  clipboardGroup: null,
  clipboardPasteCount: 0,
  viewMode: '2d',
  weaveContentsId: null,
  selectedWeaveId: null,
  selectedStrandId: null,
  weaveSketchEdit: null,
  weaveEditReturn: null,
  gizmoMode: 'translate',
  dispatchCommand: (command) => {
    try {
      const doc = dispatch(get().doc, command);
      const patch: Partial<AppState> = { doc, future: [], status: commandStatus(command, true) };
      if (command.type === 'sketch.add' || command.type === 'svg.import') patch.activeSketchId = doc.project.objectIds[doc.project.objectIds.length - 1];
      set(patch);
      autosave.schedule(doc);
      logger.info('command applied', { type: command.type });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      set({ status: commandStatus(command, false, message) });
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
    set({ base: doc.project, doc, future: [], activeSketchId: undefined, selectedCurveIds: [], guides: [], guidePlacement: null, clipboard: null, clipboardGroup: null, clipboardPasteCount: 0, status: `New document: ${name}` });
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
  // E24: a click inside a group selects the top-level group; a locked group
  // cannot be selected at all.
  toggleEntitySelected: (id, additive) => {
    const project = get().doc.project;
    if (isEntityLocked(project, id)) return;
    const target = topLevelGroupOf(project, id)?.id ?? id;
    set((s) => ({
      selectedCurveIds: additive
        ? s.selectedCurveIds.includes(target)
          ? s.selectedCurveIds.filter((x) => x !== target)
          : [...s.selectedCurveIds, target]
        : [target]
    }));
  },
  clearSelection: () => set({ selectedCurveIds: [] }),
  setViewMode: (viewMode) => set({ viewMode }),
  openWeaveContents: (weaveId) =>
    set({ weaveContentsId: weaveId, weaveSketchEdit: null, weaveEditReturn: null, selectedWeaveId: weaveId, selectedStrandId: null, viewMode: '3d' }),
  closeWeaveContents: () => set({ weaveContentsId: null, selectedStrandId: null }),
  openWeaveSketch: (weaveId, sketchId, baseKey) =>
    set((state) => ({
      weaveSketchEdit: { kind: 'sketch', weaveId, sketchId, ...(baseKey ? { baseKey } : {}) },
      weaveEditReturn: {
        activeSketchId: state.activeSketchId,
        selectedCurveIds: state.selectedCurveIds,
        viewMode: state.viewMode,
        tool: state.tool
      },
      weaveContentsId: null,
      selectedWeaveId: weaveId,
      selectedStrandId: null,
      selectedCurveIds: [],
      activeSketchId: sketchId,
      viewMode: '2d',
      tool: 'select'
    })),
  closeWeaveSketch: () =>
    set((state) => ({
      weaveSketchEdit: null,
      weaveEditReturn: null,
      activeSketchId: state.weaveEditReturn?.activeSketchId,
      selectedCurveIds: state.weaveEditReturn?.selectedCurveIds ?? [],
      viewMode: state.weaveEditReturn?.viewMode ?? '2d',
      tool: state.weaveEditReturn?.tool ?? 'select'
    })),
  setSelectedWeave: (selectedWeaveId) => set({ selectedWeaveId }),
  setSelectedStrand: (selectedStrandId) => set({ selectedStrandId }),
  setGizmoMode: (gizmoMode) => set({ gizmoMode }),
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
    // E24: a group is copied as one piece.
    const groupId = selectedCurveIds.find((id) => {
      const object = doc.project.objects[id];
      return !!object && isGroupObject(object);
    });
    if (groupId) {
      const group = collectClipboardGroup(doc.project, groupId);
      if (!group) {
        set({ status: 'Nothing selected to copy' });
        return false;
      }
      set({ clipboardGroup: group, clipboard: null, clipboardPasteCount: 0, status: `Copied group "${group.name}"` });
      return true;
    }
    const clipboard = collectClipboardCurves(doc.project, selectedCurveIds);
    set({ clipboard, clipboardGroup: null, clipboardPasteCount: 0, status: `Copied ${clipboard.length} curve(s)` });
    return true;
  },
  cutSelection: () => {
    const { doc, selectedCurveIds } = get();
    if (selectedCurveIds.length === 0) {
      set({ status: 'Nothing selected to cut' });
      return;
    }
    // E24: cutting a group cuts the whole section.
    const groupId = selectedCurveIds.find((id) => {
      const object = doc.project.objects[id];
      return !!object && isGroupObject(object);
    });
    if (groupId) {
      const group = collectClipboardGroup(doc.project, groupId);
      if (!group) return;
      const object = doc.project.objects[groupId];
      set({ clipboardGroup: group, clipboard: null, clipboardPasteCount: 0 });
      // E24: a cut removes the whole section — the members leave the document
      // with the grouping, so a paste rebuilds the section.
      if (object && isGroupObject(object)) {
        const removals = groupMemberRemovals(doc.project, object);
        for (const removal of removals.curveRemovals) {
          get().dispatchCommand({ type: 'curve.remove', projectId: doc.project.id, sketchId: removal.sketchId, curveId: removal.curveId, at: new Date().toISOString() } as never);
        }
        for (const componentId of removals.componentIds) {
          get().dispatchCommand({ type: 'component.remove', projectId: doc.project.id, componentId, at: new Date().toISOString() } as never);
        }
      }
      get().dispatchCommand({ type: 'group.delete', projectId: doc.project.id, groupId, at: new Date().toISOString() } as never);
      set({ selectedCurveIds: [], status: `Cut group "${group.name}"` });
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
    const { clipboard, clipboardGroup, clipboardPasteCount, activeSketchId, doc } = get();
    if (clipboardGroup) {
      // E24: paste the whole group — one command, one undo step.
      let sketchId = clipboardGroup.sketchId ?? activeSketchId;
      if (!sketchId) {
        get().dispatchCommand({ type: 'sketch.add', projectId: doc.project.id, name: 'Pasted sketch', at: new Date().toISOString() } as never);
        sketchId = get().activeSketchId;
        if (!sketchId) return;
      }
      const offset = 2 * (clipboardPasteCount + 1);
      const idSeed = createId('grp_paste');
      const groupId = createId('grp');
      const ok = get().dispatchCommand({
        type: 'group.paste',
        projectId: doc.project.id,
        sketchId,
        groupId,
        name: clipboardGroup.name,
        members: clipboardGroup.members,
        offsetX: offset,
        offsetY: offset,
        idSeed,
        at: new Date().toISOString()
      } as never);
      if (ok) {
        set({
          clipboardPasteCount: clipboardPasteCount + 1,
          selectedCurveIds: [groupId],
          status: `Pasted group "${clipboardGroup.name}" (+${offset} mm)`
        });
      }
      return;
    }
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
    // E24: duplicating a group duplicates the whole section.
    const groupId = selectedCurveIds.find((id) => {
      const object = doc.project.objects[id];
      return !!object && isGroupObject(object);
    });
    if (groupId) {
      const group = collectClipboardGroup(doc.project, groupId);
      if (!group) return;
      let sketchId = group.sketchId ?? activeSketchId;
      if (!sketchId) {
        get().dispatchCommand({ type: 'sketch.add', projectId: doc.project.id, name: 'Duplicated curves', at: new Date().toISOString() } as never);
        sketchId = get().activeSketchId;
        if (!sketchId) return;
      }
      const idSeed = createId('grp_dup');
      const newGroupId = createId('grp');
      const ok = get().dispatchCommand({
        type: 'group.paste',
        projectId: doc.project.id,
        sketchId,
        groupId: newGroupId,
        name: group.name,
        members: group.members,
        offsetX: 2,
        offsetY: 2,
        idSeed,
        at: new Date().toISOString()
      } as never);
      if (ok) set({ selectedCurveIds: [newGroupId], status: `Duplicated group "${group.name}"` });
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
