import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { exportCurrentDocumentJson, importDocumentJson, useAppStore } from './store';
import { HelpPanel } from './HelpPanel';
import { DesktopUpdateStatus } from './DesktopUpdateStatus';
import type { HelpTabId } from './helpContent';
import { formatLengthMm } from '../domain/units';
import { createOccKernelIfAvailable } from '../geometry/occKernel';
import { logger } from '../platform/logging';
import { evaluateParameters } from '../math/expressions';
import { SketchView } from './SketchView';
import { CurveInspector } from './CurveInspector';
import { ArrangePanel } from './ArrangePanel';
import { makeStrandFromSelection } from './makeStrand';
import { VIEW_PRESETS, type ViewPreset } from './viewPresets';
import { projectCurves, boundsOfCurves, type RenderedCurve } from './sketchGeometry';
import { projectWeaves } from './weaveRendering';
import type { Vec3 } from '../features/weave/engine/geometry/path3d';
import { projectComponents } from './componentRendering';
import { isComponentObject, type ComponentObject } from '../domain/components';
import { groupMemberRemovals, groupObjects, isEntityHidden, isGroupObject } from '../domain/groups';
import { panelsFor, registerPanel } from './panels/registry';
import { componentPanel } from './panels/componentPanel';
import { weavePanel } from './panels/weavePanel';
import { designHealthPanel } from './panels/designHealthPanel';
import { relationPanel } from './panels/relationPanel';
import { groupPanel } from './panels/groupPanel';
import { jigPanel } from './panels/jigPanel';
import { libraryPanel } from './panels/libraryPanel';
import { assistantPanel } from './panels/assistantPanel';
import { useAssistantStore } from './assistantStore';
import { Menu } from './Menu';
import { WorkspaceDialogs } from './dialogs/WorkspaceDialogs';
import type { DialogRequest } from './dialogs/types';
import { BenchWorkspace, type BenchAction } from './BenchWorkspace';
import type { GuideAction } from './helpContent';
import { startApplicationWarmup } from './startup';
import { runMakeability } from '../domain/makeability';
import { DEFAULT_VIEW } from './canvas/viewTransform';
import { imagePixelSize, readFileAsDataUrl, underlayRecordFor, underlaySizeMm } from './underlay';
import type { UnderlayRecord } from '../domain/objects';

registerPanel(componentPanel);
registerPanel(weavePanel);
registerPanel(designHealthPanel);
registerPanel(relationPanel);
registerPanel(groupPanel);
registerPanel(libraryPanel);
registerPanel(assistantPanel);
registerPanel(jigPanel);

const Viewport3D = React.lazy(() => import('./Viewport3D').then((m) => ({ default: m.Viewport3D })));
import type { SketchObject, WeaveObject } from '../domain/objects';
import { requiresPhysicalTest } from '../domain/confidence';
import { massPerMeterPrediction, minimumBendRadiusPrediction, wireCutLengthPrediction } from '../domain/wireMechanics';
import { createExportManifest } from '../export/manifest';
import { svgDocumentForProject, projectJigs, svgJigSheet } from '../export/svg';
import { cutListHtml } from '../export/cutList';
import { assemblyChecklistHtml } from '../export/assemblyChecklist';
import { csvJigSchedule, csvWeaveCutList, stlAsciiFromProject, stepAp242Bytes } from '../export/interchange';
import { dxfFromProject } from '../export/dxf';
import { jobManager } from '../platform/jobs';
import { parseSvg } from './svgImport';
import { createId } from '../domain/ids';
import type { ShapeKind } from '../geometry/shapes';
import { selectAllWithGroups } from './canvas/selection';

type SaveState = 'saved' | 'saving' | 'unsaved' | 'error';
type StatusSeverity = 'neutral' | 'success' | 'warning' | 'danger';

function statusSeverity(status: string): StatusSeverity {
  if (/could not|failed|error|refused|rejected/i.test(status)) return 'danger';
  if (/warning|requires|invalid|outside|missing/i.test(status)) return 'warning';
  if (/done|saved|undo|redo|created|added|changed|updated|removed|exported|recorded/i.test(status)) return 'success';
  return 'neutral';
}

