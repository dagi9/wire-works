import React, { useEffect, useMemo, useRef, useState } from 'react';
import { boundsOfCurves, type RenderedCurve } from './sketchGeometry';
import { useAppStore } from './store';
import {
  gridStepMm,
  screenToWorld,
  viewBounds,
  zoomAt,
  type CanvasSize
} from './canvas/viewTransform';
import { pickCurve, pickComponent, rectFromDrag } from './canvas/hitTest';
import { applyMarqueeWithGroups, selectAllWithGroups } from './canvas/selection';
import type { RenderedComponent } from './componentRendering';
import type { RenderedWeave } from './weaveRendering';
import { findSnap, nearestOnCurve } from './canvas/snap';
import { shapePieces, type ShapeKind, type ShapeParams } from '../geometry/shapes';
import {
  handleOf,
  mirrorHandle,
  moveAnchor,
  segmentEndpoints,
  segmentFromAnchors,
  setHandle,
  pointsClose,
  type PenAnchor
} from '../geometry/curveEdit';
import { arcLengthMm, sampleCurve, type CurveSegment } from '../geometry/curves';
import { createId } from '../domain/ids';
import { groupMemberRemovals } from '../domain/groups';
import type { CheckFinding } from '../domain/makeability';
import { healthMarkers } from './healthMarkers';
import { sub2, type Vec2 } from '../math/vector';
import { stabilizeStroke } from './stroke/stabilizer';
import { fitSpline } from './stroke/fitSpline';
import type { UnderlayRecord } from '../domain/objects';
import { sampleOutline } from '../features/weave/engine/geometry/outline';
import { applyPlacementToPoints } from '../features/weave/engine/geometry/placement';

export interface SketchViewProps {
  curves: RenderedCurve[];
  /** Jewellery components (stones, beads, resin regions, findings) drawn under the wire. */
  components?: RenderedComponent[];
  /** Woven panels shown as a weaving draft; crossings can be flipped by hand. */
  weaves?: RenderedWeave[];
  /** E22 design-health findings; the offending entity is marked on the canvas. */
  findings?: CheckFinding[];
  /** E27: the reference image under the sketch, at a known scale. */
  underlay?: UnderlayRecord;
  /** Fixed canvas size in px (testing). When omitted, the wrapper is measured. */
  canvasSize?: CanvasSize;
  /** Opens the embedded quick-start guide from the empty state. */
  onOpenGuide?: () => void;
}

const HIT_PX = 7;

type DragState =
  | { kind: 'pan'; startScreen: Vec2; startView: { centerX: number; centerY: number; scale: number } }
  | { kind: 'marquee'; startScreen: Vec2; currentScreen: Vec2; additive: boolean }
  | {
      kind: 'anchor';
      anchorPoint: Vec2;
      startWorld: Vec2;
      edits: { curveId: string; end: 'start' | 'end'; base: CurveSegment }[];
    }
  | {
      kind: 'handle';
      curveId: string;
      which: 'start' | 'end';
      base: CurveSegment;
      anchor: Vec2;
      startWorld: Vec2;
    }
  | { kind: 'shape'; sketchId: string; startWorld: Vec2; currentWorld: Vec2 }
  | { kind: 'stroke'; sketchId: string; points: Vec2[] }
  | {
      kind: 'weaveCrossing';
      weaveId: string;
      pick: number;
      end: number;
      startWorld: Vec2;
      currentWorld: Vec2;
    }
  | {
      kind: 'weaveBase';
      weaveId: string;
      end: number;
      startYMm: number;
      currentWorld: Vec2;
    }
  | null;

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

/** The crossing of a weave under the pointer, if any. */
function pickWeaveCrossing(
  weaves: RenderedWeave[],
  world: Vec2,
  toleranceMm: number
): { weaveId: string; pick: number; end: number } | null {
  let best: { weaveId: string; pick: number; end: number; distance: number } | null = null;
  for (const weave of weaves) {
    for (const crossing of weave.crossings) {
      const distance = Math.hypot(crossing.xMm - world.x, crossing.yMm - world.y);
      if (distance > toleranceMm) continue;
      if (!best || distance < best.distance) {
        best = { weaveId: weave.id, pick: crossing.pickIndex, end: crossing.endIndex, distance };
      }
    }
  }
  return best ? { weaveId: best.weaveId, pick: best.pick, end: best.end } : null;
}

/** The station of a woven shape under the pointer, if any. */
function pickWeaveStation(
  weaves: RenderedWeave[],
  world: Vec2,
  toleranceMm: number
): { weaveId: string; station: number; enabled: boolean } | null {
  let best: { weaveId: string; station: number; enabled: boolean; distance: number } | null = null;
  for (const weave of weaves) {
    for (const station of weave.stations) {
      const distance = Math.hypot(station.point.x - world.x, station.point.y - world.y);
      if (distance > toleranceMm) continue;
      if (!best || distance < best.distance) {
        best = {
          weaveId: weave.id,
          station: station.index,
          enabled: station.enabled,
          distance
        };
      }
    }
  }
  return best ? { weaveId: best.weaveId, station: best.station, enabled: best.enabled } : null;
}

/** The base wire of a weave under the pointer, if any. */
function pickWeaveBaseWire(
  weaves: RenderedWeave[],
  world: Vec2,
  toleranceMm: number
): { weaveId: string; end: number; yMm: number } | null {
  let best: { weaveId: string; end: number; yMm: number; distance: number } | null = null;
  for (const weave of weaves) {
    for (const strand of weave.strands) {
      if (strand.role !== 'base') continue;
      for (let i = 0; i < strand.points.length - 1; i++) {
        const a = strand.points[i];
        const b = strand.points[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const lenSq = dx * dx + dy * dy;
        let t = lenSq === 0 ? 0 : ((world.x - a.x) * dx + (world.y - a.y) * dy) / lenSq;
        t = Math.max(0, Math.min(1, t));
        const px = a.x + dx * t;
        const py = a.y + dy * t;
        const distance = Math.hypot(px - world.x, py - world.y);
        if (distance > toleranceMm) continue;
        if (!best || distance < best.distance) {
          best = { weaveId: weave.id, end: strand.index, yMm: py, distance };
        }
      }
    }
  }
  return best ? { weaveId: best.weaveId, end: best.end, yMm: best.yMm } : null;
}

/** Drag rectangle/point → shape parameters. A tiny drag falls back to a default size. */
function shapeParamsForDrag(kind: ShapeKind, a: Vec2, b: Vec2): ShapeParams {
  switch (kind) {
    case 'rect': {
      const w = Math.abs(b.x - a.x);
      const h = Math.abs(b.y - a.y);
      return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, w: w < 0.5 ? 20 : w, h: h < 0.5 ? 20 : h };
    }
    case 'ellipse': {
      const rx = Math.abs(b.x - a.x) / 2;
      const ry = Math.abs(b.y - a.y) / 2;
      return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, rx: rx < 0.25 ? 10 : rx, ry: ry < 0.25 ? 10 : ry };
    }
    case 'polygon': {
      const r = dist(a, b);
      return { cx: a.x, cy: a.y, r: r < 0.5 ? 10 : r, sides: 6 };
    }
    case 'star': {
      const r = dist(a, b);
      const rOuter = r < 0.5 ? 10 : r;
      return { cx: a.x, cy: a.y, r: rOuter, rInner: rOuter / 2, points: 5 };
    }
  }
}

