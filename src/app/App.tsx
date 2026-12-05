import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { groupObjects, isEntityHidden, isGroupObject } from '../domain/groups';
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
import type { SketchObject } from '../domain/objects';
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

export function App() {
  const {
    doc,
    future,
    status,
    jobs,
    activeSketchId,
    runCommandLine,
    dispatchCommand,
    setActiveSketch,
    undo,
    redo,
    newDocument,
    saveNow
  } = useAppStore();
  const [commandText, setCommandText] = useState('');
  const commandInputRef = useRef<HTMLInputElement>(null);
  const [helpPanel, setHelpPanel] = useState<{ open: boolean; tab: HelpTabId }>({ open: false, tab: 'quick-start' });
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
    createOccKernelIfAvailable().then((kernel) => {
      logger.info('OpenCASCADE WASM spike', { available: kernel !== null });
    });
  }, []);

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

  const submitCommand = () => {
    if (runCommandLine(commandText)) setCommandText('');
  };

  const loadGuideExample = (command: string) => {
    setCommandText(command);
    setHelpPanel({ open: false, tab: 'quick-start' });
    useAppStore.setState({ status: 'Guide example loaded — review it, then press Run' });
    requestAnimationFrame(() => commandInputRef.current?.focus());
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
      useAppStore.setState({ status: 'Place an underlay in a sketch — run: sketch <name>' });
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
      useAppStore.setState({ status: 'No jig to print — run: jig v2' });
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
    useAppStore.setState({ status: `OK: ${jigs.length} jig sheet(s) exported` });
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

  return (
    <div className="app">
      <div className="toolbar">
        <strong>Wire Works CAD</strong>
        <button onClick={() => newDocument()}>New</button>
        <button onClick={undo} disabled={doc.commands.length === 0}>Undo</button>
        <button onClick={redo} disabled={future.length === 0}>Redo</button>
        <button onClick={saveNow}>Save</button>
        <button onClick={exportJson}>Export JSON</button>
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
        <button
          onClick={exportCutList}
          title="The printable cut list: how much wire every named section needs"
        >
          Export cut list
        </button>
        <button
          onClick={exportAssemblyChecklist}
          title="The printable assembly checklist: the order of the work and the tools"
        >
          Export checklist
        </button>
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
        <span style={{ color: 'var(--muted)' }}>Quick:</span>
        <button onClick={() => runCommandLine(`ring finger=17 wire=${wireDiameterMm} jig=true${materialBatch ? ` material=${materialBatch.id}` : ''}`)}>Ring</button>
        <button onClick={() => runCommandLine(`pendant width=30 height=40 bail=6 corner=5 wire=${wireDiameterMm}${materialBatch ? ` material=${materialBatch.id}` : ''}`)}>Pendant</button>
        <button onClick={() => runCommandLine(`cuff wrist=60 wire=${wireDiameterMm} gapDeg=45 jig=true${materialBatch ? ` material=${materialBatch.id}` : ''}`)}>Cuff</button>
        <button onClick={() => runCommandLine(`weave width=40 height=30 warp=8 weft=6 wire=${wireDiameterMm} base=1 weaveWire=0.8 pattern=twill2 name="Cuff weave"`)}>Weave</button>
        <label className="row" style={{ margin: 0 }}>
          <span style={{ color: 'var(--muted)' }}>Import</span>
          <input type="file" accept=".json,application/json" onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
        </label>
        <label className="row" style={{ margin: 0 }} title="Import an SVG file as a new sketch (1 unit = 1 mm, y flipped to world)">
          <span style={{ color: 'var(--muted)' }}>SVG</span>
          <input type="file" accept=".svg,image/svg+xml" onChange={(e) => e.target.files?.[0] && importSvg(e.target.files[0])} />
        </label>
        <div className="spacer" />
        <span className="mono">{project.id}</span>
      </div>

      <div className="commandbar">
        <span style={{ color: 'var(--muted)' }}>:</span>
        <input
          ref={commandInputRef}
          className="mono"
          style={{ flex: 1 }}
          value={commandText}
          placeholder="sketch Earring · circle 0 0 12 · arc 0 0 8 0 90 · line -5 0 5 0 · shape rect 0 0 20 30 · param wireDiameter = 0.8"
          onChange={(e) => setCommandText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submitCommand()}
        />
        <button onClick={submitCommand}>Run</button>
      </div>

      <div className="workspace">
        <aside className="sidebar">
          {panelsFor('sidebar').map((panel) => {
            const panelContext = {
              project,
              curves,
              components,
              selectedIds: selectedCurveIds,
              dispatchCommand,
              findings,
              selectEntity,
              setSelection,
              underlay
            };
            if (panel.isVisible && !panel.isVisible(panelContext)) return null;
            const content = panel.render(panelContext);
            if (content === null || content === undefined || content === false) return null;
            return (
              <div className="panel-section" key={panel.id} data-panel-id={panel.id}>
                {content}
              </div>
            );
          })}
          <h3>Feature tree</h3>
          <div className="panel-section">
            <div className="row"><strong>{project.name}</strong></div>
            {parameters.length === 0 && <div style={{ color: 'var(--muted)' }}>No parameters yet.</div>}
            {parameters.map((p) => {
              const value = evaluated[p.name];
              return (
                <div key={p.id} className="row" title={value?.error}>
                  <span className="mono">{p.name}</span>
                  <span style={{ color: 'var(--muted)' }}>=</span>
                  <span className="mono">{p.expression}</span>
                  <span className={value?.value === undefined ? 'error' : 'mono'} style={{ marginLeft: 'auto' }}>
                    {value?.value === undefined ? '?' : value.value}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="panel-section">
            <h3>Sketches</h3>
            {sketches.length === 0 && <div style={{ color: 'var(--muted)' }}>No sketches yet.</div>}
            {sketches.map((sketch) => (
              <div key={sketch.id}>
                <button
                  style={{ width: '100%', textAlign: 'left', marginBottom: 4, borderColor: sketch.id === activeSketchId ? 'var(--accent)' : undefined }}
                  onClick={() => setActiveSketch(sketch.id)}
                >
                  {sketch.name} {sketch.id === activeSketchId ? '•' : ''}
                </button>
                {sketch.curveIds.map((curveId) => (
                  <div key={curveId} className="row" style={{ paddingLeft: 10, opacity: sketch.curves[curveId]?.visible === false ? 0.45 : 1 }}>
                    <button
                      className="mono"
                      style={{ flex: 1, textAlign: 'left', borderColor: selectedCurveIds.includes(curveId) ? '#ffd166' : undefined }}
                      onClick={(e) => {
                        setActiveSketch(sketch.id);
                        toggleCurveSelected(curveId, e.shiftKey);
                      }}
                    >
                      {sketch.curves[curveId]?.kind} {curveId.slice(-6)}
                    </button>
                    <button
                      title={sketch.curves[curveId]?.visible === false ? 'Show curve' : 'Hide curve'}
                      style={{ width: 34, padding: '2px 0' }}
                      onClick={() => toggleCurveVisible(curveId)}
                    >
                      {sketch.curves[curveId]?.visible === false ? 'Show' : 'Hide'}
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="panel-section">
            <h3>Components</h3>
            {componentObjects.length === 0 && (
              <div style={{ color: 'var(--muted)' }}>
                No stones, beads, resin or findings yet. Run: <span className="mono">stone add 8 6 3</span>
              </div>
            )}
            {componentObjects.map((component) => (
              <div key={component.id} className="row" style={{ opacity: component.visible === false ? 0.45 : 1 }}>
                <button
                  className="mono"
                  style={{ flex: 1, textAlign: 'left', borderColor: selectedCurveIds.includes(component.id) ? '#ffd166' : undefined }}
                  title={`${component.type}: ${component.name} (${component.id})`}
                  data-object-id={component.id}
                  onClick={(e) => toggleCurveSelected(component.id, e.shiftKey)}
                >
                  {component.type} · {component.name}
                </button>
              </div>
            ))}
          </div>
          <div className="panel-section">
            <h3>Sections</h3>
            {groups.length === 0 && (
              <div style={{ color: 'var(--muted)' }}>
                No named sections yet. Group the wire paths of one section — the section is the unit of the cut list.
              </div>
            )}
            {groups.map((group) => (
              <div key={group.id} className="row" style={{ opacity: group.visible === false ? 0.45 : 1 }}>
                <button
                  className="mono"
                  style={{ flex: 1, textAlign: 'left', borderColor: selectedCurveIds.includes(group.id) ? '#ffd166' : undefined }}
                  title={`${group.name} (${group.id})`}
                  data-group-id={group.id}
                  onClick={(e) => toggleCurveSelected(group.id, e.shiftKey)}
                >
                  {group.locked ? '🔒 ' : ''}{group.name} · {group.memberIds.length}
                </button>
              </div>
            ))}
          </div>
          <div className="panel-section">
            <h3>Jigs</h3>
            {Object.keys(project.jigs).length === 0 && <div style={{ color: 'var(--muted)' }}>No jigs yet. Run: <span className="mono">jig</span></div>}
            {Object.values(project.jigs).map((jig) => (
              <div key={jig.id} className="row">
                <span>{jig.name}</span>
                <span className="mono" style={{ marginLeft: 'auto' }}>{jig.widthMm.toFixed(0)}×{jig.heightMm.toFixed(0)} mm · {jig.pegIds.length} pegs</span>
              </div>
            ))}
          </div>
          <div className="panel-section">
            <h3>Jobs</h3>
            {jobs.length === 0 && <div style={{ color: 'var(--muted)' }}>No background jobs.</div>}
            {jobs.map((j) => (
              <div key={j.id} className="row">
                <span>{j.name}</span>
                <span className="mono" style={{ color: j.status === 'failed' ? 'var(--danger)' : 'var(--muted)' }}>{j.status} {j.progress}%</span>
              </div>
            ))}
          </div>
        </aside>

        <main className="viewport">
          <div className="viewport-tools">
            {viewMode === '2d' && (
              <>
                <button className={tool === 'select' ? 'active' : ''} title="Select (V)" onClick={() => setTool('select')}>Select</button>
                <button className={tool === 'pen' ? 'active' : ''} title="Pen (P)" onClick={() => setTool('pen')}>Pen</button>
                <button
                  className={tool === 'stroke' ? 'active' : ''}
                  title="Freehand: drag a gesture, it becomes a smooth editable curve (F)"
                  onClick={() => setTool('stroke')}
                >
                  Freehand
                </button>
                <button className={tool === 'pan' ? 'active' : ''} title="Pan (H or Space)" onClick={() => setTool('pan')}>Pan</button>
                <button className={tool === 'knife' ? 'active' : ''} title="Knife: click a curve to split it at that point (K)" onClick={() => setTool('knife')}>Knife</button>
                <button className={tool === 'shape' && shapeKind === 'rect' ? 'active' : ''} title="Rectangle: drag corner-to-corner (R)" onClick={() => pickShape('rect')}>Rect</button>
                <button className={tool === 'shape' && shapeKind === 'ellipse' ? 'active' : ''} title="Ellipse: drag corner-to-corner (E)" onClick={() => pickShape('ellipse')}>Ellipse</button>
                <button className={tool === 'shape' && shapeKind === 'polygon' ? 'active' : ''} title="Polygon (hexagon): click centre, drag for radius (N)" onClick={() => pickShape('polygon')}>Poly</button>
                <button className={tool === 'shape' && shapeKind === 'star' ? 'active' : ''} title="Star (5-point): click centre, drag for radius (S)" onClick={() => pickShape('star')}>Star</button>
                <button className={snapEnabled ? 'active' : ''} title="Snap to endpoints, midpoints, centres, grid and guides (G)" onClick={toggleSnap}>Snap</button>
                <button className={guidePlacement === 'v' ? 'active' : ''} title="Place vertical guide: click on canvas; right-click a guide to remove" onClick={() => setGuidePlacement(guidePlacement === 'v' ? null : 'v')}>Guide V</button>
                <button className={guidePlacement === 'h' ? 'active' : ''} title="Place horizontal guide: click on canvas; right-click a guide to remove" onClick={() => setGuidePlacement(guidePlacement === 'h' ? null : 'h')}>Guide H</button>
                {guides.length > 0 && <button title="Clear all guides" onClick={clearGuides}>Guides ×{guides.length}</button>}
                <button onClick={() => zoomCenterBy(1 / 1.25)} title="Zoom out">−</button>
                <span className="zoom-label">{Math.round(view.scale * 100)}%</span>
                <button onClick={() => zoomCenterBy(1.25)} title="Zoom in">+</button>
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
                {/* E27: the reference image under the sketch, with its scale. */}
                <span className="toolbar-separator" />
                <label className="row" style={{ margin: 0 }} title="Place a reference image (a photo or a drawing) under the sketch">
                  <span style={{ color: 'var(--muted)' }}>Underlay</span>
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
                    <label className="row" style={{ margin: 0 }} title="Millimetres per pixel of the picture">
                      <span style={{ color: 'var(--muted)' }}>mm/px</span>
                      <input
                        className="mono"
                        style={{ width: 70 }}
                        aria-label="Underlay millimetres per pixel"
                        data-testid="underlay-scale"
                        value={String(underlay.mmPerPx)}
                        onChange={(e) => {
                          const value = Number(e.target.value);
                          if (Number.isFinite(value) && value > 0) updateUnderlay({ mmPerPx: value });
                        }}
                      />
                    </label>
                    <label className="row" style={{ margin: 0 }} title="How strongly the picture shows through">
                      <span style={{ color: 'var(--muted)' }}>Opacity</span>
                      <input
                        className="mono"
                        style={{ width: 60 }}
                        aria-label="Underlay opacity"
                        data-testid="underlay-opacity"
                        value={String(underlay.opacity)}
                        onChange={(e) => {
                          const value = Number(e.target.value);
                          if (Number.isFinite(value) && value >= 0 && value <= 1) updateUnderlay({ opacity: value });
                        }}
                      />
                    </label>
                    <span className="mono" style={{ color: 'var(--muted)' }}>
                      {underlaySizeMm(underlay).widthMm.toFixed(0)}×{underlaySizeMm(underlay).heightMm.toFixed(0)} mm
                    </span>
                    <button
                      className={underlay.locked ? 'active' : ''}
                      title="Lock the picture so it stays a fixed reference"
                      data-testid="underlay-lock"
                      onClick={() => updateUnderlay({ locked: !underlay.locked })}
                    >
                      {underlay.locked ? 'Locked' : 'Lock'}
                    </button>
                    <button title="Take the reference picture away" data-testid="underlay-remove" onClick={removeUnderlay}>
                      Underlay ×
                    </button>
                  </>
                )}
              </>
            )}
            {viewMode === '3d' && (
              <>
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
            <button className={viewMode === '2d' ? 'active' : ''} onClick={() => setViewMode('2d')}>2D</button>
            <button className={viewMode === '3d' ? 'active' : ''} onClick={() => setViewMode('3d')}>3D</button>
            <button title="Open the embedded guide and manufacturing walkthrough" onClick={() => openHelp('quick-start')}>Guide</button>
            <button title="Ask the bench assistant (MiniMax) — it knows the app and the workshop" onClick={() => useAssistantStore.getState().toggleWide()}>Assistant</button>
            <button title="Keyboard shortcuts (?)" onClick={() => openHelp('shortcuts')}>?</button>
          </div>
          {viewMode === '2d' ? (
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
                  onSelectWeave={(id) => setSelectedWeave(id)}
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

        <aside className="inspector">
          <h3>Project</h3>
          <div className="row"><label>Name</label><span>{project.name}</span></div>
          <div className="row"><label>Units</label><span>{project.units.length} / {project.units.angle}</span></div>
          <div className="panel-section">
            <h3>Selection{selectedCurveIds.length > 0 ? ` (${selectedCurveIds.length})` : ''}</h3>
            <div className="row"><label>Wire Ø</label><span>{formatLengthMm(wireDiameterMm)}</span></div>
            {selectedCurve ? (
              <CurveInspector curve={selectedCurve} />
            ) : (
              <div style={{ color: 'var(--muted)' }}>
                Click a curve or a component in the tree or canvas — shift-click or marquee to multi-select. Press <kbd>P</kbd> for the pen.
              </div>
            )}
          </div>
          {panelsFor('inspector').map((panel) => {
            const panelContext = {
              project,
              curves,
              components,
              selectedIds: selectedCurveIds,
              dispatchCommand,
              findings,
              selectEntity,
              setSelection,
              underlay
            };
            if (panel.isVisible && !panel.isVisible(panelContext)) return null;
            const content = panel.render(panelContext);
            if (content === null || content === undefined || content === false) return null;
            return (
              <div className="panel-section" key={panel.id} data-panel-id={panel.id}>
                {content}
              </div>
            );
          })}
          <ArrangePanel curves={curves} components={components} />
          {selectedCurveIds.length > 0 && (
            <div className="panel-section">
              <button
                style={{ width: '100%' }}
                title="Copy the selected curves into a new sketch and wrap it as a strand feature"
                onClick={() => makeStrandFromSelection(dispatchCommand, project.id, curves.filter((c) => selectedCurveIds.includes(c.id)), 'Selection')}
              >
                Make strand from {selectedCurveIds.length} selected
              </button>
            </div>
          )}
          <div className="panel-section">
            <h3>Wire predictions</h3>
            {predictions ? (
              <>
                <div className="row"><label>Cut length</label><span>{formatLengthMm(predictions.cutLength.value)} <em>({predictions.cutLength.confidence})</em></span></div>
                <div className="row"><label>Min bend R</label><span>{formatLengthMm(predictions.bendRadius.value)} <em>({predictions.bendRadius.confidence})</em></span></div>
                <div className="row"><label>Mass</label><span>{predictions.mass.value.toFixed(3)} g/m <em>({predictions.mass.confidence})</em></span></div>
                {requiresPhysicalTest(predictions.bendRadius.confidence) || requiresPhysicalTest(predictions.mass.confidence) ? (
                  <div className="warn">Outside measured data: run a physical test piece before fabrication.</div>
                ) : (
                  <div>Inside calibration coverage; still label Preview until a physical part agrees.</div>
                )}
              </>
            ) : (
              <div style={{ color: 'var(--muted)' }}>Select a curve to predict cut length, bend radius and mass.</div>
            )}
            <div className="row"><label>Batch</label><span className="mono">{materialBatch ? `${materialBatch.productName} ${materialBatch.lot}` : 'none'}</span></div>
            <div className="row"><label>Calibration</label><span className="mono">{calibrationSet ? `${calibrationSet.materialFamily} ${calibrationSet.diameterRangeMm.min}–${calibrationSet.diameterRangeMm.max} mm` : 'none'}</span></div>
          </div>
          <div className="panel-section">
            <h3>Tolerances</h3>
            <div className="row"><label>Modelling</label><span>{formatLengthMm(project.tolerances.modellingMm)}</span></div>
            <div className="row"><label>Fabrication</label><span>{formatLengthMm(project.tolerances.fabricationMm)}</span></div>
            <div className="row"><label>Print scale</label><span>{project.tolerances.printScaleMmPer100Mm} mm / 100 mm</span></div>
          </div>
          <div className="panel-section">
            <h3>Confidence policy</h3>
            <div>Sketches and derived lengths are <strong>Preview</strong> until a material batch and calibration support them.</div>
            <div className="warn">ManufacturingValidated requires measured material evidence and physical agreement.</div>
          </div>
        </aside>
      </div>

      <div className="statusbar">
        <span>{status}</span>
        <div className="spacer" />
        <DesktopUpdateStatus />
        <span>commands: {doc.commands.length}</span>
      </div>

      {helpPanel.open && <HelpPanel initialTab={helpPanel.tab} onClose={() => setHelpPanel((current) => ({ ...current, open: false }))} onLoadExample={loadGuideExample} />}
    </div>
  );
}