export function App() {
  const {
    doc,
    future,
    status,
    jobs,
    activeSketchId,
    dispatchCommand,
    setActiveSketch,
    undo,
    redo,
    saveNow,
    copySelection,
    cutSelection,
    pasteClipboard,
    duplicateSelection
  } = useAppStore();
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const openDialog = useCallback((request: DialogRequest) => setDialog(request), []);
  const closeDialog = useCallback(() => setDialog(null), []);
  const [helpPanel, setHelpPanel] = useState<{ open: boolean; tab: HelpTabId }>({ open: false, tab: 'quick-start' });
  // koko workspace chrome state — UI only, never part of the document.
  const [leftArea, setLeftArea] = useState<'design' | 'library' | 'bench'>('design');
  const [benchAction, setBenchAction] = useState<BenchAction | null>(null);
  const [rightArea, setRightArea] = useState<'inspector' | 'weave' | 'assistant'>('inspector');
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const commandCountRef = useRef(doc.commands.length);
  const viewMode = useAppStore((s) => s.viewMode);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const weaveContentsId = useAppStore((s) => s.weaveContentsId);
  const closeWeaveContents = useAppStore((s) => s.closeWeaveContents);
  const selectedWeaveId = useAppStore((s) => s.selectedWeaveId);
  const setSelectedWeave = useAppStore((s) => s.setSelectedWeave);
  const selectedStrandId = useAppStore((s) => s.selectedStrandId);
  const setSelectedStrand = useAppStore((s) => s.setSelectedStrand);
  const gizmoMode = useAppStore((s) => s.gizmoMode);
  const setGizmoMode = useAppStore((s) => s.setGizmoMode);
  const [viewPreset, setViewPreset] = useState<ViewPreset>('iso');
  const tool = useAppStore((s) => s.tool);
  const setTool = useAppStore((s) => s.setTool);
  const shapeKind = useAppStore((s) => s.shapeKind);
  const setShapeKind = useAppStore((s) => s.setShapeKind);
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const zoomCenterBy = useAppStore((s) => s.zoomCenterBy);
  const fitViewTo = useAppStore((s) => s.fitViewTo);
  const selectedCurveIds = useAppStore((s) => s.selectedCurveIds);
  const toggleCurveSelected = useAppStore((s) => s.toggleEntitySelected);
  const snapEnabled = useAppStore((s) => s.snapEnabled);
  const toggleSnap = useAppStore((s) => s.toggleSnap);
  const guidePlacement = useAppStore((s) => s.guidePlacement);
  const setGuidePlacement = useAppStore((s) => s.setGuidePlacement);
  const guides = useAppStore((s) => s.guides);
  const clearGuides = useAppStore((s) => s.clearGuides);
  const toggleCurveVisible = useAppStore((s) => s.toggleCurveVisible);
  const openHelp = (tab: HelpTabId) => setHelpPanel({ open: true, tab });
  const project = doc.project;
  const parameters = useMemo(() => Object.values(project.parameters), [project.parameters]);
  const evaluated = useMemo(() => evaluateParameters(project.parameters), [project.parameters]);
  const sketches = useMemo(
    () => project.objectIds.map((id) => project.objects[id]).filter((o): o is SketchObject => !!o && o.type === 'sketch'),
    [project.objects, project.objectIds]
  );
  // E24: a hidden group hides its members on the canvas (the document keeps them).
  const curves = useMemo(() => projectCurves(sketches).filter((c) => !isEntityHidden(project, c.id)), [sketches, project]);
  const weaves = useMemo(
    () =>
      projectWeaves(project.objectIds.map((id) => project.objects[id]).filter(Boolean)).filter(
        (w) => !isEntityHidden(project, w.id)
      ),
    [project.objects, project.objectIds, project]
  );
  const components = useMemo(
    () =>
      projectComponents(project.objectIds.map((id) => project.objects[id]).filter(Boolean)).filter(
        (c) => !isEntityHidden(project, c.id)
      ),
    [project.objects, project.objectIds, project]
  );
  const componentObjects = useMemo(
    () =>
      project.objectIds
        .map((id) => project.objects[id])
        .filter((object): object is ComponentObject => isComponentObject(object)),
    [project.objects, project.objectIds]
  );
  // The woven panels of the project — they are listed in the design tree so a
  // maker can always find the piece they are working on.
  const weaveObjects = useMemo(
    () =>
      project.objectIds
        .map((id) => project.objects[id])
        .filter((object): object is WeaveObject => !!object && object.type === 'weave'),
    [project.objects, project.objectIds]
  );
  // E24: the named sections of the piece (groups).
  const groups = useMemo(() => groupObjects(project), [project]);
  // E27: the reference image of the active sketch.
  const activeSketch = useMemo(
    () => sketches.find((sketch) => sketch.id === activeSketchId),
    [sketches, activeSketchId]
  );
  const underlay: UnderlayRecord | undefined = activeSketch?.underlay;
  const primaryCurveId = selectedCurveIds[selectedCurveIds.length - 1];
  const selectedCurve: RenderedCurve | undefined = useMemo(
    () => curves.find((c) => c.id === primaryCurveId),
    [curves, primaryCurveId]
  );
  const selectedReleaseLabel = useMemo(() => {
    const candidates = [...selectedCurveIds].reverse();
    if (selectedWeaveId) candidates.push(selectedWeaveId);
    if (selectedStrandId) candidates.push(selectedStrandId);
    const features = Object.values(project.features);
    for (const candidate of candidates) {
      const direct = features.find((feature) => feature.objectId === candidate);
      if (direct) return direct.confidence;
      const curve = curves.find((item) => item.id === candidate);
      if (!curve) continue;
      const owner = features.find((feature) => feature.objectId === curve.sketchId);
      if (owner) return owner.confidence;
    }
    return 'Preview';
  }, [curves, project.features, selectedCurveIds, selectedStrandId, selectedWeaveId]);
  // E22: the design-health findings of the whole project (advisory by default).
  const findings = useMemo(() => runMakeability(project), [project]);
  const setSelection = useAppStore((s) => s.setSelection);
  const selectEntity = (id: string) => {
    const object = project.objects[id];
    if (object?.type === 'sketch') setActiveSketch(id);
    setSelection([id]);
  };
  const wireDiameterMm = evaluated.wireDiameter?.value ?? 0.8;
  // The weave whose contents are open — the "smart object" edit space.
  const weaveContents = useMemo(() => {
    if (!weaveContentsId) return null;
    const object = project.objects[weaveContentsId];
    return object?.type === 'weave' ? object : null;
  }, [project.objects, weaveContentsId]);
  /** The hand-made 3D edits of a weave. */
  const strandEditsOf = (weaveId: string) => {
    const object = project.objects[weaveId];
    return object?.type === 'weave' ? (object.overrides?.strandEdits ?? []) : [];
  };
  /** The instance gizmo was released: the panel moves and turns as one object. */
  const placeWeave = (weaveId: string, positionMm: Vec3, rotationDeg: Vec3) => {
    dispatchCommand({
      type: 'weave.setPlacement',
      projectId: project.id,
      weaveId,
      positionMm,
      rotationDeg,
      at: new Date().toISOString()
    } as never);
  };
  /** A whole strand was dragged: the edit is the total move of the wire. */
  const moveStrandIn3d = (weaveId: string, strandKey: string, delta: Vec3) => {
    const existing = strandEditsOf(weaveId).find(
      (edit) => edit.kind === 'moveStrand' && edit.strandKey === strandKey
    );
    const current = existing && existing.kind === 'moveStrand' ? existing : undefined;
    dispatchCommand({
      type: 'weave.setOverride',
      projectId: project.id,
      weaveId,
      patch: {
        kind: 'moveStrand',
        strandKey,
        dxMm: (current?.dxMm ?? 0) + delta.x,
        dyMm: (current?.dyMm ?? 0) + delta.y,
        dzMm: (current?.dzMm ?? 0) + delta.z
      },
      at: new Date().toISOString()
    } as never);
  };
  /** One spot of a strand was pulled: the edit is the total pull of the wire. */
  const pullStrandIn3d = (weaveId: string, strandKey: string, t: number, delta: Vec3) => {
    const existing = strandEditsOf(weaveId).find(
      (edit) => edit.kind === 'pullStrand' && edit.strandKey === strandKey && Math.abs(edit.t - t) < 1e-3
    );
    const current = existing && existing.kind === 'pullStrand' ? existing : undefined;
    dispatchCommand({
      type: 'weave.setOverride',
      projectId: project.id,
      weaveId,
      patch: {
        kind: 'pullStrand',
        strandKey,
        t,
        dxMm: (current?.dxMm ?? 0) + delta.x,
        dyMm: (current?.dyMm ?? 0) + delta.y,
        dzMm: (current?.dzMm ?? 0) + delta.z,
        falloffMm: current?.falloffMm ?? 6
      },
      at: new Date().toISOString()
    } as never);
  };
  const materialBatch = useMemo(() => Object.values(project.materials)[0], [project.materials]);
  const calibrationSet = useMemo(() => Object.values(project.calibrations)[0], [project.calibrations]);
  const predictions = useMemo(() => {
    if (!selectedCurve) return null;
    const ctx = { batch: materialBatch, calibration: calibrationSet, diameterMm: materialBatch?.measuredDiameterMm ?? wireDiameterMm };
    try {
      return {
        cutLength: wireCutLengthPrediction(selectedCurve.lengthMm),
        bendRadius: minimumBendRadiusPrediction(ctx),
        mass: massPerMeterPrediction(ctx)
      };
    } catch {
      return null;
    }
  }, [selectedCurve, materialBatch, calibrationSet, wireDiameterMm]);

  useEffect(() => {
    void startApplicationWarmup();
  }, []);

  useEffect(() => {
    if (commandCountRef.current === doc.commands.length) return;
    commandCountRef.current = doc.commands.length;
    setSaveState('unsaved');
    const timer = window.setTimeout(() => setSaveState('saved'), 2100);
    return () => window.clearTimeout(timer);
  }, [doc.commands.length]);

  const saveDocument = () => {
    setSaveState('saving');
    try {
      saveNow();
      setSaveState('saved');
    } catch {
      setSaveState('error');
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return;
      if (e.key === '?') {
        e.preventDefault();
        setHelpPanel((current) =>
          current.open && current.tab === 'shortcuts' ? { ...current, open: false } : { open: true, tab: 'shortcuts' }
        );
      } else if (e.key === 'Escape') {
        setHelpPanel((current) => ({ ...current, open: false }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleGuideAction = (action: GuideAction) => {
    setHelpPanel((current) => ({ ...current, open: false }));
    if (action.target === 'dialog') {
      openDialog(action.request);
      return;
    }
    if (action.target === 'tool') {
      if (action.shape) setShapeKind(action.shape);
      setTool(action.shape ? 'shape' : action.tool === 'freehand' ? 'stroke' : action.tool);
      setLeftPanelOpen(true);
      setRightPanelOpen(true);
      return;
    }
    setLeftPanelOpen(true);
    setRightPanelOpen(true);
    if (action.area === 'weave') setRightArea('weave');
    else if (action.area === 'inspector') setRightArea('inspector');
    else setLeftArea(action.area === 'bench' ? 'bench' : action.area === 'library' ? 'library' : 'design');
  };

  const exportJson = () => {
    const blob = new Blob([exportCurrentDocumentJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/\s+/g, '-').toLowerCase()}.wireworks.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (file: File) => {
    importDocumentJson(await file.text());
  };

  const importSvg = async (file: File) => {
    try {
      const parsed = parseSvg(await file.text(), file.name.replace(/\.svg$/i, ''));
      if (parsed.curves.length === 0) {
        useAppStore.setState({ status: 'SVG import: no drawable geometry found' });
        return;
      }
      dispatchCommand({
        type: 'svg.import',
        projectId: project.id,
        name: parsed.name,
        curves: parsed.curves,
        idSeed: createId('svg'),
        at: new Date().toISOString()
      });
    } catch (error) {
      useAppStore.setState({ status: `SVG import failed: ${error instanceof Error ? error.message : String(error)}` });
    }
  };

  const pickShape = (kind: ShapeKind) => {
    setShapeKind(kind);
    setTool('shape');
  };

  // E27: place a reference image under the active sketch.
  const placeUnderlay = async (file: File) => {
    if (!activeSketchId) {
      useAppStore.setState({ status: 'Create or select a sketch before placing an underlay.' });
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const size = await imagePixelSize(dataUrl);
      dispatchCommand({
        type: 'sketch.setUnderlay',
        projectId: project.id,
        sketchId: activeSketchId,
        underlay: underlayRecordFor(dataUrl, size.width, size.height),
        at: new Date().toISOString()
      });
    } catch (error) {
      useAppStore.setState({ status: `Underlay failed: ${error instanceof Error ? error.message : String(error)}` });
    }
  };

  const updateUnderlay = (changes: Partial<UnderlayRecord>) => {
    if (!underlay || !activeSketchId) return;
    dispatchCommand({
      type: 'sketch.setUnderlay',
      projectId: project.id,
      sketchId: activeSketchId,
      underlay: { ...underlay, ...changes },
      at: new Date().toISOString()
    });
  };

  const removeUnderlay = () => {
    if (!activeSketchId) return;
    dispatchCommand({
      type: 'sketch.setUnderlay',
      projectId: project.id,
      sketchId: activeSketchId,
      underlay: null,
      at: new Date().toISOString()
    });
  };

  const downloadText = (fileName: string, text: string, type: string) => {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  // E28: the bench outputs. Every file gets its own manifest (invariant I11).
  const slug = project.name.replace(/\s+/g, '-').toLowerCase();
  const exportJigSheets = () => {
    const jigs = projectJigs(project);
    if (jigs.length === 0) {
      useAppStore.setState({ status: 'No jig to print. Use Create → Jig to generate one.' });
      return;
    }
    for (const jig of jigs) {
      const fileName = `${slug}-${jig.name.replace(/\s+/g, '-').toLowerCase()}-jig-sheet.svg`;
      downloadText(fileName, svgJigSheet(project, { jigId: jig.id }), 'image/svg+xml');
      dispatchCommand({
        type: 'export.add',
        projectId: project.id,
        manifest: createExportManifest('jig-sheet-1to1', fileName, project, {
          note: '1:1 jig sheet — check the verification bar against the print tolerance'
        }),
        at: new Date().toISOString()
      });
    }
    useAppStore.setState({ status: `Exported ${jigs.length} jig sheet(s)` });
  };

  const exportCutList = () => {
    const fileName = `${slug}-cut-list.html`;
    downloadText(fileName, cutListHtml(project), 'text/html');
    dispatchCommand({
      type: 'export.add',
      projectId: project.id,
      manifest: createExportManifest('cut-list', fileName, project, { note: 'Printable cut list per named section' }),
      at: new Date().toISOString()
    });
  };

  const exportAssemblyChecklist = () => {
    const fileName = `${slug}-assembly-checklist.html`;
    downloadText(fileName, assemblyChecklistHtml(project), 'text/html');
    dispatchCommand({
      type: 'export.add',
      projectId: project.id,
      manifest: createExportManifest('assembly-checklist', fileName, project, {
        note: 'Printable assembly checklist — the derived operation sequence'
      }),
      at: new Date().toISOString()
    });
  };

  const selectAll = () => {
    setSelection(selectAllWithGroups(curves, components, project));
  };

  const deleteSelection = () => {
    if (selectedCurveIds.length === 0) {
      useAppStore.setState({ status: 'Nothing selected to delete' });
      return;
    }
    const removedCurveIds = new Set<string>();
    const removedComponentIds = new Set<string>();
    for (const id of selectedCurveIds) {
      const object = project.objects[id];
      if (!object || !isGroupObject(object)) continue;
      const removals = groupMemberRemovals(project, object);
      for (const removal of removals.curveRemovals) {
        removedCurveIds.add(removal.curveId);
        dispatchCommand({ type: 'curve.remove', projectId: project.id, sketchId: removal.sketchId, curveId: removal.curveId, at: new Date().toISOString() } as never);
      }
      for (const componentId of removals.componentIds) {
        removedComponentIds.add(componentId);
        dispatchCommand({ type: 'component.remove', projectId: project.id, componentId, at: new Date().toISOString() } as never);
      }
      dispatchCommand({ type: 'group.delete', projectId: project.id, groupId: id, at: new Date().toISOString() } as never);
    }
    for (const curve of curves) {
      if (selectedCurveIds.includes(curve.id) && !removedCurveIds.has(curve.id)) {
        dispatchCommand({ type: 'curve.remove', projectId: project.id, sketchId: curve.sketchId, curveId: curve.id, at: new Date().toISOString() } as never);
      }
    }
    for (const component of components) {
      if (selectedCurveIds.includes(component.id) && !removedComponentIds.has(component.id)) {
        dispatchCommand({ type: 'component.remove', projectId: project.id, componentId: component.id, at: new Date().toISOString() } as never);
      }
    }
    setSelection([]);
    useAppStore.setState({ status: 'Deleted the selection' });
  };

  const panelContext = {
    project,
    curves,
    components,
    selectedIds: selectedCurveIds,
    dispatchCommand,
    findings,
    selectEntity,
    setSelection,
    underlay,
    openDialog
  };
  /** Renders one registered panel with the shared workspace context. */
  const renderPanel = (panel: { id: string; isVisible?: (context: typeof panelContext) => boolean; render: (context: typeof panelContext) => ReactNode }) => {
    if (panel.isVisible && !panel.isVisible(panelContext)) return null;
    const content = panel.render(panelContext);
    if (content === null || content === undefined || content === false) return null;
    return (
      <div className="panel-section" key={panel.id} data-panel-id={panel.id}>
        {content}
      </div>
    );
  };
  const sidebarPanels = panelsFor('sidebar');
  const inspectorPanels = panelsFor('inspector');
  const designPanels = sidebarPanels.filter((panel) => panel.id !== 'design-health' && panel.id !== 'library' && panel.id !== 'jig');
  const libraryPanels = sidebarPanels.filter((panel) => panel.id === 'library');
  const benchPanels = sidebarPanels.filter((panel) => panel.id === 'jig');
  // The inspector and the assistant each own a tab of the right panel; the
  // weave owns the third one, so the weaving controls are never buried under
  // the other inspector sections.
  const inspectorMainPanels = inspectorPanels.filter((panel) => panel.id !== 'assistant' && panel.id !== 'weave');
  const assistantPanel = inspectorPanels.find((panel) => panel.id === 'assistant');
  const weaveInspectorPanel = inspectorPanels.find((panel) => panel.id === 'weave');
  const rightAreas: { value: 'inspector' | 'weave' | 'assistant'; label: string }[] = [
    { value: 'inspector', label: 'Inspector' },
    ...(weaveInspectorPanel ? [{ value: 'weave' as const, label: 'Weave' }] : []),
    { value: 'assistant', label: 'Assistant' }
  ];

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand-block">
          <img className="brand-mark" src="./brand/koko-mark.png" alt="" aria-hidden="true" />
          <div className="brand-text">
            <span className="brand-name"><span className="brand-first">koko</span> wire works</span>
            <span className="brand-tag">Jewellery CAD</span>
          </div>
        </div>
        <div className="document-block">
          <span className="document-name" title={project.name}>{project.name}</span>
          <span
            className="preview-badge"
            data-release-label={selectedReleaseLabel}
            title="The persisted release label of the selected feature"
          >
            {selectedReleaseLabel}
          </span>
        </div>
        <div className="header-actions">
          <Menu label="File">
            <button onClick={() => openDialog({ kind: 'new-project' })}>New project…</button>
            <label className="row" style={{ margin: 0 }}>
              <span>Import project…</span>
              <input type="file" accept=".json,application/json" onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
            </label>
            <label className="row" style={{ margin: 0 }} title="Import an SVG file as a new sketch (1 unit = 1 mm, y flipped to world)">
              <span>Import SVG…</span>
              <input type="file" accept=".svg,image/svg+xml" onChange={(e) => e.target.files?.[0] && importSvg(e.target.files[0])} />
            </label>
            <div className="menu-separator" />
            <button onClick={() => openDialog({ kind: 'project-settings' })}>Project settings…</button>
            <button onClick={exportJson}>Export project JSON</button>
          </Menu>
          <Menu label="Edit">
            <button onClick={undo} disabled={doc.commands.length === 0}>Undo</button>
            <button onClick={redo} disabled={future.length === 0}>Redo</button>
            <div className="menu-separator" />
            <button onClick={cutSelection} disabled={selectedCurveIds.length === 0}>Cut</button>
            <button onClick={copySelection} disabled={selectedCurveIds.length === 0}>Copy</button>
            <button onClick={pasteClipboard}>Paste</button>
            <button onClick={duplicateSelection} disabled={selectedCurveIds.length === 0}>Duplicate</button>
            <button onClick={selectAll} disabled={curves.length === 0 && components.length === 0}>Select all</button>
            <button onClick={deleteSelection} disabled={selectedCurveIds.length === 0}>Delete</button>
            <div className="menu-separator" />
            <button onClick={() => openDialog({ kind: 'parameters' })}>Project parameters…</button>
          </Menu>
          <Menu label="Create" className="menu-wide">
            <button onClick={() => openDialog({ kind: 'sketch' })}>Sketch…</button>
            <div className="menu-separator" />
            <button onClick={() => openDialog({ kind: 'geometry', geometry: 'line' })}>Line…</button>
            <button onClick={() => openDialog({ kind: 'geometry', geometry: 'circle' })}>Circle…</button>
            <button onClick={() => openDialog({ kind: 'geometry', geometry: 'arc' })}>Arc…</button>
            <button onClick={() => openDialog({ kind: 'geometry', geometry: 'cubic' })}>Cubic curve…</button>
            <button onClick={() => openDialog({ kind: 'geometry', geometry: 'rect' })}>Rectangle…</button>
            <button onClick={() => openDialog({ kind: 'geometry', geometry: 'ellipse' })}>Ellipse…</button>
            <button onClick={() => openDialog({ kind: 'geometry', geometry: 'polygon' })}>Polygon…</button>
            <button onClick={() => openDialog({ kind: 'geometry', geometry: 'star' })}>Star…</button>
            <div className="menu-separator" />
            <button onClick={() => openDialog({ kind: 'product', product: 'ring', values: { jig: true } })}>Ring…</button>
            <button onClick={() => openDialog({ kind: 'product', product: 'pendant', values: { jig: false } })}>Pendant…</button>
            <button onClick={() => openDialog({ kind: 'product', product: 'cuff', values: { jig: true } })}>Cuff…</button>
            <button onClick={() => { setRightArea('weave'); setRightPanelOpen(true); openDialog({ kind: 'weave' }); }}>Weave…</button>
            <div className="menu-separator" />
            <button onClick={() => openDialog({ kind: 'component', component: 'stone' })}>Stone…</button>
            <button onClick={() => openDialog({ kind: 'component', component: 'bead' })}>Bead…</button>
            <button onClick={() => openDialog({ kind: 'component', component: 'resin' })}>Resin region…</button>
            <button onClick={() => openDialog({ kind: 'component', component: 'finding' })}>Finding…</button>
            <div className="menu-separator" />
            <button onClick={() => openDialog({ kind: 'strand' })}>Strand from active sketch…</button>
            <button onClick={() => openDialog({ kind: 'mirror-sketch' })}>Mirror active sketch…</button>
            <button onClick={() => openDialog({ kind: 'jig' })}>Jig…</button>
          </Menu>
          <Menu label="Bench">
            <button onClick={() => { setLeftArea('bench'); setLeftPanelOpen(true); }}>Open Bench</button>
            <div className="menu-separator" />
            <button onClick={() => openDialog({ kind: 'jig' })}>Generate jig…</button>
            <div className="menu-separator" />
            <button onClick={() => { setLeftArea('bench'); setLeftPanelOpen(true); setBenchAction('material'); }}>Material batch…</button>
            <button onClick={() => { setLeftArea('bench'); setLeftPanelOpen(true); setBenchAction('calibration'); }}>Calibration set…</button>
            <button onClick={() => { setLeftArea('bench'); setLeftPanelOpen(true); setBenchAction('fixture'); }}>Fixture…</button>
            <button onClick={() => { setLeftArea('bench'); setLeftPanelOpen(true); setBenchAction('measurement'); }}>Measurement…</button>
            <button onClick={() => { setLeftArea('bench'); setLeftPanelOpen(true); setBenchAction('specimen'); }}>Specimen…</button>
            <button onClick={() => { setLeftArea('bench'); setLeftPanelOpen(true); setBenchAction('result'); }}>Result…</button>
            <button onClick={() => { setLeftArea('bench'); setLeftPanelOpen(true); setBenchAction('release'); }}>Release…</button>
          </Menu>
          <span className="header-divider" aria-hidden="true" />
          <button className="compact-action" onClick={saveDocument} title="Save the document now">Save</button>
          <Menu label="Export" align="end" className="menu-wide">
            <button
              onClick={() => {
                const svg = svgDocumentForProject(project, { title: project.name });
                const blob = new Blob([svg], { type: 'image/svg+xml' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${project.name.replace(/\s+/g, '-').toLowerCase()}-1to1.svg`;
                a.click();
                URL.revokeObjectURL(url);
                dispatchCommand({ type: 'export.add', projectId: project.id, manifest: createExportManifest('svg', a.download, project), at: new Date().toISOString() });
              }}
            >
              Export SVG 1:1
            </button>
            <button
              onClick={exportJigSheets}
              title="Print the jig board 1:1: the outline, every drill coordinate, the numbered peg map and the operation summary"
            >
              Export jig sheet
            </button>
            <button onClick={exportCutList} title="The printable cut list: how much wire every named section needs">
              Export cut list
            </button>
            <button
              onClick={exportAssemblyChecklist}
              title="The printable assembly checklist: the order of the work and the tools"
            >
              Export checklist
            </button>
            <div className="menu-separator" />
            <button
              onClick={() => {
                const fileName = `${slug}-jig-schedule.csv`;
                downloadText(fileName, csvJigSchedule(project), 'text/csv');
                dispatchCommand({ type: 'export.add', projectId: project.id, manifest: createExportManifest('csv', fileName, project), at: new Date().toISOString() });
              }}
              title="The peg schedule as CSV — for machines and interchange, not for the bench"
            >
              Export peg CSV
            </button>
            <button
              onClick={() => {
                const fileName = `${project.name.replace(/\s+/g, '-').toLowerCase()}-weave-cut-list.csv`;
                downloadText(fileName, csvWeaveCutList(project), 'text/csv');
                dispatchCommand({ type: 'export.add', projectId: project.id, manifest: createExportManifest('csv', fileName, project), at: new Date().toISOString() });
              }}
              title="Cut list of every woven panel: wire diameter and length per strand"
            >
              Export weave cut list
            </button>
            <div className="menu-separator" />
            <button
              onClick={() => {
                const fileName = `${project.name.replace(/\s+/g, '-').toLowerCase()}.stl`;
                downloadText(fileName, stlAsciiFromProject(project, wireDiameterMm), 'model/stl');
                dispatchCommand({
                  type: 'export.add',
                  projectId: project.id,
                  manifest: createExportManifest('stl', fileName, project, { note: 'STL has no units; manifest records millimetres' }),
                  at: new Date().toISOString()
                });
              }}
            >
              Export STL
            </button>
            <button
              onClick={() => {
                const fileName = `${project.name.replace(/\s+/g, '-').toLowerCase()}.dxf`;
                downloadText(fileName, dxfFromProject(project), 'application/dxf');
                dispatchCommand({ type: 'export.add', projectId: project.id, manifest: createExportManifest('dxf', fileName, project), at: new Date().toISOString() });
              }}
            >
              Export DXF
            </button>
            <button
              onClick={async () => {
                const kernel = await createOccKernelIfAvailable();
                if (!kernel) {
                  useAppStore.setState({ status: 'STEP export needs the OCCT WASM kernel; native sweep still pending' });
                  return;
                }
                try {
                  const bytes = await jobManager.run('STEP AP242 export', (ctx) => stepAp242Bytes(kernel, project));
                  const fileName = `${project.name.replace(/\s+/g, '-').toLowerCase()}.step`;
                  const blob = new Blob([bytes as unknown as BlobPart], { type: 'model/step' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = fileName;
                  a.click();
                  URL.revokeObjectURL(url);
                  dispatchCommand({ type: 'export.add', projectId: project.id, manifest: createExportManifest('step-ap242', fileName, project), at: new Date().toISOString() });
                } catch (error) {
                  useAppStore.setState({ status: `STEP export failed: ${error instanceof Error ? error.message : String(error)}` });
                }
              }}
            >
              Export STEP AP242
            </button>
          </Menu>
          <button
            className="compact-action"
            onClick={() => {
              setRightArea('assistant');
              setRightPanelOpen(true);
              useAssistantStore.getState().toggleWide();
            }}
            title="Ask the bench assistant — it knows the app and the workshop"
          >
            Assistant
          </button>
          <button className="compact-action" onClick={() => openHelp('quick-start')} title="Open the embedded guide and manufacturing walkthrough">
            Guide
          </button>
        </div>
      </header>

      <div className={`workspace${leftPanelOpen ? '' : ' left-closed'}${rightPanelOpen ? '' : ' right-closed'}`}>
        {leftPanelOpen && (
        <aside className="sidebar">
          <div className="sidebar-health">
            {sidebarPanels.filter((panel) => panel.id === 'design-health').map(renderPanel)}
          </div>
          <div className="panel-tabs" role="tablist" aria-label="Workspace areas">
            {([
              ['design', 'Design'],
              ['library', 'Library'],
              ['bench', 'Bench']
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={leftArea === value}
                className={leftArea === value ? 'active' : ''}
                onClick={() => setLeftArea(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="sidebar-body">
            {leftArea === 'design' && (
              <>
                <div className="panel-stack">{designPanels.map(renderPanel)}</div>
                <section className="panel-section">
                  <h3>Parameters</h3>
                  {parameters.length === 0 && <p className="empty-note">No parameters yet. Open Edit → Project parameters… to add one.</p>}
                  {parameters.map((p) => {
                    const value = evaluated[p.name];
                    return (
                      <div key={p.id} className="row" title={value?.error}>
                        <span className="mono">{p.name}</span>
                        <span className="muted">=</span>
                        <span className="mono">{p.expression}</span>
                        <span className={value?.value === undefined ? 'error' : 'mono'} style={{ marginLeft: 'auto' }}>
                          {value?.value === undefined ? '?' : value.value}
                        </span>
                      </div>
                    );
                  })}
                </section>
                <section className="panel-section">
                  <h3>Sketches</h3>
                  {sketches.length === 0 && <p className="empty-note">No sketches yet. Use Create → Sketch… to start one.</p>}
                  {sketches.map((sketch) => (
                    <div key={sketch.id} className="tree-group">
                      <button
                        className={`tree-button ${sketch.id === activeSketchId ? 'active' : ''}`}
                        onClick={() => setActiveSketch(sketch.id)}
                      >
                        <span>{sketch.name}</span>
                        {sketch.id === activeSketchId && <span className="active-dot" aria-hidden="true">•</span>}
                      </button>
                      {sketch.curveIds.map((curveId) => (
                        <div
                          key={curveId}
                          className="row tree-row"
                          style={{ opacity: sketch.curves[curveId]?.visible === false ? 0.45 : 1 }}
                        >
                          <button
                            className={`tree-button entity ${selectedCurveIds.includes(curveId) ? 'selected' : ''}`}
                            onClick={(e) => {
                              setActiveSketch(sketch.id);
                              toggleCurveSelected(curveId, e.shiftKey);
                            }}
                          >
                            {sketch.curves[curveId]?.kind} {curveId.slice(-6)}
                          </button>
                          <button
                            className="tree-visibility"
                            title={sketch.curves[curveId]?.visible === false ? 'Show curve' : 'Hide curve'}
                            onClick={() => toggleCurveVisible(curveId)}
                          >
                            {sketch.curves[curveId]?.visible === false ? 'Show' : 'Hide'}
                          </button>
                        </div>
                      ))}
                    </div>
                  ))}
                </section>
                <section className="panel-section">
                  <h3>Components</h3>
                  {componentObjects.length === 0 && (
                    <p className="empty-note">
                      No stones, beads, resin or findings yet. Use Create → Stone, Bead, Resin region or Finding.
                    </p>
                  )}
                  {componentObjects.map((component) => (
                    <div key={component.id} className="row" style={{ opacity: component.visible === false ? 0.45 : 1 }}>
                      <button
                        className={`tree-button entity ${selectedCurveIds.includes(component.id) ? 'selected' : ''}`}
                        title={`${component.type}: ${component.name} (${component.id})`}
                        data-object-id={component.id}
                        onClick={(e) => toggleCurveSelected(component.id, e.shiftKey)}
                      >
                        {component.type} · {component.name}
                      </button>
                    </div>
                  ))}
                </section>
                <section className="panel-section">
                  <h3>Weaves</h3>
                  {weaveObjects.length === 0 && (
                    <p className="empty-note">
                      No woven panels yet. Open the <span className="mono">Weave</span> tab on the right to weave one.
                    </p>
                  )}
                  {weaveObjects.map((weave) => (
                    <div key={weave.id} className="row">
                      <button
                        className={`tree-button entity ${selectedWeaveId === weave.id ? 'selected' : ''}`}
                        title={`${weave.name} (${weave.id})`}
                        data-weave-id={weave.id}
                        onClick={() => {
                          setSelectedWeave(weave.id);
                          setRightArea('weave');
                        }}
                      >
                        weave · {weave.name}
                      </button>
                    </div>
                  ))}
                </section>
                <section className="panel-section">
                  <h3>Sections</h3>
                  {groups.length === 0 && (
                    <p className="empty-note">
                      No named sections yet. Group the wire paths of one section — the section is the unit of the cut list.
                    </p>
                  )}
                  {groups.map((group) => (
                    <div key={group.id} className="row" style={{ opacity: group.visible === false ? 0.45 : 1 }}>
                      <button
                        className={`tree-button entity ${selectedCurveIds.includes(group.id) ? 'selected' : ''}`}
                        title={`${group.name} (${group.id})`}
                        data-group-id={group.id}
                        onClick={(e) => toggleCurveSelected(group.id, e.shiftKey)}
                      >
                        {group.locked ? '🔒 ' : ''}{group.name} · {group.memberIds.length}
                      </button>
                    </div>
                  ))}
                </section>
              </>
            )}
            {leftArea === 'library' && <div className="panel-stack">{libraryPanels.map(renderPanel)}</div>}
            {leftArea === 'bench' && (
              <>
                <div className="panel-stack">{benchPanels.map(renderPanel)}</div>
                <BenchWorkspace action={benchAction ?? undefined} onActionHandled={() => setBenchAction(null)} />
                <section className="panel-section">
                  <h3>Jigs</h3>
                  {Object.keys(project.jigs).length === 0 && <p className="empty-note">No jigs yet. Use Create → Jig to generate one.</p>}
                  {Object.values(project.jigs).map((jig) => (
                    <div key={jig.id} className="row">
                      <span>{jig.name}</span>
                      <span className="mono muted" style={{ marginLeft: 'auto' }}>{jig.widthMm.toFixed(0)}×{jig.heightMm.toFixed(0)} mm · {jig.pegIds.length} pegs</span>
                    </div>
                  ))}
                </section>
                <section className="panel-section">
                  <h3>Jobs</h3>
                  {jobs.length === 0 && <p className="empty-note">No background jobs. Start a long export from the Export menu to see progress here.</p>}
                  {jobs.map((j) => (
                    <div key={j.id} className="row">
                      <span>{j.name}</span>
                      <span className="mono" style={{ color: j.status === 'failed' ? 'var(--danger)' : 'var(--muted)' }}>{j.status} {j.progress}%</span>
                    </div>
                  ))}
                </section>
              </>
            )}
          </div>
        </aside>
        )}

        <main className="viewport">
          <div className="canvas-tool-rail" aria-label="Drawing tools">
            {viewMode === '2d' && (
              <>
                <button
                  className={`tool-button ${tool === 'select' ? 'active' : ''}`}
                  title="Select (V)"
                  aria-label="Select tool"
                  onClick={() => setTool('select')}
                >
                  Select
                </button>
                <button
                  className={`tool-button ${tool === 'pen' ? 'active' : ''}`}
                  title="Pen (P)"
                  aria-label="Pen tool"
                  onClick={() => setTool('pen')}
                >
                  Pen
                </button>
                <button
                  className={`tool-button ${tool === 'stroke' ? 'active' : ''}`}
                  title="Freehand: drag a gesture, it becomes a smooth editable curve (F)"
                  aria-label="Freehand tool"
                  onClick={() => setTool('stroke')}
                >
                  Freehand
                </button>
                <Menu
                  label={tool === 'shape' ? `Shapes · ${shapeKind}` : 'Shapes'}
                  className="menu-tools"
                >
                  <button
                    className={tool === 'shape' && shapeKind === 'rect' ? 'active' : ''}
                    title="Rectangle: drag corner-to-corner (R)"
                    onClick={() => pickShape('rect')}
                  >
                    Rectangle
                  </button>
                  <button
                    className={tool === 'shape' && shapeKind === 'ellipse' ? 'active' : ''}
                    title="Ellipse: drag corner-to-corner (E)"
                    onClick={() => pickShape('ellipse')}
                  >
                    Ellipse
                  </button>
                  <button
                    className={tool === 'shape' && shapeKind === 'polygon' ? 'active' : ''}
                    title="Polygon (hexagon): click centre, drag for radius (N)"
                    onClick={() => pickShape('polygon')}
                  >
                    Polygon
                  </button>
                  <button
                    className={tool === 'shape' && shapeKind === 'star' ? 'active' : ''}
                    title="Star (5-point): click centre, drag for radius (S)"
                    onClick={() => pickShape('star')}
                  >
                    Star
                  </button>
                </Menu>
                <button
                  className={`tool-button ${tool === 'knife' ? 'active' : ''}`}
                  title="Knife: click a curve to split it at that point (K)"
                  aria-label="Knife tool"
                  onClick={() => setTool('knife')}
                >
                  Knife
                </button>
                <button
                  className={`tool-button ${tool === 'pan' ? 'active' : ''}`}
                  title="Pan (H or Space)"
                  aria-label="Pan tool"
                  onClick={() => setTool('pan')}
                >
                  Pan
                </button>
              </>
            )}
          </div>
          <div className="viewport-tools">
            <button
              className={leftPanelOpen ? 'active' : ''}
              onClick={() => setLeftPanelOpen(!leftPanelOpen)}
              title={leftPanelOpen ? 'Hide the design panel' : 'Show the design panel'}
              aria-label={leftPanelOpen ? 'Hide design panel' : 'Show design panel'}
            >
              {leftPanelOpen ? '‹' : '›'}
            </button>
            <button
              className={rightPanelOpen ? 'active' : ''}
              onClick={() => setRightPanelOpen(!rightPanelOpen)}
              title={rightPanelOpen ? 'Hide the inspector panel' : 'Show the inspector panel'}
              aria-label={rightPanelOpen ? 'Hide inspector panel' : 'Show inspector panel'}
            >
              {rightPanelOpen ? '›' : '‹'}
            </button>
            <span className="toolbar-separator" aria-hidden="true" />
            <button className={viewMode === '2d' ? 'active' : ''} onClick={() => setViewMode('2d')}>2D</button>
            <button className={viewMode === '3d' ? 'active' : ''} onClick={() => setViewMode('3d')}>3D</button>
            {viewMode === '2d' && (
              <>
                <span className="toolbar-separator" aria-hidden="true" />
                <button onClick={() => zoomCenterBy(1 / 1.25)} title="Zoom out" aria-label="Zoom out">−</button>
                <span className="zoom-label">{Math.round(view.scale * 100)}%</span>
                <button onClick={() => zoomCenterBy(1.25)} title="Zoom in" aria-label="Zoom in">+</button>
                <button
                  title="Fit to curves"
                  onClick={() => {
                    const bounds = boundsOfCurves(curves);
                    if (bounds) fitViewTo(bounds);
                    else setView(DEFAULT_VIEW);
                  }}
                >
                  Fit
                </button>
                <Menu label="Options" align="end">
                  <button className={snapEnabled ? 'active' : ''} title="Snap to endpoints, midpoints, centres, grid and guides (G)" onClick={toggleSnap}>
                    Snap
                  </button>
                  <button
                    className={guidePlacement === 'v' ? 'active' : ''}
                    title="Place vertical guide: click on canvas; right-click a guide to remove"
                    onClick={() => setGuidePlacement(guidePlacement === 'v' ? null : 'v')}
                  >
                    Vertical guide
                  </button>
                  <button
                    className={guidePlacement === 'h' ? 'active' : ''}
                    title="Place horizontal guide: click on canvas; right-click a guide to remove"
                    onClick={() => setGuidePlacement(guidePlacement === 'h' ? null : 'h')}
                  >
                    Horizontal guide
                  </button>
                  {guides.length > 0 && (
                    <button title="Clear all guides" onClick={clearGuides}>
                      Clear guides ×{guides.length}
                    </button>
                  )}
                </Menu>
                <Menu label={underlay ? 'Reference ·' : 'Reference'} align="end">
                  <label className="row menu-field" title="Place a reference image (a photo or a drawing) under the sketch">
                    <span>Picture</span>
                    <input
                      type="file"
                      accept="image/*"
                      data-testid="underlay-file"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void placeUnderlay(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {underlay && (
                    <>
                      <label className="row menu-field" title="Millimetres per pixel of the picture">
                        <span>mm/px</span>
                        <input
                          className="mono"
                          aria-label="Underlay millimetres per pixel"
                          data-testid="underlay-scale"
                          value={String(underlay.mmPerPx)}
                          onChange={(e) => {
                            const value = Number(e.target.value);
                            if (Number.isFinite(value) && value > 0) updateUnderlay({ mmPerPx: value });
                          }}
                        />
                      </label>
                      <label className="row menu-field" title="How strongly the picture shows through">
                        <span>Opacity</span>
                        <input
                          className="mono"
                          aria-label="Underlay opacity"
                          data-testid="underlay-opacity"
                          value={String(underlay.opacity)}
                          onChange={(e) => {
                            const value = Number(e.target.value);
                            if (Number.isFinite(value) && value >= 0 && value <= 1) updateUnderlay({ opacity: value });
                          }}
                        />
                      </label>
                      <div className="menu-meta mono">
                        {underlaySizeMm(underlay).widthMm.toFixed(0)}×{underlaySizeMm(underlay).heightMm.toFixed(0)} mm
                      </div>
                      <button
                        className={underlay.locked ? 'active' : ''}
                        title="Lock the picture so it stays a fixed reference"
                        data-testid="underlay-lock"
                        onClick={() => updateUnderlay({ locked: !underlay.locked })}
                      >
                        {underlay.locked ? 'Locked' : 'Lock'}
                      </button>
                      <button title="Take the reference picture away" data-testid="underlay-remove" onClick={removeUnderlay}>
                        Remove reference
                      </button>
                    </>
                  )}
                </Menu>
              </>
            )}
            {viewMode === '3d' && (
              <>
                <span className="toolbar-separator" aria-hidden="true" />
                {VIEW_PRESETS.map((p) => (
                  <button key={p.id} className={viewPreset === p.id ? 'active' : ''} title={p.title} onClick={() => setViewPreset(p.id)}>
                    {p.label}
                  </button>
                ))}
                {!weaveContentsId && (
                  <>
                    <button
                      className={gizmoMode === 'translate' ? 'active' : ''}
                      title="Move the selected woven panel as one object"
                      onClick={() => setGizmoMode('translate')}
                    >
                      Move
                    </button>
                    <button
                      className={gizmoMode === 'rotate' ? 'active' : ''}
                      title="Turn the selected woven panel around its centre"
                      onClick={() => setGizmoMode('rotate')}
                    >
                      Turn
                    </button>
                  </>
                )}
                {weaveContentsId && (
                  <button title="Leave the contents of the panel" onClick={closeWeaveContents}>
                    Exit contents
                  </button>
                )}
              </>
            )}
            <span className="toolbar-separator" aria-hidden="true" />
            <button title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" onClick={() => openHelp('shortcuts')}>?</button>
          </div>          {viewMode === '2d' ? (
            <SketchView
              curves={curves}
              components={components}
              weaves={weaves}
              findings={findings}
              underlay={underlay}
              onOpenGuide={() => openHelp('quick-start')}
            />
          ) : (
            <div className="viewport-3d">
              <React.Suspense fallback={<div className="placeholder">Loading 3D viewport…</div>}>
                <Viewport3D
                  curves={curves}
                  weaves={weaves}
                  wireDiameterMm={wireDiameterMm}
                  selectedCurveId={primaryCurveId}
                  viewPreset={viewPreset}
                  contentsWeaveId={weaveContentsId}
                  selectedStrandId={selectedStrandId}
                  selectedWeaveId={selectedWeaveId}
                  gizmoMode={gizmoMode}
                  onSelectCurve={(id, additive) => toggleCurveSelected(id, additive)}
                  onMissSelection={() => useAppStore.getState().clearSelection()}
                  onSelectWeave={(id) => {
                    setSelectedWeave(id);
                    // Picking a woven panel opens its controls — unless the
                    // maker is busy with the assistant.
                    if (id && rightArea !== 'assistant') setRightArea('weave');
                  }}
                  onSelectStrand={(_weaveId, strandId) => setSelectedStrand(strandId)}
                  onPlaceWeave={placeWeave}
                  onMoveStrand={moveStrandIn3d}
                  onPullStrand={pullStrandIn3d}
                />
              </React.Suspense>
              {weaveContentsId && (
                <div className="plane-badge">
                  Editing the contents of {weaveContents?.name ?? 'the panel'} — double-click a wire to select it, drag the
                  gizmo to move it, grab a yellow handle to pull it
                </div>
              )}
            </div>
          )}
        </main>

        {rightPanelOpen && (
        <aside className="inspector">
          <div className="panel-tabs" role="tablist" aria-label="Inspector areas">
            {rightAreas.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={rightArea === value}
                className={rightArea === value ? 'active' : ''}
                onClick={() => {
                  if (value === 'inspector' && useAssistantStore.getState().wide) useAssistantStore.getState().toggleWide();
                  setRightArea(value);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {rightArea === 'assistant' ? (
            <div className="inspector-body assistant-host">{assistantPanel ? renderPanel(assistantPanel) : null}</div>
          ) : rightArea === 'weave' ? (
            <div className="inspector-body weave-host">{weaveInspectorPanel ? renderPanel(weaveInspectorPanel) : null}</div>
          ) : (
            <div className="inspector-body">
              <section className="panel-section">
                <h3>Project</h3>
                <div className="row"><label>Name</label><span>{project.name}</span></div>
                <div className="row"><label>Units</label><span>{project.units.length} / {project.units.angle}</span></div>
              </section>
              <section className="panel-section">
                <h3>Selection{selectedCurveIds.length > 0 ? ` (${selectedCurveIds.length})` : ''}</h3>
                <div className="row"><label>Wire Ø</label><span>{formatLengthMm(wireDiameterMm)}</span></div>
                {selectedCurve ? (
                  <CurveInspector curve={selectedCurve} />
                ) : (
                  <p className="empty-note">
                    Click a curve or a component in the tree or canvas — shift-click or marquee to multi-select.
                  </p>
                )}
              </section>
              <div className="panel-stack">{inspectorMainPanels.map(renderPanel)}</div>
              <ArrangePanel curves={curves} components={components} />
              {selectedCurveIds.length > 0 && (
                <section className="panel-section">
                  <button
                    className="wide-action"
                    title="Copy the selected curves into a new sketch and wrap it as a strand feature"
                    onClick={() => makeStrandFromSelection(dispatchCommand, project.id, curves.filter((c) => selectedCurveIds.includes(c.id)), 'Selection')}
                  >
                    Make strand from {selectedCurveIds.length} selected
                  </button>
                </section>
              )}
              <section className="panel-section">
                <h3>Wire predictions</h3>
                {predictions ? (
                  <>
                    <div className="row"><label>Cut length</label><span>{formatLengthMm(predictions.cutLength.value)} <em>({predictions.cutLength.confidence})</em></span></div>
                    <div className="row"><label>Min bend R</label><span>{formatLengthMm(predictions.bendRadius.value)} <em>({predictions.bendRadius.confidence})</em></span></div>
                    <div className="row"><label>Mass</label><span>{predictions.mass.value.toFixed(3)} g/m <em>({predictions.mass.confidence})</em></span></div>
                    {requiresPhysicalTest(predictions.bendRadius.confidence) || requiresPhysicalTest(predictions.mass.confidence) ? (
                      <div className="warn">Outside measured data: run a physical test piece before fabrication.</div>
                    ) : (
                      <div className="muted">Inside calibration coverage; still label Preview until a physical part agrees.</div>
                    )}
                  </>
                ) : (
                  <p className="empty-note">Select a curve to predict cut length, bend radius and mass.</p>
                )}
                <div className="row"><label>Batch</label><span className="mono">{materialBatch ? `${materialBatch.productName} ${materialBatch.lot}` : 'none'}</span></div>
                <div className="row"><label>Calibration</label><span className="mono">{calibrationSet ? `${calibrationSet.materialFamily} ${calibrationSet.diameterRangeMm.min}–${calibrationSet.diameterRangeMm.max} mm` : 'none'}</span></div>
              </section>
              <section className="panel-section">
                <h3>Tolerances</h3>
                <div className="row"><label>Modelling</label><span>{formatLengthMm(project.tolerances.modellingMm)}</span></div>
                <div className="row"><label>Fabrication</label><span>{formatLengthMm(project.tolerances.fabricationMm)}</span></div>
                <div className="row"><label>Print scale</label><span>{project.tolerances.printScaleMmPer100Mm} mm / 100 mm</span></div>
              </section>
              <section className="panel-section policy-note">
                <h3>Confidence policy</h3>
                <div>Sketches and derived lengths are <strong>Preview</strong> until a material batch and calibration support them.</div>
                <div className="warn">ManufacturingValidated requires measured material evidence and physical agreement.</div>
              </section>
            </div>
          )}
        </aside>
        )}
        <div id="workspace-overlay-host" className="workspace-overlay-host" />
      </div>

      <div className="statusbar">
        <span className="footer-status status-message" data-severity={statusSeverity(status)} role="status" aria-live="polite">
          {status}
        </span>
        <div className="spacer" />
        <DesktopUpdateStatus />
        <span className="save-status" data-state={saveState}>
          {saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : saveState === 'unsaved' ? 'Unsaved changes' : 'Save failed'}
        </span>
        <span className="autosave-status" data-save-state={saveState}>
          {saveState === 'saved' ? 'Autosave on' : saveState === 'saving' ? 'Autosaving…' : saveState === 'unsaved' ? 'Autosave pending' : 'Autosave failed'}
        </span>
        <span>changes: {doc.commands.length}</span>
      </div>

      {dialog && <WorkspaceDialogs request={dialog} onClose={closeDialog} />}
      {helpPanel.open && <HelpPanel initialTab={helpPanel.tab} onClose={() => setHelpPanel((current) => ({ ...current, open: false }))} onGuideAction={handleGuideAction} />}
    </div>
  );
}