export function SketchView({
  curves,
  components = [],
  weaves = [],
  findings = [],
  underlay,
  canvasSize: fixedSize,
  onOpenGuide
}: SketchViewProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<DragState>(null);
  const [cursorWorld, setCursorWorld] = useState<Vec2 | null>(null);
  const [snapHint, setSnapHint] = useState<{ point: Vec2; kind: string } | null>(null);
  const [spacePan, setSpacePan] = useState(false);
  const [penAnchors, setPenAnchors] = useState<PenAnchor[]>([]);
  const [penPending, setPenPending] = useState<PenAnchor | null>(null);
  const [dragPreview, setDragPreview] = useState<Record<string, CurveSegment> | null>(null);
  const curvesRef = useRef(curves);
  curvesRef.current = curves;
  // E27: the trail of the freehand gesture lives in a ref, not in the state:
  // a fast gesture delivers its pointer moves before React re-renders.
  const strokeRef = useRef<{ sketchId: string; points: Vec2[] } | null>(null);

  const tool = useAppStore((s) => s.tool);
  const shapeKind = useAppStore((s) => s.shapeKind);
  const setShapeKind = useAppStore((s) => s.setShapeKind);
  const view = useAppStore((s) => s.view);
  const storeSize = useAppStore((s) => s.canvasSize);
  const canvas = fixedSize ?? storeSize;
  const selection = useAppStore((s) => s.selectedCurveIds);
  const setView = useAppStore((s) => s.setView);
  const setTool = useAppStore((s) => s.setTool);
  const setCanvasSize = useAppStore((s) => s.setCanvasSize);
  const toggleCurveSelected = useAppStore((s) => s.toggleEntitySelected);
  const setSelection = useAppStore((s) => s.setSelection);
  const clearSelection = useAppStore((s) => s.clearSelection);
  const fitViewTo = useAppStore((s) => s.fitViewTo);
  const projectId = useAppStore((s) => s.doc.project.id);
  const projectObjects = useAppStore((s) => s.doc.project.objects);
  const activeSketchId = useAppStore((s) => s.activeSketchId);
  const dispatchCommand = useAppStore((s) => s.dispatchCommand);
  const guides = useAppStore((s) => s.guides);
  const guidePlacement = useAppStore((s) => s.guidePlacement);
  const placeGuide = useAppStore((s) => s.placeGuide);
  const removeGuide = useAppStore((s) => s.removeGuide);
  const setGuidePlacement = useAppStore((s) => s.setGuidePlacement);
  const toggleSnap = useAppStore((s) => s.toggleSnap);
  const snapEnabled = useAppStore((s) => s.snapEnabled);
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const copySelection = useAppStore((s) => s.copySelection);
  const cutSelection = useAppStore((s) => s.cutSelection);
  const pasteClipboard = useAppStore((s) => s.pasteClipboard);
  const duplicateSelection = useAppStore((s) => s.duplicateSelection);

  // Abandon a pen chain when the tool changes.
  useEffect(() => {
    if (tool !== 'pen') {
      setPenAnchors([]);
      setPenPending(null);
    }
  }, [tool]);

  const displayCurves = useMemo(() => {
    if (!dragPreview) return curves;
    return curves.map((c) => {
      const seg = dragPreview[c.id];
      if (!seg) return c;
      const curve = { id: c.id, kind: seg.type, closed: c.closed, segment: seg } as const;
      const samples = seg.type === 'line' ? 2 : seg.type === 'arc' ? 48 : 96;
      return { ...c, points: sampleCurve(curve, samples), lengthMm: arcLengthMm(curve), segment: seg };
    });
  }, [curves, dragPreview]);

  const editTarget = useMemo(() => {
    if (tool !== 'select' || selection.length !== 1) return undefined;
    return curves.find((c) => c.id === selection[0]);
  }, [tool, selection, curves]);

  // E22: one marker per offending entity, drawn on the entity itself.
  const markers = useMemo(() => healthMarkers(findings), [findings]);

  const editSegment: CurveSegment | undefined = editTarget
    ? dragPreview?.[editTarget.id] ?? editTarget.segment
    : undefined;

  // Measure the wrapper (real browser); tests pass a fixed size.
  useEffect(() => {
    if (fixedSize) return;
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setCanvasSize({ width: r.width, height: r.height });
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [fixedSize, setCanvasSize]);

  // Auto-fit once when curves first appear.
  const didFitRef = useRef(false);
  useEffect(() => {
    if (didFitRef.current || curves.length === 0) return;
    const bounds = boundsOfCurves(curves);
    if (bounds) fitViewTo(bounds);
    didFitRef.current = true;
  }, [curves, fitViewTo]);

  const eventScreen = (e: { clientX: number; clientY: number }): Vec2 => {
    const svg = svgRef.current;
    const r = svg?.getBoundingClientRect();
    const left = r?.left ?? 0;
    const top = r?.top ?? 0;
    const w = r && r.width > 0 ? r.width : canvas.width;
    const h = r && r.height > 0 ? r.height : canvas.height;
    return {
      x: ((e.clientX - left) * canvas.width) / w,
      y: ((e.clientY - top) * canvas.height) / h
    };
  };

  const grid = gridStepMm(view.scale);
  const snapTol = () => 8 / view.scale;
  const applySnap = (world: Vec2): { point: Vec2; kind?: string } => {
    if (!snapEnabled) return { point: world };
    const hit = findSnap(world, { curves, gridStep: grid, guides, toleranceMm: snapTol(), grid: true });
    return hit ? { point: hit.point, kind: hit.kind } : { point: world };
  };

  const commitPenSegment = (sketchId: string, a: PenAnchor, b: PenAnchor) => {
    const segment = segmentFromAnchors(a, b);
    const curveId = createId('crv');
    const ok = dispatchCommand({
      type: 'curve.add',
      projectId,
      sketchId,
      curveId,
      kind: segment.type,
      closed: false,
      segment,
      at: new Date().toISOString()
    } as never);
    if (ok) setSelection([curveId]);
  };

  const panning = drag?.kind === 'pan';
  const cursor =
    panning || tool === 'pan' || spacePan
      ? panning
        ? 'grabbing'
        : 'grab'
      : guidePlacement
        ? 'crosshair'
        : tool === 'select'
          ? 'default'
          : 'crosshair';

  // Wheel zoom (non-passive so the page doesn't scroll).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const state = useAppStore.getState();
      const size = fixedSize ?? state.canvasSize;
      const rect = svg.getBoundingClientRect();
      const left = rect.left ?? 0;
      const top = rect.top ?? 0;
      const w = rect.width > 0 ? rect.width : size.width;
      const h = rect.height > 0 ? rect.height : size.height;
      const sx = ((e.clientX - left) * size.width) / w;
      const sy = ((e.clientY - top) * size.height) / h;
      const factor = Math.exp(-e.deltaY * 0.0015);
      state.setView(zoomAt(state.view, size, sx, sy, factor));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [fixedSize]);

  const deleteSelected = () => {
    const state = useAppStore.getState();
    const ids = state.selectedCurveIds;
    if (ids.length === 0) return;
    // E24: deleting a selected section removes the whole section — the members
    // leave the document with the grouping.
    for (const id of ids) {
      const object = state.doc.project.objects[id];
      if (object && object.type === 'group') {
        const removals = groupMemberRemovals(state.doc.project, object);
        for (const removal of removals.curveRemovals) {
          state.dispatchCommand({ type: 'curve.remove', projectId: state.doc.project.id, sketchId: removal.sketchId, curveId: removal.curveId, at: new Date().toISOString() } as never);
        }
        for (const componentId of removals.componentIds) {
          state.dispatchCommand({ type: 'component.remove', projectId: state.doc.project.id, componentId, at: new Date().toISOString() } as never);
        }
        state.dispatchCommand({ type: 'group.delete', projectId: state.doc.project.id, groupId: id, at: new Date().toISOString() } as never);
      }
    }
    const bySketch = new Map<string, string[]>();
    for (const c of curvesRef.current) {
      if (!ids.includes(c.id)) continue;
      const list = bySketch.get(c.sketchId) ?? [];
      list.push(c.id);
      bySketch.set(c.sketchId, list);
    }
    for (const [sketchId, list] of bySketch) {
      for (const curveId of list) {
        state.dispatchCommand({ type: 'curve.remove', projectId: state.doc.project.id, sketchId, curveId, at: new Date().toISOString() } as never);
      }
    }
    state.clearSelection();
  };

  // Global shortcuts: tool switch, escape/enter, select-all, delete, spacebar pan, snap toggle.
  useEffect(() => {
    const isEditable = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };
    const down = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePan(true);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelected();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const lkey = e.key.toLowerCase();
      if (mod && lkey === 'a') {
        e.preventDefault();
        setSelection(selectAllWithGroups(curvesRef.current, components, useAppStore.getState().doc.project));
        return;
      }
      if (mod && lkey === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if (mod && (lkey === 'y' || (lkey === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && lkey === 'c') {
        e.preventDefault();
        copySelection();
        return;
      }
      if (mod && lkey === 'x') {
        e.preventDefault();
        cutSelection();
        return;
      }
      if (mod && lkey === 'v') {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      if (mod && lkey === 'd') {
        e.preventDefault();
        duplicateSelection();
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        if (useAppStore.getState().guidePlacement) {
          useAppStore.getState().setGuidePlacement(null);
          return;
        }
        if (useAppStore.getState().tool === 'pen') {
          setPenAnchors([]);
          setPenPending(null);
          return;
        }
        setDrag(null);
        clearSelection();
        return;
      }
      if (key === 'enter') {
        if (useAppStore.getState().tool === 'pen') {
          setPenAnchors([]);
          setPenPending(null);
          e.preventDefault();
        }
        return;
      }
      switch (key) {
        case 'v': setTool('select'); break;
        case 'h': setTool('pan'); break;
        case 'p': setTool('pen'); break;
        case 'f': setTool('stroke'); break;
        case 'k': setTool('knife'); break;
        case 'r': setShapeKind('rect'); setTool('shape'); break;
        case 'e': setShapeKind('ellipse'); setTool('shape'); break;
        case 'n': setShapeKind('polygon'); setTool('shape'); break;
        case 's': setShapeKind('star'); setTool('shape'); break;
        case 'g': toggleSnap(); break;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePan(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setSelection, setTool, setShapeKind, clearSelection, toggleSnap, undo, redo, copySelection, cutSelection, pasteClipboard, duplicateSelection]);

  const dispatchSegmentEntries = (entries: { curveId: string; segment: CurveSegment }[]) => {
    const bySketch = new Map<string, { curveId: string; segment: CurveSegment }[]>();
    for (const entry of entries) {
      const owner = curvesRef.current.find((c) => c.id === entry.curveId);
      if (!owner) continue;
      const list = bySketch.get(owner.sketchId) ?? [];
      list.push(entry);
      bySketch.set(owner.sketchId, list);
    }
    const project = useAppStore.getState().doc.project.id;
    for (const [sketchId, segments] of bySketch) {
      dispatchCommand({ type: 'curve.setSegments', projectId: project, sketchId, segments, at: new Date().toISOString() } as never);
    }
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const screen = eventScreen(e);
    try {
      (e.target as Element).setPointerCapture?.(e.pointerId);
    } catch {
      // jsdom / older WebViews: pointer capture unavailable; drag still works via pointermove on the svg
    }
    const rawWorld = screenToWorld(view, canvas, screen.x, screen.y);
    // The freehand gesture follows the hand: it is not snapped to the grid.
    const snapped =
      snapEnabled && tool !== 'pan' && tool !== 'stroke' ? applySnapAt(rawWorld) : { point: rawWorld };
    const world = snapped.point;
    setSnapHint(snapped.kind ? { point: snapped.point, kind: snapped.kind } : null);

    if (guidePlacement) {
      placeGuide(guidePlacement, guidePlacement === 'v' ? rawWorld.x : rawWorld.y);
      return;
    }

    const wantsPan = e.button === 1 || tool === 'pan' || spacePan;
    if (wantsPan) {
      setDrag({ kind: 'pan', startScreen: screen, startView: view });
      return;
    }
    if (e.button !== 0) return;

    // ---- Pen tool ----
    if (tool === 'pen') {
      let sketchId = activeSketchId;
      if (!sketchId) {
        dispatchCommand({ type: 'sketch.add', projectId, name: 'Pen sketch', at: new Date().toISOString() } as never);
        sketchId = useAppStore.getState().activeSketchId;
        if (!sketchId) return;
      }
      const firstAnchor = penAnchors[0];
      if (firstAnchor && penAnchors.length >= 2 && dist(world, firstAnchor.p) <= HIT_PX / view.scale) {
        const last = penAnchors[penAnchors.length - 1];
        commitPenSegment(sketchId, last, { ...firstAnchor, hIn: firstAnchor.hIn });
        setPenAnchors([]);
        setPenPending(null);
        return;
      }
      setPenPending({ p: world, mirror: !e.altKey });
      return;
    }

    // ---- Freehand tool: a gesture that becomes a curve ----
    if (tool === 'stroke') {
      let sketchId = activeSketchId;
      if (!sketchId) {
        dispatchCommand({ type: 'sketch.add', projectId, name: 'Stroke sketch', at: new Date().toISOString() } as never);
        sketchId = useAppStore.getState().activeSketchId;
        if (!sketchId) return;
      }
      strokeRef.current = { sketchId, points: [world] };
      setDrag({ kind: 'stroke', sketchId, points: [world] });
      return;
    }

    // ---- Knife tool: split the clicked curve at the nearest point ----
    if (tool === 'knife') {
      const hit = pickCurve(curves, world, HIT_PX / view.scale);
      if (!hit) return;
      const near = nearestOnCurve(hit, world);
      if (near.t <= 1e-3 || near.t >= 1 - 1e-3) {
        useAppStore.setState({ status: 'Knife: click mid-curve, not at an endpoint' });
        return;
      }
      dispatchCommand({
        type: 'curve.split',
        projectId,
        sketchId: hit.sketchId,
        curveId: hit.id,
        t: near.t,
        at: new Date().toISOString()
      } as never);
      return;
    }

    // ---- Shape tool: press-drag-release places a parametric shape ----
    if (tool === 'shape') {
      let sketchId = activeSketchId;
      if (!sketchId) {
        dispatchCommand({ type: 'sketch.add', projectId, name: 'Shape sketch', at: new Date().toISOString() } as never);
        sketchId = useAppStore.getState().activeSketchId;
        if (!sketchId) return;
      }
      setDrag({ kind: 'shape', sketchId, startWorld: world, currentWorld: world });
      return;
    }

    // ---- Select + direct manipulation ----
    if (tool === 'select' && editTarget && editSegment && editTarget.kind !== 'arc') {
      const eps = HIT_PX / view.scale;
      if (editSegment.type === 'cubic') {
        for (const which of ['start', 'end'] as const) {
          const handle = handleOf(editSegment, which);
          if (handle && dist(world, handle) <= eps) {
            setDrag({
              kind: 'handle',
              curveId: editTarget.id,
              which,
              base: editSegment,
              anchor: which === 'start' ? editSegment.p0 : editSegment.p3,
              startWorld: world
            });
            return;
          }
        }
      }
      const [s, t] = segmentEndpoints(editSegment);
      for (const end of ['start', 'end'] as const) {
        const p = end === 'start' ? s : t;
        if (dist(world, p) <= eps) {
          const edits: { curveId: string; end: 'start' | 'end'; base: CurveSegment }[] = [];
          for (const c2 of curves) {
            if (c2.sketchId !== editTarget.sketchId || c2.kind === 'arc') continue;
            const seg = dragPreview?.[c2.id] ?? c2.segment;
            const [s2, t2] = segmentEndpoints(seg);
            if (pointsClose(s2, p, 1e-6)) edits.push({ curveId: c2.id, end: 'start', base: seg });
            else if (pointsClose(t2, p, 1e-6)) edits.push({ curveId: c2.id, end: 'end', base: seg });
          }
          if (edits.length > 0) {
            setDrag({ kind: 'anchor', anchorPoint: p, startWorld: world, edits });
            return;
          }
        }
      }
    }

    const hit = pickCurve(curves, world, HIT_PX / view.scale);
    if (hit) {
      toggleCurveSelected(hit.id, e.shiftKey);
      return;
    }
    const componentHit = pickComponent(components, world, HIT_PX / view.scale);
    if (componentHit) {
      toggleCurveSelected(componentHit.id, e.shiftKey);
      return;
    }
    const stationHit = pickWeaveStation(weaves, world, HIT_PX / view.scale);
    if (stationHit) {
      // A click on a station switches its weaving wire on or off.
      dispatchCommand({
        type: 'weave.setOverride',
        projectId,
        weaveId: stationHit.weaveId,
        patch: { kind: 'setStation', station: stationHit.station, enabled: !stationHit.enabled },
        at: new Date().toISOString()
      } as never);
      return;
    }
    const crossingHit = pickWeaveCrossing(weaves, world, HIT_PX / view.scale);
    if (crossingHit) {
      // Dragging a crossing moves it; a click without movement flips it.
      setDrag({
        kind: 'weaveCrossing',
        weaveId: crossingHit.weaveId,
        pick: crossingHit.pick,
        end: crossingHit.end,
        startWorld: world,
        currentWorld: world
      });
      return;
    }
    const baseHit = pickWeaveBaseWire(weaves, world, HIT_PX / view.scale);
    if (baseHit) {
      // Dragging a base wire moves it sideways.
      setDrag({
        kind: 'weaveBase',
        weaveId: baseHit.weaveId,
        end: baseHit.end,
        startYMm: baseHit.yMm,
        currentWorld: world
      });
      return;
    }
    setDrag({ kind: 'marquee', startScreen: screen, currentScreen: screen, additive: e.shiftKey });
  };

  const applySnapAt = (world: Vec2) => {
    const hit = findSnap(world, { curves, gridStep: grid, guides, toleranceMm: snapTol(), grid: true });
    return hit ? { point: hit.point, kind: hit.kind as string | undefined } : { point: world };
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const screen = eventScreen(e);
    const rawWorld = screenToWorld(view, canvas, screen.x, screen.y);
    const snapped =
      snapEnabled && tool !== 'stroke' ? applySnapAt(rawWorld) : { point: rawWorld };
    const world = snapped.point;
    setCursorWorld(rawWorld);
    setSnapHint(snapped.kind ? { point: world, kind: snapped.kind } : null);

    if (tool === 'pen' && penPending && (e.buttons & 1) === 1) {
      const next: PenAnchor = { ...penPending, hOut: world };
      if (next.mirror) next.hIn = { x: 2 * next.p.x - world.x, y: 2 * next.p.y - world.y };
      setPenPending(next);
      return;
    }
    if (strokeRef.current) {
      const points = strokeRef.current.points;
      const last = points[points.length - 1];
      // Only keep a new sample when the hand really moved.
      if (!last || Math.hypot(world.x - last.x, world.y - last.y) > 0.2 / view.scale) {
        strokeRef.current = { ...strokeRef.current, points: [...points, world] };
        setDrag({ kind: 'stroke', sketchId: strokeRef.current.sketchId, points: strokeRef.current.points });
      }
      return;
    }
    if (!drag) return;
    if (drag.kind === 'shape') {
      setDrag({ ...drag, currentWorld: world });
      return;
    }
    if (drag.kind === 'weaveCrossing') {
      setDrag({ ...drag, currentWorld: world });
      return;
    }
    if (drag.kind === 'weaveBase') {
      setDrag({ ...drag, currentWorld: world });
      return;
    }
    if (drag.kind === 'pan') {
      const dx = screen.x - drag.startScreen.x;
      const dy = screen.y - drag.startScreen.y;
      const dxMm = dx / drag.startView.scale;
      const dyMm = dy / drag.startView.scale;
      setView({
        ...drag.startView,
        centerX: drag.startView.centerX - dxMm,
        centerY: drag.startView.centerY + dyMm
      });
      return;
    }
    if (drag.kind === 'marquee') {
      setDrag({ ...drag, currentScreen: screen });
      return;
    }
    if (drag.kind === 'anchor') {
      const delta = sub2(world, drag.startWorld);
      const preview: Record<string, CurveSegment> = {};
      for (const item of drag.edits) {
        const moved = moveAnchor(item.base, item.end, delta);
        if (moved) preview[item.curveId] = moved;
      }
      setDragPreview(preview);
      return;
    }
    if (drag.kind === 'handle') {
      const preview: Record<string, CurveSegment> = {};
      const updated = setHandle(drag.base, drag.which, world);
      if (updated) preview[drag.curveId] = updated;
      if (!e.altKey && drag.base.type === 'cubic') {
        const partnerWhich = drag.which === 'start' ? 'end' : 'start';
        for (const c of curves) {
          if (c.id === drag.curveId || c.kind !== 'cubic') continue;
          if (editTarget && c.sketchId !== editTarget.sketchId) continue;
          const pseg = dragPreview?.[c.id] ?? c.segment;
          if (pseg.type !== 'cubic') continue;
          const [s, t] = segmentEndpoints(pseg);
          const shares = pointsClose(drag.which === 'start' ? t : s, drag.anchor, 1e-6);
          if (!shares) continue;
          const current = partnerWhich === 'start' ? pseg.p1 : pseg.p2;
          const len = Math.hypot(current.x - drag.anchor.x, current.y - drag.anchor.y);
          const mirrored = mirrorHandle(drag.anchor, world, len);
          preview[c.id] = partnerWhich === 'start' ? { ...pseg, p1: mirrored } : { ...pseg, p2: mirrored };
        }
      }
      setDragPreview(preview);
    }
  };

  const onPointerUp = () => {
    const stroke = strokeRef.current;
    if (stroke) {
      strokeRef.current = null;
      const raw = stroke.points;
      const sketchId = stroke.sketchId;
      setDrag(null);
      if (raw.length < 2) return;
      // E27: stabilise the hand, fit a smooth spline, add it in one action.
      const smoothed = stabilizeStroke(raw);
      const segments = fitSpline(smoothed);
      if (segments.length === 0) return;
      const ok = dispatchCommand({
        type: 'stroke.add',
        projectId,
        sketchId,
        curves: segments.map((segment) => ({ kind: segment.type, segment })),
        idSeed: createId('stroke'),
        at: new Date().toISOString()
      } as never);
      if (ok) {
        useAppStore.setState({ status: `Freehand stroke added — ${segments.length} Bézier segments` });
      }
      return;
    }
    if (drag?.kind === 'shape') {
      const params = shapeParamsForDrag(shapeKind, drag.startWorld, drag.currentWorld);
      const idSeed = createId('shape');
      const ok = dispatchCommand({
        type: 'shape.add',
        projectId,
        sketchId: drag.sketchId,
        shape: shapeKind,
        params,
        idSeed,
        at: new Date().toISOString()
      } as never);
      if (ok) {
        const count = shapePieces(shapeKind, params).length;
        setSelection(Array.from({ length: count }, (_, i) => `${idSeed}_${i}` as string));
      }
      setDrag(null);
      return;
    }
    if (tool === 'pen' && penPending) {
      const anchors = [...penAnchors, penPending];
      const sketchId = activeSketchId;
      if (sketchId && penAnchors.length > 0) {
        commitPenSegment(sketchId, penAnchors[penAnchors.length - 1], penPending);
      }
      setPenAnchors(anchors);
      setPenPending(null);
      return;
    }
    if (drag?.kind === 'anchor' || drag?.kind === 'handle') {
      if (dragPreview) {
        dispatchSegmentEntries(Object.entries(dragPreview).map(([curveId, segment]) => ({ curveId, segment })));
      }
      setDragPreview(null);
      setDrag(null);
      return;
    }
    if (drag?.kind === 'weaveCrossing') {
      const moved = Math.hypot(drag.currentWorld.x - drag.startWorld.x, drag.currentWorld.y - drag.startWorld.y);
      const weave = weaves.find((w) => w.id === drag.weaveId);
      const crossing = weave?.crossings.find((c) => c.pickIndex === drag.pick && c.endIndex === drag.end);
      if (weave && crossing) {
        if (moved * view.scale < 3) {
          // A click flips the crossing over/under.
          dispatchCommand({
            type: 'weave.setOverride',
            projectId,
            weaveId: drag.weaveId,
            patch: { kind: 'flipCell', pick: drag.pick, end: drag.end, state: crossing.warpOver ? 'D' : 'U' },
            at: new Date().toISOString()
          } as never);
        } else {
          dispatchCommand({
            type: 'weave.setOverride',
            projectId,
            weaveId: drag.weaveId,
            patch: {
              kind: 'moveCrossing',
              pick: drag.pick,
              end: drag.end,
              xMm: drag.currentWorld.x,
              yMm: drag.currentWorld.y
            },
            at: new Date().toISOString()
          } as never);
        }
      }
      setDrag(null);
      return;
    }
    if (drag?.kind === 'weaveBase') {
      const offsetMm = drag.currentWorld.y - drag.startYMm;
      if (Math.abs(offsetMm) * view.scale >= 2) {
        dispatchCommand({
          type: 'weave.setOverride',
          projectId,
          weaveId: drag.weaveId,
          patch: { kind: 'moveBaseWire', end: drag.end, offsetMm },
          at: new Date().toISOString()
        } as never);
      }
      setDrag(null);
      return;
    }
    if (drag?.kind === 'marquee') {
      const a = screenToWorld(view, canvas, drag.startScreen.x, drag.startScreen.y);
      const b = screenToWorld(view, canvas, drag.currentScreen.x, drag.currentScreen.y);
      const rect = rectFromDrag(a, b);
      const tiny = (rect.maxX - rect.minX) * view.scale < 4 && (rect.maxY - rect.minY) * view.scale < 4;
      if (tiny) {
        if (!drag.additive) clearSelection();
      } else {
        setSelection(applyMarqueeWithGroups(selection, curves, components, rect, drag.additive, useAppStore.getState().doc.project));
      }
    }
    setDrag(null);
  };

  const onPointerLeave = () => {
    setCursorWorld(null);
    setSnapHint(null);
  };

  const onContextMenu = (e: React.MouseEvent<SVGSVGElement>) => {
    e.preventDefault();
    const screen = eventScreen(e);
    const world = screenToWorld(view, canvas, screen.x, screen.y);
    const tol = snapTol() * 2;
    let best: { id: string; d: number } | null = null;
    for (const g of guides) {
      const d = g.axis === 'v' ? Math.abs(world.x - g.pos) : Math.abs(world.y - g.pos);
      if (d <= tol && (!best || d < best.d)) best = { id: g.id, d };
    }
    if (best) removeGuide(best.id);
  };

  const vb = viewBounds(view, canvas);
  const gridLines = useMemo(() => {
    const lines: { x?: number; y?: number; major: boolean; axis: boolean }[] = [];
    const spanX = vb.maxX - vb.minX;
    const spanY = vb.maxY - vb.minY;
    if (spanX / grid > 400 || spanY / grid > 400) return lines;
    for (let x = Math.floor(vb.minX / grid) * grid; x <= vb.maxX; x += grid) {
      const isAxis = Math.abs(x) < grid / 1e6;
      lines.push({ x, major: Math.round(x / grid) % 5 === 0, axis: isAxis });
    }
    for (let y = Math.floor(vb.minY / grid) * grid; y <= vb.maxY; y += grid) {
      const isAxis = Math.abs(y) < grid / 1e6;
      lines.push({ y, major: Math.round(y / grid) % 5 === 0, axis: isAxis });
    }
    return lines;
  }, [vb.minX, vb.maxX, vb.minY, vb.maxY, grid]);

  const toPoints = (curve: RenderedCurve) => curve.points.map((p) => `${p.x},${-p.y}`).join(' ');
  const selSet = new Set(selection);
  const u = 1 / view.scale;
  const marqueeWorld =
    drag?.kind === 'marquee'
      ? rectFromDrag(
          screenToWorld(view, canvas, drag.startScreen.x, drag.startScreen.y),
          screenToWorld(view, canvas, drag.currentScreen.x, drag.currentScreen.y)
        )
      : null;

  // E27: the live trail of the freehand tool.
  const strokePreviewPath = (() => {
    const points = strokeRef.current?.points ?? (drag?.kind === 'stroke' ? drag.points : null);
    if (!points || points.length < 2) return null;
    const f = (v: number) => v.toFixed(4);
    return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${f(p.x)} ${f(-p.y)}`).join(' ');
  })();

  const penPreviewPath = (() => {
    if (tool !== 'pen') return null;
    const last = penAnchors[penAnchors.length - 1];
    const target = penPending?.p ?? cursorWorld;
    if (!last || !target) return null;
    const b: PenAnchor = penPending ?? { p: target, mirror: true };
    const seg = segmentFromAnchors(last, b);
    const f = (v: number) => v.toFixed(4);
    if (seg.type === 'line') return `M ${f(seg.start.x)} ${f(-seg.start.y)} L ${f(seg.end.x)} ${f(-seg.end.y)}`;
    if (seg.type === 'cubic') {
      return `M ${f(seg.p0.x)} ${f(-seg.p0.y)} C ${f(seg.p1.x)} ${f(-seg.p1.y)} ${f(seg.p2.x)} ${f(-seg.p2.y)} ${f(seg.p3.x)} ${f(-seg.p3.y)}`;
    }
    return null;
  })();

  const penDelta =
    tool === 'pen' && penAnchors.length > 0 && cursorWorld
      ? { dx: cursorWorld.x - penAnchors[penAnchors.length - 1].p.x, dy: cursorWorld.y - penAnchors[penAnchors.length - 1].p.y }
      : null;

  // Ghost preview while dragging out a shape (world coords, y negated to match the viewBox).
  const shapeGhostPath = (() => {
    if (!drag || drag.kind !== 'shape') return null;
    const f = (v: number) => v.toFixed(4);
    const parts: string[] = [];
    for (const piece of shapePieces(shapeKind, shapeParamsForDrag(shapeKind, drag.startWorld, drag.currentWorld))) {
      const s = piece.segment;
      if (s.type === 'line') parts.push(`M ${f(s.start.x)} ${f(-s.start.y)} L ${f(s.end.x)} ${f(-s.end.y)}`);
      else if (s.type === 'arc') {
        // Approximate the ghost with sampled points; the committed shape keeps the exact arc.
        const n = Math.max(8, Math.ceil((Math.abs(s.sweepAngleRad) / (Math.PI / 24))));
        for (let i = 0; i <= n; i += 1) {
          const a = s.startAngleRad + (s.sweepAngleRad * i) / n;
          const p = { x: s.center.x + s.radiusMm * Math.cos(a), y: s.center.y + s.radiusMm * Math.sin(a) };
          parts.push(`${i === 0 ? 'M' : 'L'} ${f(p.x)} ${f(-p.y)}`);
        }
      } else {
        parts.push(`M ${f(s.p0.x)} ${f(-s.p0.y)} C ${f(s.p1.x)} ${f(-s.p1.y)} ${f(s.p2.x)} ${f(-s.p2.y)} ${f(s.p3.x)} ${f(-s.p3.y)}`);
      }
    }
    return parts.length > 0 ? parts.join(' ') : null;
  })();

  return (
    <div className="canvas-wrap" ref={wrapRef} style={{ cursor }}>
      <svg
        ref={svgRef}
        className="sketch-svg"
        viewBox={`${vb.minX} ${-vb.maxY} ${vb.maxX - vb.minX} ${vb.maxY - vb.minY}`}
        preserveAspectRatio="none"
        role="application"
        aria-label="2D sketch canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        onContextMenu={onContextMenu}
      >
        <rect x={vb.minX} y={-vb.maxY} width={vb.maxX - vb.minX} height={vb.maxY - vb.minY} fill="var(--color-canvas)" />
        {gridLines.map((l, i) =>
          l.x !== undefined ? (
            <line
              key={`gx${i}`}
              x1={l.x}
              y1={-vb.maxY}
              x2={l.x}
              y2={-vb.minY}
              className={l.axis ? 'grid-axis' : l.major ? 'grid-major' : 'grid-line'}
            />
          ) : (
            <line
              key={`gy${i}`}
              x1={vb.minX}
              y1={-l.y!}
              x2={vb.maxX}
              y2={-l.y!}
              className={l.axis ? 'grid-axis' : l.major ? 'grid-major' : 'grid-line'}
            />
          )
        )}
        {guides.map((g) =>
          g.axis === 'v' ? (
            <line key={g.id} x1={g.pos} y1={-vb.maxY} x2={g.pos} y2={-vb.minY} className="guide-line" />
          ) : (
            <line key={g.id} x1={vb.minX} y1={-g.pos} x2={vb.maxX} y2={-g.pos} className="guide-line" />
          )
        )}
        {/* E27: the reference image, drawn under the wire at its known scale */}
        {underlay && underlay.pixelWidth && underlay.pixelHeight && (
          <image
            data-testid="underlay-image"
            href={underlay.dataUrl}
            x={underlay.originMm?.x ?? 0}
            y={-(underlay.originMm?.y ?? 0)}
            width={underlay.pixelWidth * underlay.mmPerPx}
            height={underlay.pixelHeight * underlay.mmPerPx}
            opacity={underlay.opacity}
            preserveAspectRatio="none"
            className="underlay-image"
          />
        )}
        {/* Jewellery components render under the wire so the wire always reads on top */}
        <g className="component-layer" data-testid="component-layer">
          {components.map((component) => {
            if (!component.visible) return null;
            const selected = selSet.has(component.id);
            const points = component.points.map((p) => `${p.x},${-p.y}`).join(' ');
            const inner = component.innerPoints.map((p) => `${p.x},${-p.y}`).join(' ');
            return (
              <g key={component.id} className="sketch-component" data-component-id={component.id} data-component-kind={component.kind}>
                {component.closed ? (
                  <polygon
                    points={points}
                    fill={component.style.fill}
                    fillOpacity={component.style.fillOpacity}
                    stroke={selected ? 'var(--color-selection)' : component.style.stroke}
                    strokeWidth={selected ? 2.2 : 1.2}
                    strokeDasharray={component.style.strokeDash}
                    vectorEffect="non-scaling-stroke"
                    style={{ cursor: 'pointer' }}
                  />
                ) : (
                  <polyline
                    points={points}
                    fill="none"
                    stroke={selected ? 'var(--color-selection)' : component.style.stroke}
                    strokeWidth={selected ? 2.2 : 1.2}
                    strokeDasharray={component.style.strokeDash}
                    vectorEffect="non-scaling-stroke"
                    style={{ cursor: 'pointer' }}
                  />
                )}
                {inner.length > 2 && (
                  <polygon
                    points={inner}
                    fill="none"
                    stroke={selected ? 'var(--color-selection)' : component.style.stroke}
                    strokeWidth={1}
                    strokeDasharray="2 2"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                )}
              </g>
            );
          })}
        </g>
        {/* Woven panels drawn as a weaving draft: base wires plus crossings */}
        <g className="weave-layer" data-testid="weave-layer">
          {weaves.map((weave) => {
            const object = projectObjects[weave.id];
            const recipe = object?.type === 'weave' ? object.recipe : undefined;
            const isShape = recipe?.params.technique === 'shape';
            const isFill = isShape && recipe?.params.layout === 'fill';
            const outline = isFill ? recipe?.params.outline : undefined;
            const boundary = outline
              ? applyPlacementToPoints(
                  sampleOutline(outline).points.map((point) => ({ x: point.x, y: point.y, z: 0 })),
                  weave.placement,
                  weave.pivot
                )
              : [];
            return (
              <g key={weave.id} data-weave-id={weave.id}>
                {weave.strands
                  .filter((strand) => strand.role === 'base')
                  .map((strand) => (
                    <polyline
                      key={strand.id}
                      points={strand.points.map((p) => `${p.x},${-p.y}`).join(' ')}
                      fill="none"
                      stroke={isFill ? 'var(--color-selection)' : '#e8b04b'}
                      strokeWidth={1.4}
                      strokeDasharray="6 3"
                      vectorEffect="non-scaling-stroke"
                      pointerEvents="none"
                      data-testid={isFill ? 'weave-fill-base' : undefined}
                    />
                  ))}
                {(isShape || weave.crossings.length === 0) &&
                  weave.strands
                    .filter((strand) => strand.role === 'weft')
                    .map((strand) => (
                      <polyline
                        key={strand.id}
                        points={strand.points.map((p) => `${p.x},${-p.y}`).join(' ')}
                        fill="none"
                        stroke={isFill ? 'var(--color-accent)' : '#35c4dc'}
                        strokeWidth={1.2}
                        vectorEffect="non-scaling-stroke"
                        pointerEvents="none"
                        data-testid={isFill ? 'weave-fill-weft' : undefined}
                      />
                    ))}
                {boundary.length > 2 && (
                  <polygon
                    points={boundary.map((point) => `${point.x},${-point.y}`).join(' ')}
                    fill="none"
                    stroke="var(--color-text-muted)"
                    strokeWidth={1}
                    strokeDasharray="4 3"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                )}
                {weave.stations.length === 0 &&
                  weave.crossings.map((crossing) => (
                    <circle
                      key={crossing.id}
                      cx={crossing.xMm}
                      cy={-crossing.yMm}
                      r={3.4 * u}
                      className={crossing.warpOver ? 'weave-cell weave-cell-warp' : 'weave-cell weave-cell-weft'}
                      data-weave-cell={`${weave.id}:${crossing.pickIndex}:${crossing.endIndex}`}
                      data-over={crossing.warpOver ? 'warp' : 'weft'}
                    />
                  ))}
                {!isFill &&
                  weave.stations.map((station) => (
                    <circle
                      key={`station_${station.index}`}
                      cx={station.point.x}
                      cy={-station.point.y}
                      r={3.2 * u}
                      className={station.enabled ? 'weave-station weave-station-on' : 'weave-station weave-station-off'}
                      data-weave-station={`${weave.id}:${station.index}`}
                      data-enabled={station.enabled ? 'true' : 'false'}
                    />
                  ))}
              </g>
            );
          })}
        </g>
        {displayCurves.map((curve) => {
          const selected = selSet.has(curve.id);
          const common = {
            points: toPoints(curve),
            fill: curve.closed ? 'rgba(53,196,220,0.08)' : 'none',
            stroke: selected ? 'var(--color-selection)' : 'var(--accent)',
            strokeWidth: selected ? 2.6 : 1.6,
            vectorEffect: 'non-scaling-stroke' as const,
            className: 'sketch-curve',
            'data-curve-id': curve.id,
            style: { cursor: 'pointer' }
          };
          return curve.closed ? <polygon key={curve.id} {...common} /> : <polyline key={curve.id} {...common} />;
        })}

        {/* E22 design-health markers: the severity colour sits on the offending entity */}
        {markers.length > 0 && (
          <g className="health-layer" data-testid="health-layer" pointerEvents="none">
            {markers.map((marker) => {
              if (marker.entityKind === 'curve') {
                const curve = displayCurves.find((c) => c.id === marker.entityId);
                if (!curve) return null;
                const points = curve.points.map((p) => `${p.x},${-p.y}`).join(' ');
                const common = {
                  points,
                  fill: 'none',
                  stroke: marker.colour,
                  strokeWidth: 3,
                  vectorEffect: 'non-scaling-stroke' as const,
                  className: 'health-marker',
                  'data-finding-id': marker.finding.checkId,
                  'data-severity': marker.severity,
                  'data-entity-id': marker.entityId
                };
                return curve.closed ? (
                  <polygon key={`health-${marker.entityId}`} {...common} />
                ) : (
                  <polyline key={`health-${marker.entityId}`} {...common} />
                );
              }
              const component = components.find((c) => c.id === marker.entityId);
              if (!component) return null;
              const points = component.points.map((p) => `${p.x},${-p.y}`).join(' ');
              return (
                <polygon
                  key={`health-${marker.entityId}`}
                  points={points}
                  fill="none"
                  stroke={marker.colour}
                  strokeWidth={2.6}
                  vectorEffect="non-scaling-stroke"
                  className="health-marker"
                  data-finding-id={marker.finding.checkId}
                  data-severity={marker.severity}
                  data-entity-id={marker.entityId}
                />
              );
            })}
          </g>
        )}

        {/* Direct-manipulation handles for the selected curve */}
        {editTarget && editSegment && (
          <g className="edit-overlay" data-testid="edit-overlay" pointerEvents="none">
            {editSegment.type === 'cubic' && (
              <>
                <line x1={editSegment.p0.x} y1={-editSegment.p0.y} x2={editSegment.p1.x} y2={-editSegment.p1.y} className="handle-link" />
                <line x1={editSegment.p3.x} y1={-editSegment.p3.y} x2={editSegment.p2.x} y2={-editSegment.p2.y} className="handle-link" />
                <circle cx={editSegment.p1.x} cy={-editSegment.p1.y} r={4.5 * u} className="handle-point" data-testid="handle-start" />
                <circle cx={editSegment.p2.x} cy={-editSegment.p2.y} r={4.5 * u} className="handle-point" data-testid="handle-end" />
              </>
            )}
            {segmentEndpoints(editSegment).map((p, i) => (
              <rect
                key={i}
                x={p.x - 5 * u}
                y={-p.y - 5 * u}
                width={10 * u}
                height={10 * u}
                className="anchor-point"
                data-testid={i === 0 ? 'anchor-start' : 'anchor-end'}
              />
            ))}
          </g>
        )}

        {/* Pen tool overlay */}
        {tool === 'pen' && (
          <g className="pen-overlay" pointerEvents="none">
            {penPreviewPath && <path d={penPreviewPath} className="pen-preview" />}
            {penAnchors.map((a, i) => (
              <circle key={i} cx={a.p.x} cy={-a.p.y} r={4.5 * u} className="pen-anchor" data-testid={`pen-anchor-${i}`} />
            ))}
            {penPending?.hOut && (
              <>
                <line x1={penPending.p.x} y1={-penPending.p.y} x2={penPending.hOut.x} y2={-penPending.hOut.y} className="handle-link" />
                <circle cx={penPending.hOut.x} cy={-penPending.hOut.y} r={4 * u} className="handle-point" data-testid="pen-handle-out" />
                {penPending.hIn && (
                  <>
                    <line x1={penPending.p.x} y1={-penPending.p.y} x2={penPending.hIn.x} y2={-penPending.hIn.y} className="handle-link" />
                    <circle cx={penPending.hIn.x} cy={-penPending.hIn.y} r={4 * u} className="handle-point" data-testid="pen-handle-in" />
                  </>
                )}
                <circle cx={penPending.p.x} cy={-penPending.p.y} r={4.5 * u} className="pen-anchor-pending" data-testid="pen-pending" />
              </>
            )}
            {penAnchors.length > 0 && (
              <circle cx={penAnchors[0].p.x} cy={-penAnchors[0].p.y} r={7 * u} className="pen-close-hint" data-testid="pen-close-target" />
            )}
          </g>
        )}

        {snapHint && (
          <g pointerEvents="none" className="snap-indicator">
            <circle cx={snapHint.point.x} cy={-snapHint.point.y} r={5.5 * u} className="snap-ring" />
            <line x1={snapHint.point.x - 9 * u} y1={-snapHint.point.y} x2={snapHint.point.x + 9 * u} y2={-snapHint.point.y} className="snap-cross" />
            <line x1={snapHint.point.x} y1={-snapHint.point.y - 9 * u} x2={snapHint.point.x} y2={-snapHint.point.y + 9 * u} className="snap-cross" />
          </g>
        )}

        {marqueeWorld && (
          <rect
            className="marquee-rect"
            x={marqueeWorld.minX}
            y={-marqueeWorld.maxY}
            width={marqueeWorld.maxX - marqueeWorld.minX}
            height={marqueeWorld.maxY - marqueeWorld.minY}
          />
        )}

        {shapeGhostPath && <path d={shapeGhostPath} className="shape-ghost" data-testid="shape-ghost" pointerEvents="none" />}
        {strokePreviewPath && (
          <path d={strokePreviewPath} className="stroke-ghost" data-testid="stroke-ghost" pointerEvents="none" />
        )}
      </svg>
      <div className="canvas-readout" data-testid="canvas-readout">
        {cursorWorld ? `${cursorWorld.x.toFixed(2)}, ${cursorWorld.y.toFixed(2)} mm` : '—'}
        {penDelta ? `  ·  Δ ${penDelta.dx.toFixed(2)}, ${penDelta.dy.toFixed(2)} · ${Math.hypot(penDelta.dx, penDelta.dy).toFixed(2)} mm @ ${((Math.atan2(penDelta.dy, penDelta.dx) * 180) / Math.PI).toFixed(1)}°` : ''}
        {snapHint ? `  ·  snap: ${snapHint.kind}` : ''}
        {`  ·  ${Math.round(view.scale * 100)}%  ·  grid ${grid} mm`}
        {tool === 'pen' && <span className="pen-hint">  ·  pen: click = corner · drag = curve · Alt = break · Enter/Esc = done</span>}
        {tool === 'stroke' && <span className="pen-hint">  ·  freehand: drag to draw a smooth wire path</span>}
        {tool === 'knife' && <span className="pen-hint">  ·  knife: click a curve to split it at that point</span>}
        {tool === 'shape' && <span className="pen-hint">  ·  {shapeKind}: drag to size, release to place · R/E/N/S switch shape</span>}
      </div>
      {curves.length === 0 && tool !== 'pen' && (
        <div className="canvas-empty">
          <div style={{ fontSize: 18, marginBottom: 6 }}>Sketch canvas</div>
          <div>Press <span className="mono">P</span> and click to draw, or use the Create menu to add a sketch and shape.</div>
          <div style={{ marginTop: 6, color: 'var(--muted)' }}>V select · P pen · K knife · R/E/N/S shapes · H pan · G snap · Space-drag to pan · wheel to zoom</div>
          {onOpenGuide && <button className="help-empty-action" onClick={onOpenGuide}>New here? Open the 5-minute guide</button>}
        </div>
      )}
    </div>
  );
}
