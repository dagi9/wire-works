import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PanelContext, PanelDefinition } from './registry';
import type { WeaveObject } from '../../domain/objects';
import { PATTERN_LIBRARY, findPattern, type PatternId } from '../../features/weave/engine/patterns/library';
import {
  buildRecipe,
  emptyOverrides,
  solveRecipe,
  strandKeyForRef,
  strandKeyMap,
  techniqueDefaults
} from '../../features/weave/engine/recipe';
import { parseDraft } from '../../features/weave/engine/draft/parse';
import { formatDraft } from '../../features/weave/engine/draft/parse';
import { weaveAssemblySteps, weaveCutList } from '../../features/weave/engine/instructions';
import { pathSample } from '../../features/weave/engine/geometry/path3d';
import { requiredCentreDistance } from '../../features/weave/engine/geometry/clearance';
import { placementPivot } from '../../features/weave/engine/geometry/placement';
import type { ShapeStation, SolvedWeave } from '../../features/weave/engine/geometry/solve';
import type { ShapeOutline } from '../../features/weave/engine/geometry/outline';
import { WEAVE_MEASUREMENTS, measurementsForTechnique, predictWeaveMeasurement, weaveVerification, type WeaveMeasurementKind } from '../../features/weave/engine/measurements';
import { CORD_DEFAULTS, WEAVE_TECHNIQUES, WHIP_DEFAULTS, type WeaveTechnique } from '../../features/weave/engine/techniques';
import type { WeaveDiagnostic } from '../../features/weave/engine/matrix/rules';
import type { WeaveRecipeParams } from '../../features/weave/engine/recipe';
import type { WeaveOverrides } from '../../features/weave/engine/recipe';
import { circleOutline, outlineFromCurves, outlineFromShape } from '../shapeOutline';
import { featureEnabled } from '../../platform/features';
import { useAppStore } from '../store';

const DEFAULTS: WeaveRecipeParams = {
  widthMm: 40,
  heightMm: 30,
  endCount: 8,
  pickCount: 6,
  baseWireMm: 1,
  weaveWireMm: 0.8,
  bendFactor: 2,
  clearanceMm: 0.05,
  tailMm: 5,
  allowBow: true,
  cylinderRadiusMm: null
};

function weavesOf(project: PanelContext['project']): WeaveObject[] {
  return project.objectIds
    .map((id) => project.objects[id])
    .filter((object): object is WeaveObject => !!object && object.type === 'weave');
}

/** True when the user changed the weave by hand on top of the recipe. */
function hasHandEdits(overrides: WeaveOverrides | undefined): boolean {
  if (!overrides) return false;
  return Object.values(overrides).some((value) => {
    if (!value) return false;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object') return Object.keys(value).length > 0;
    return true;
  });
}

/** A plan view of the solved panel: the base wires, the weaving wire and the order at every crossing. */
function WeavePlanPreview({ solved }: { solved: SolvedWeave }) {
  const strands = solved.strands.map((strand) => ({
    role: strand.role,
    points: pathSample(strand.path, Math.max(6, Math.min(160, Math.ceil(strand.path.lengthMm / 3))))
  }));
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const strand of strands) {
    for (const point of strand.points) {
      if (point.x < minX) minX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.x > maxX) maxX = point.x;
      if (point.y > maxY) maxY = point.y;
    }
  }
  if (!Number.isFinite(minX)) return null;
  const pad = 2;
  const unit = 10;
  const px = (x: number) => (x - minX + pad) * unit;
  const py = (y: number) => (maxY - y + pad) * unit;
  const points = (list: { points: { x: number; y: number }[] }[]) =>
    list.map((strand) => strand.points.map((point) => `${px(point.x).toFixed(2)},${py(point.y).toFixed(2)}`).join(' '));
  return (
    <svg
      viewBox={`0 0 ${(maxX - minX + pad * 2) * unit} ${(maxY - minY + pad * 2) * unit}`}
      style={{ width: '100%', background: '#0c0e12', border: '1px solid var(--line)', borderRadius: 3 }}
      data-testid="weave-plan-preview"
    >
      {points(strands.filter((strand) => strand.role === 'base')).map((list, index) => (
        <polyline key={`base_${index}`} fill="none" stroke="#7f8b9c" strokeWidth={0.9} points={list} />
      ))}
      {points(strands.filter((strand) => strand.role === 'weft')).map((list, index) => (
        <polyline key={`weft_${index}`} fill="none" stroke="#35c4dc" strokeWidth={0.7} strokeDasharray="2.5 1.5" points={list} />
      ))}
      {solved.crossings.map((crossing) => (
        <circle
          key={crossing.id}
          cx={px(crossing.xMm)}
          cy={py(crossing.yMm)}
          r={crossing.warpOver ? 1.3 : 2}
          fill={crossing.warpOver ? '#0c0e12' : '#35c4dc'}
          stroke="#35c4dc"
          strokeWidth={0.4}
        />
      ))}
    </svg>
  );
}

/** Small drawing of the interlacement: filled = base wire over. */
function DraftPreview({
  rows,
  cellPx = 10,
  caption = false,
  onFlip
}: {
  rows: string[];
  cellPx?: number;
  caption?: boolean;
  /** Called with the row and the column when a cell is clicked. */
  onFlip?: (pick: number, end: number) => void;
}) {
  if (rows.length === 0) return null;
  const width = Math.max(...rows.map((row) => row.length));
  return (
    <>
      <svg
        width={width * cellPx}
        height={rows.length * cellPx}
        viewBox={`0 0 ${width * cellPx} ${rows.length * cellPx}`}
        data-testid="weave-draft-preview"
        style={{ background: '#0c0e12', border: '1px solid var(--line)', borderRadius: 3 }}
      >
        {rows.map((row, pick) =>
          [...row].map((state, end) => (
            <g key={`${pick}:${end}`}>
              <rect
                x={end * cellPx}
                y={pick * cellPx}
                width={cellPx - 0.5}
                height={cellPx - 0.5}
                fill={state === 'U' ? '#e8b04b' : '#243040'}
                stroke="#0c0e12"
                strokeWidth={0.4}
                style={onFlip ? { cursor: 'pointer' } : undefined}
                onClick={onFlip ? () => onFlip(pick, end) : undefined}
              />
              {/* The letter of the cell, so the interlacement reads as the
                  weaving notation it is: U over, D under. */}
              <text
                x={end * cellPx + cellPx / 2}
                y={pick * cellPx + cellPx * 0.72}
                textAnchor="middle"
                fontSize={cellPx * 0.62}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                fill={state === 'U' ? '#14161b' : '#93a4b8'}
              >
                {state}
              </text>
            </g>
          ))
        )}
      </svg>
      {caption && (
        <div style={{ color: 'var(--muted)', fontSize: 10, marginTop: 3 }}>
          U = the base wire passes over the weaving wire, D = it dives under.
        </div>
      )}
    </>
  );
}

/** The station a pointer is over, when it is over one. */
function stationUnder(target: EventTarget | null): number | null {
  if (!(target instanceof Element)) return null;
  const cell = target.closest('[data-station]');
  if (!cell) return null;
  const index = Number(cell.getAttribute('data-station'));
  return Number.isInteger(index) ? index : null;
}

/** The places along the outline where a weaving wire may cross the stack. */
function StationStrip({
  stations,
  onToggle
}: {
  stations: ShapeStation[];
  onToggle: (station: number, enabled: boolean, paint: boolean) => void;
}) {
  // The state the pointer is painting with, and whether a press has already
  // spoken for the station under it.
  const paintRef = useRef<{ enabled: boolean } | null>(null);
  const pressedRef = useRef(false);
  if (stations.length === 0) return null;
  return (
    <div
      className="row"
      style={{ flexWrap: 'wrap', gap: 2 }}
      data-testid="weave-station-strip"
      onPointerDown={(e) => {
        const station = stationUnder(e.target);
        if (station === null) return;
        pressedRef.current = true;
        paintRef.current = { enabled: !stations[station].enabled };
        onToggle(station, !stations[station].enabled, false);
      }}
      onPointerMove={(e) => {
        const paint = paintRef.current;
        // The pointer only paints while the button is down.
        if (!paint || e.buttons === 0) return;
        const station = stationUnder(e.target);
        if (station === null) return;
        onToggle(station, paint.enabled, false);
      }}
      onPointerUp={() => {
        paintRef.current = null;
        pressedRef.current = false;
      }}
      onPointerLeave={() => {
        paintRef.current = null;
        pressedRef.current = false;
      }}
    >
      {stations.map((station) => (
        <button
          key={station.index}
          className="mono"
          data-testid={`weave-station-${station.index}`}
          data-station={station.index}
          data-enabled={station.enabled ? 'true' : 'false'}
          title={
            station.enabled
              ? `Station ${station.index + 1} — click to leave it bare, shift-click or drag to paint a run`
              : `Station ${station.index + 1} — click to weave it, shift-click or drag to paint a run`
          }
          style={{
            width: 22,
            height: 22,
            padding: 0,
            fontSize: 9,
            borderColor: station.enabled ? 'var(--accent)' : 'var(--line)',
            opacity: station.enabled ? 1 : 0.45,
            background: station.enabled ? undefined : 'transparent'
          }}
          onClick={(e) => {
            // A press has already spoken for this station.
            if (pressedRef.current) {
              pressedRef.current = false;
              return;
            }
            onToggle(station.index, !station.enabled, e.shiftKey);
          }}
        >
          {station.index + 1}
        </button>
      ))}
    </div>
  );
}

/** The outline of a shape, built from the source the maker chose. */
function outlineForSource(
  source: ShapeSource,
  radiusMm: number,
  selectedCurves: { id: string; segment: { type: 'line' | 'arc' | 'cubic' } }[]
): ShapeOutline | undefined {
  if (source === 'selection') {
    if (selectedCurves.length === 0) return undefined;
    return outlineFromCurves(selectedCurves as never);
  }
  if (source === 'circle') return circleOutline(radiusMm);
  if (source === 'rect') {
    return outlineFromShape('rect', { cx: 0, cy: 0, w: radiusMm * 2, h: radiusMm * 2 });
  }
  if (source === 'polygon') {
    return outlineFromShape('polygon', { cx: 0, cy: 0, r: radiusMm, sides: 6 });
  }
  return outlineFromShape('star', { cx: 0, cy: 0, r: radiusMm, rInner: radiusMm / 2, points: 5 });
}

/** Where the outline of a new woven shape comes from. */
type ShapeSource = 'circle' | 'rect' | 'polygon' | 'star' | 'selection';

function DiagnosticList({ diagnostics }: { diagnostics: WeaveDiagnostic[] }) {
  if (diagnostics.length === 0) return <div style={{ color: 'var(--muted)' }}>No problems found.</div>;
  return (
    <div data-testid="weave-diagnostics">
      {diagnostics.map((diagnostic, index) => (
        <div
          key={`${diagnostic.code}:${index}`}
          className={diagnostic.severity === 'error' ? 'error' : diagnostic.severity === 'warning' ? 'warn' : ''}
          style={{ marginBottom: 6 }}
        >
          <div>{diagnostic.message}</div>
          {diagnostic.fix && <div style={{ color: 'var(--muted)' }}>→ {diagnostic.fix}</div>}
        </div>
      ))}
    </div>
  );
}

function WeavePanel({ ctx }: { ctx: PanelContext }) {
  const { project, dispatchCommand } = ctx;
  const weaves = weavesOf(project);
  const [activeId, setActiveId] = useState<string | null>(null);
  // The panel follows the selection: picking a woven panel on the canvas or in
  // the design tree brings that panel to the front here.
  const selectedWeaveId = useAppStore((s) => s.selectedWeaveId);
  const active =
    weaves.find((weave) => weave.id === selectedWeaveId) ??
    weaves.find((weave) => weave.id === activeId) ??
    weaves[0];
  // The "smart object" state: the contents of a weave can be opened, and one
  // of its wires can be picked for a 3D edit.
  const weaveContentsId = useAppStore((s) => s.weaveContentsId);
  const openWeaveContents = useAppStore((s) => s.openWeaveContents);
  const closeWeaveContents = useAppStore((s) => s.closeWeaveContents);
  const selectedStrandId = useAppStore((s) => s.selectedStrandId);
  const setSelectedStrand = useAppStore((s) => s.setSelectedStrand);
  const setSelectedWeave = useAppStore((s) => s.setSelectedWeave);

  const [pattern, setPattern] = useState<PatternId>('twill2');
  const [seedText, setSeedText] = useState('1234');
  const [draftText, setDraftText] = useState('');
  const [technique, setTechnique] = useState<WeaveTechnique>('weave');
  const [params, setParams] = useState<WeaveRecipeParams>(DEFAULTS);
  // The shape of a new woven shape: where its outline comes from.
  const [shapeSource, setShapeSource] = useState<ShapeSource>('circle');
  const [shapeRadius, setShapeRadius] = useState(20);
  // The tools that shape one base wire of a woven shape.
  const [shapeTool, setShapeTool] = useState({ at: 0.25, radiusMm: 2, amplitudeMm: 1.5, spanMm: 20 });

  // The creation form folds away as soon as the project has a panel: the
  // maker is working on the panel, not on the form. It is one click away.
  const newWeaveRef = useRef<HTMLDetailsElement>(null);
  const weaveCount = weaves.length;
  useEffect(() => {
    const element = newWeaveRef.current;
    if (element) element.open = weaveCount === 0;
  }, [weaveCount]);

  /** The defaults of a technique, so switching never leaves stale numbers. */
  const changeTechnique = (next: WeaveTechnique) => {
    setTechnique(next);
    setParams({ ...params, technique: next, ...techniqueDefaults(next) });
  };

  /** The outline a new woven shape is cut from. */
  const newShapeOutline = () =>
    outlineForSource(
      shapeSource,
      shapeRadius,
      ctx.curves.filter((curve) => ctx.selectedIds.includes(curve.id)).map((curve) => ({
        id: curve.id,
        segment: curve.segment
      }))
    );

  const preview = useMemo(() => {
    try {
      const source = technique !== 'weave'
        ? { kind: 'library' as const, patternId: 'plain' as PatternId }
        : draftText.trim()
          ? { kind: 'draft' as const, draft: parseDraft(draftText) }
          : seedText.trim() !== ''
            ? { kind: 'random' as const, seed: Number(seedText) || 0 }
            : { kind: 'library' as const, patternId: pattern };
      const outline = technique === 'shape' ? newShapeOutline() ?? circleOutline(20) : undefined;
      const recipe = buildRecipe(source, { ...params, technique, ...(outline ? { outline } : {}) });
      const solved = solveRecipe(recipe, emptyOverrides());
      return { recipe, solved, error: null as string | null };
    } catch (error) {
      return { recipe: null, solved: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [pattern, seedText, draftText, params, technique, shapeSource, shapeRadius, ctx.selectedIds]);

  const numberField = (
    label: string,
    key: keyof WeaveRecipeParams,
    step = 0.1,
    min = 0
  ) => (
    <label className="row" key={String(key)}>
      <label>{label}</label>
      <input
        className="mono"
        type="number"
        step={step}
        min={min}
        value={Number(params[key] ?? 0)}
        onChange={(e) => setParams({ ...params, [key]: Number(e.target.value) })}
        style={{ width: 72 }}
      />
    </label>
  );

  const createWeave = () => {
    const source = draftText.trim()
      ? { kind: 'draft' as const, draft: parseDraft(draftText) }
      : seedText.trim() !== ''
        ? { kind: 'random' as const, seed: Number(seedText) || 0 }
        : { kind: 'library' as const, patternId: pattern };
    const common = {
      type: 'weave.generate',
      projectId: project.id,
      version: 2,
      technique,
      bendFactor: params.bendFactor,
      clearanceMm: params.clearanceMm,
      tailMm: params.tailMm,
      at: new Date().toISOString()
    };
    if (technique === 'cord') {
      dispatchCommand({
        ...common,
        name: `Cord ${params.strandCount ?? CORD_DEFAULTS.strandCount}×${params.lengthMm ?? CORD_DEFAULTS.lengthMm} mm`,
        widthMm: params.lengthMm ?? CORD_DEFAULTS.lengthMm,
        heightMm: 0,
        warpCount: params.strandCount ?? CORD_DEFAULTS.strandCount,
        weftCount: 1,
        wireDiameterMm: params.strandWireMm ?? CORD_DEFAULTS.strandWireMm,
        baseWireMm: params.strandWireMm ?? CORD_DEFAULTS.strandWireMm,
        pattern,
        strandCount: params.strandCount,
        strandWireMm: params.strandWireMm,
        coreWireMm: params.coreWireMm,
        layLengthMm: params.layLengthMm,
        lengthMm: params.lengthMm,
        layDirection: params.layDirection
      } as never);
      return;
    }
    if (technique === 'whip') {
      dispatchCommand({
        ...common,
        name: `Whip ${params.turns ?? WHIP_DEFAULTS.turns} turns`,
        widthMm: (params.turns ?? WHIP_DEFAULTS.turns) * (params.pitchMm ?? WHIP_DEFAULTS.pitchMm),
        heightMm: 0,
        warpCount: 1,
        weftCount: params.turns ?? WHIP_DEFAULTS.turns,
        wireDiameterMm: params.whipWireMm ?? WHIP_DEFAULTS.whipWireMm,
        baseWireMm: params.coreWireMm ?? WHIP_DEFAULTS.coreWireMm,
        pattern,
        coreWireMm: params.coreWireMm,
        whipWireMm: params.whipWireMm,
        pitchMm: params.pitchMm,
        turns: params.turns,
        coreTailMm: params.coreTailMm
      } as never);
      return;
    }
    if (technique === 'shape') {
      const outline = newShapeOutline();
      if (!outline) {
        // The maker asked for the curves they drew, but nothing is selected.
        return;
      }
      dispatchCommand({
        ...common,
        name: 'Woven shape',
        widthMm: 0,
        heightMm: 0,
        warpCount: params.endCount,
        weftCount: params.pickCount,
        wireDiameterMm: params.baseWireMm,
        baseWireMm: params.baseWireMm,
        weaveWireMm: params.weaveWireMm,
        pattern,
        shapeMode: params.shapeMode ?? 'threading',
        stackPitchMm: params.stackPitchMm,
        nestStepMm: params.nestStepMm,
        followSketch: params.followSketch ?? false,
        outline
      } as never);
      return;
    }
    dispatchCommand({
      ...common,
      name: `Weave ${params.endCount}x${params.pickCount}`,
      widthMm: params.widthMm,
      heightMm: params.heightMm,
      warpCount: params.endCount,
      weftCount: params.pickCount,
      wireDiameterMm: params.baseWireMm,
      baseWireMm: params.baseWireMm,
      weaveWireMm: params.weaveWireMm,
      allowBow: params.allowBow,
      cylinderRadiusMm: params.cylinderRadiusMm ?? undefined,
      pattern,
      seed: seedText.trim() !== '' && !draftText.trim() ? Number(seedText) || 0 : undefined,
      draft: draftText.trim() ? parseDraft(draftText) : undefined
    } as never);
  };

  const applyToActive = (changes: Partial<WeaveRecipeParams>) => {
    if (!active) return;
    dispatchCommand({
      type: 'weave.setParam',
      projectId: project.id,
      weaveId: active.id,
      changes,
      at: new Date().toISOString()
    } as never);
  };

  /** The station the maker clicked last; a shift-click paints a run from there. */
  const lastStationRef = useRef<number | null>(null);

  /** Switches a station of a woven shape on or off. */
  const toggleStation = (station: number, enabled: boolean, paint: boolean) => {
    if (!active) return;
    const from = lastStationRef.current;
    const targets =
      paint && from !== null
        ? Array.from(
            { length: Math.abs(from - station) + 1 },
            (_, index) => Math.min(from, station) + index
          )
        : [station];
    for (const target of targets) {
      dispatchCommand({
        type: 'weave.setOverride',
        projectId: project.id,
        weaveId: active.id,
        patch: { kind: 'setStation', station: target, enabled },
        at: new Date().toISOString()
      } as never);
    }
    lastStationRef.current = station;
  };

  /**
   * Turns one cell of the interlacement over.
   *
   * The row is a station and the column a base wire, so this is the same
   * thing the maker does when they click a crossing on the canvas — only on
   * a woven shape the crossings all sit on the outline, and the drawdown is
   * the clearer place to do it.
   */
  const flipCell = (pick: number, end: number) => {
    if (!active || !activeSolved) return;
    const state = activeSolved.matrix.rows[pick]?.[end];
    if (!state) return;
    dispatchCommand({
      type: 'weave.setOverride',
      projectId: project.id,
      weaveId: active.id,
      patch: { kind: 'flipCell', pick, end, state: state === 'U' ? 'D' : 'U' },
      at: new Date().toISOString()
    } as never);
  };

  /** Gives one base wire of a woven shape a loop or a wave. */
  const shapeWire = (end: number, kind: 'loop' | 'wave') => {
    if (!active) return;
    dispatchCommand({
      type: 'weave.setOverride',
      projectId: project.id,
      weaveId: active.id,
      patch: {
        kind: 'shapeWire',
        op:
          kind === 'loop'
            ? { end, kind: 'loop', t: shapeTool.at, radiusMm: shapeTool.radiusMm }
            : { end, kind: 'wave', t: shapeTool.at, amplitudeMm: shapeTool.amplitudeMm, spanMm: shapeTool.spanMm }
      },
      at: new Date().toISOString()
    } as never);
  };

  /** Takes the loop or the wave out of a base wire again. */
  const clearWireShape = (end: number, kind: 'loop' | 'wave') => {
    if (!active) return;
    dispatchCommand({
      type: 'weave.setOverride',
      projectId: project.id,
      weaveId: active.id,
      patch: { kind: 'clearWireShape', end, shape: kind },
      at: new Date().toISOString()
    } as never);
  };

  /** Replaces a base wire with the curve the maker drew. */
  const replaceWire = (end: number) => {
    if (!active) return;
    const selected = ctx.curves.filter((curve) => ctx.selectedIds.includes(curve.id));
    const points = selected.flatMap((curve) =>
      curve.points.map((point) => ({ x: point.x, y: point.y, z: 0 }))
    );
    if (points.length < 2) return;
    const elements = points.slice(1).map((point, index) => ({
      kind: 'line' as const,
      from: points[index],
      to: point
    }));
    const lengthMm = elements.reduce(
      (sum, element) =>
        sum +
        Math.hypot(
          element.to.x - element.from.x,
          element.to.y - element.from.y,
          element.to.z - element.from.z
        ),
      0
    );
    dispatchCommand({
      type: 'weave.setOverride',
      projectId: project.id,
      weaveId: active.id,
      patch: { kind: 'replaceWirePath', end, path: { elements, lengthMm } },
      at: new Date().toISOString()
    } as never);
  };

  const activeRecipe = active?.recipe;
  const activeSolved = activeRecipe ? solveRecipe(activeRecipe, active.overrides ?? emptyOverrides()) : null;
  const activeTechnique: WeaveTechnique = activeRecipe?.params.technique ?? 'weave';
  // The stack of a woven shape opens enough for the weaving wire to turn in.
  const defaultStackPitch = useMemo(
    () =>
      requiredCentreDistance({
        baseWireMm: activeRecipe?.params.baseWireMm ?? 1,
        weaveWireMm: activeRecipe?.params.weaveWireMm ?? 0.8,
        bendFactor: activeRecipe?.params.bendFactor ?? 2,
        clearanceMm: activeRecipe?.params.clearanceMm ?? 0.05
      }),
    [activeRecipe]
  );
  const baseStrands = (activeSolved?.weave.strands ?? []).filter((strand) => strand.role === 'base');
  const wireShapeOps = active?.overrides?.wireShapeOps ?? [];

  // ---- the "smart object" state ------------------------------------------
  /** The stable key of every wire of the panel: `base:2`, `weft:3`, `add:<id>`. */
  const strandOptions = useMemo(() => {
    if (!active) return [];
    const overrides = active.overrides ?? emptyOverrides();
    const keyMap = active.recipe ? strandKeyMap(active.recipe, overrides) : new Map();
    const additionIds = new Set((overrides.additions ?? []).map((addition) => addition.id));
    return (active.strands ?? []).map((strand) => ({
      id: strand.id,
      key: additionIds.has(strand.id)
        ? `add:${strand.id}`
        : (strandKeyForRef(keyMap, strand.role, strand.index) ?? `${strand.role}:${strand.index}`),
      label: strand.role === 'base' ? `base wire ${strand.index + 1}` : `weaving wire ${strand.index + 1}`,
      role: strand.role,
      index: strand.index,
      wireDiameterMm: strand.wireDiameterMm,
      lengthMm: strand.lengthMm,
      handShaped: strand.handShaped === true
    }));
  }, [active]);
  const selectedStrand = strandOptions.find((strand) => strand.id === selectedStrandId) ?? null;
  const strandEdits = active?.overrides?.strandEdits ?? [];
  const moveEdit = selectedStrand
    ? strandEdits.find((edit) => edit.kind === 'moveStrand' && edit.strandKey === selectedStrand.key)
    : undefined;
  const pullEdit = selectedStrand
    ? strandEdits.find(
        (edit) => edit.kind === 'pullStrand' && edit.strandKey === selectedStrand.key
      )
    : undefined;
  // Without a placement the panel stays where it was solved — its centre is
  // the pivot. The fields always show where the panel really stands.
  const solvedPivot = useMemo(() => {
    if (!active?.strands) return { x: 0, y: 0, z: 0 };
    return placementPivot(
      active.strands.flatMap((strand) =>
        pathSample(strand.path, Math.max(2, Math.min(80, Math.ceil(strand.path.lengthMm / 4))))
      )
    );
  }, [active]);
  const placement = active?.placement ?? {
    positionMm: { x: solvedPivot.x, y: solvedPivot.y, z: solvedPivot.z },
    rotationDeg: { x: 0, y: 0, z: 0 }
  };
  /** Moves or turns the panel as one object. */
  const placeWeave = (patch: {
    positionMm?: { x?: number; y?: number; z?: number };
    rotationDeg?: { x?: number; y?: number; z?: number };
  }) => {
    if (!active) return;
    dispatchCommand({
      type: 'weave.setPlacement',
      projectId: project.id,
      weaveId: active.id,
      ...patch,
      at: new Date().toISOString()
    } as never);
  };
  /** A hand-made 3D edit of one wire of the panel. */
  const editStrand = (patch: {
    kind: 'moveStrand';
    strandKey: string;
    dxMm: number;
    dyMm: number;
    dzMm: number;
  } | {
    kind: 'pullStrand';
    strandKey: string;
    t: number;
    dxMm: number;
    dyMm: number;
    dzMm: number;
    falloffMm?: number;
  }) => {
    if (!active) return;
    dispatchCommand({
      type: 'weave.setOverride',
      projectId: project.id,
      weaveId: active.id,
      patch,
      at: new Date().toISOString()
    } as never);
  };
  const placementField = (
    label: string,
    value: number,
    apply: (value: number) => void,
    step = 0.5,
    testId?: string
  ) => (
    <label className="row" key={label}>
      <label>{label}</label>
      <input
        className="mono"
        type="number"
        step={step}
        value={Number(value.toFixed(3))}
        onChange={(e) => apply(Number(e.target.value))}
        style={{ width: 72 }}
        {...(testId ? { 'data-testid': testId } : {})}
      />
    </label>
  );

  // ---- physical test -----------------------------------------------------
  const [quantity, setQuantity] = useState<WeaveMeasurementKind>('bandWidthMm');
  const [measured, setMeasured] = useState<Record<string, string>>({});
  const weaveFeature = active
    ? Object.values(project.features).find((feature) => feature.objectId === active.id && feature.kind === 'weave')
    : undefined;
  const weaveSpecimens = weaveFeature
    ? Object.values(project.specimens).filter((specimen) => specimen.featureId === weaveFeature.id)
    : [];
  // Only the quantities of the technique on screen can be measured on it.
  const activeMeasurements = measurementsForTechnique(activeTechnique);
  const measurementDef =
    activeMeasurements.find((entry) => entry.kind === quantity) ?? activeMeasurements[0];
  const predicted = active?.metrics && measurementDef
    ? predictWeaveMeasurement(active.metrics, measurementDef.kind, active.materialBatchId)
    : null;
  const acceptedResult = weaveSpecimens.some((specimen) =>
    Object.values(project.testResults).some(
      (result) => result.specimenId === specimen.id && result.accepted
    )
  );
  const verification = active ? weaveVerification(project, active) : null;

  const makeTestPiece = () => {
    if (!active || !weaveFeature || !active.materialBatchId || !measurementDef) return;
    dispatchCommand({
      type: 'physicalTest.specimen.add',
      projectId: project.id,
      specimen: {
        description: `${active.name} — ${measurementDef.label}`,
        featureId: weaveFeature.id,
        materialBatchId: active.materialBatchId,
        quantity: measurementDef.kind,
        createdAt: new Date().toISOString()
      },
      at: new Date().toISOString()
    } as never);
  };

  const recordResult = (specimenId: string) => {
    const value = Number(measured[specimenId]);
    if (!Number.isFinite(value)) return;
    dispatchCommand({
      type: 'physicalTest.result.record',
      projectId: project.id,
      specimenId,
      measuredValue: value,
      unit: 'mm',
      at: new Date().toISOString()
    } as never);
  };

  const promote = () => {
    if (!weaveFeature) return;
    dispatchCommand({
      type: 'feature.setReleaseLabel',
      projectId: project.id,
      featureId: weaveFeature.id,
      label: 'ManufacturingValidated',
      at: new Date().toISOString()
    } as never);
  };

  return (
    <div data-testid="weave-panel">
      <h3>Weave</h3>

      {weaves.length > 0 && (
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {weaves.map((weave) => (
            <button
              key={weave.id}
              className="mono"
              style={{ borderColor: active?.id === weave.id ? 'var(--accent)' : undefined }}
              onClick={() => {
                setActiveId(weave.id);
                setSelectedWeave(weave.id);
              }}
            >
              {weave.name}
            </button>
          ))}
        </div>
      )}

      {/* ---- new weave ---- */}
      <details className="panel-section weave-new" ref={newWeaveRef} data-testid="weave-new">
        <summary>New weave</summary>
        <div className="row">
          <label>Technique</label>
          <select value={technique} onChange={(e) => changeTechnique(e.target.value as WeaveTechnique)}>
            {WEAVE_TECHNIQUES.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </select>
        </div>
        <div style={{ color: 'var(--muted)', fontSize: 11, marginBottom: 4 }}>
          {WEAVE_TECHNIQUES.find((entry) => entry.id === technique)?.hint}
        </div>
        {technique === 'weave' && (
          <>
            <div className="row">
              <label>Pattern</label>
              <select value={pattern} onChange={(e) => setPattern(e.target.value as PatternId)}>
                {PATTERN_LIBRARY.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="row">
              <label>Seed</label>
              <input
                className="mono"
                value={seedText}
                onChange={(e) => setSeedText(e.target.value)}
                style={{ width: 90 }}
                title="Leave empty for the pattern library"
              />
            </div>
            <label className="row" style={{ alignItems: 'flex-start' }}>
              <label>Draft</label>
              <textarea
                className="mono"
                value={draftText}
                placeholder="threading=1,2,1,2 tieup=1:A,2:B treadling=A,B,A,B"
                onChange={(e) => setDraftText(e.target.value)}
                style={{ width: 190, height: 44, fontSize: 11 }}
              />
            </label>
            {numberField('Width', 'widthMm')}
            {numberField('Height', 'heightMm')}
            {numberField('Base wires', 'endCount', 1, 1)}
            {numberField('Picks', 'pickCount', 1, 1)}
            {numberField('Base Ø', 'baseWireMm', 0.05, 0.05)}
            {numberField('Weave Ø', 'weaveWireMm', 0.05, 0.05)}
          </>
        )}
        {technique === 'cord' && (
          <>
            {numberField('Length', 'lengthMm')}
            {numberField('Strands', 'strandCount', 1, 2)}
            {numberField('Strand Ø', 'strandWireMm', 0.05, 0.05)}
            {numberField('Core Ø', 'coreWireMm', 0.05, 0)}
            {numberField('Lay length', 'layLengthMm')}
            <div className="row">
              <label>Lay</label>
              <select
                value={(params.layDirection ?? 1) === 1 ? 'right' : 'left'}
                onChange={(e) =>
                  setParams({ ...params, layDirection: e.target.value === 'left' ? -1 : 1 })
                }
              >
                <option value="right">right-hand</option>
                <option value="left">left-hand</option>
              </select>
            </div>
          </>
        )}
        {technique === 'shape' && (
          <>
            <div className="row">
              <label>Shape</label>
              <select value={shapeSource} onChange={(e) => setShapeSource(e.target.value as ShapeSource)}>
                <option value="circle">circle</option>
                <option value="rect">rectangle</option>
                <option value="polygon">polygon</option>
                <option value="star">star</option>
                <option value="selection">the curves you drew</option>
              </select>
            </div>
            {shapeSource !== 'selection' && (
              <label className="row">
                <label>Radius</label>
                <input
                  className="mono"
                  type="number"
                  step={0.5}
                  min={1}
                  value={shapeRadius}
                  onChange={(e) => setShapeRadius(Number(e.target.value))}
                  style={{ width: 72 }}
                />
              </label>
            )}
            {shapeSource === 'selection' && (
              <div style={{ color: 'var(--muted)', fontSize: 11 }}>
                {ctx.selectedIds.length} curve{ctx.selectedIds.length === 1 ? '' : 's'} selected — the base
                wires are bent into them.
              </div>
            )}
            {numberField('Base wires', 'endCount', 1, 1)}
            {numberField('Stations', 'pickCount', 1, 1)}
            {numberField('Base Ø', 'baseWireMm', 0.05, 0.05)}
            {numberField('Weave Ø', 'weaveWireMm', 0.05, 0.05)}
            <div className="row">
              <label>Crossing</label>
              <select
                value={params.shapeMode ?? 'threading'}
                onChange={(e) =>
                  setParams({ ...params, shapeMode: e.target.value as 'threading' | 'crossing' })
                }
              >
                <option value="threading">threading — inside and outside</option>
                <option value="crossing">crossing — over and under</option>
              </select>
            </div>
            {numberField('Stack pitch', 'stackPitchMm')}
            {numberField('Nest step', 'nestStepMm')}
          </>
        )}
        {technique === 'whip' && (
          <>
            {numberField('Core Ø', 'coreWireMm', 0.05, 0.05)}
            {numberField('Whip Ø', 'whipWireMm', 0.05, 0.05)}
            {numberField('Pitch', 'pitchMm')}
            {numberField('Turns', 'turns', 1, 0)}
            {numberField('Core tail', 'coreTailMm')}
          </>
        )}
        {numberField('Bend ×Ø', 'bendFactor', 0.1, 0.5)}
        {numberField('Clearance', 'clearanceMm', 0.01, 0)}
        {numberField('Tail', 'tailMm', 0.5, 0)}
        {technique === 'weave' && (
          <>
            <label className="row">
              <label>Cylinder</label>
              <input
                className="mono"
                type="number"
                step={0.5}
                min={0}
                value={params.cylinderRadiusMm ?? 0}
                placeholder="flat"
                onChange={(e) => {
                  const value = Number(e.target.value);
                  setParams({ ...params, cylinderRadiusMm: value > 0 ? value : null });
                }}
                style={{ width: 72 }}
              />
            </label>
            <label className="row">
              <label>Bow</label>
              <input
                type="checkbox"
                checked={params.allowBow}
                onChange={(e) => setParams({ ...params, allowBow: e.target.checked })}
              />
              <span style={{ color: 'var(--muted)' }}>let the base wires open for the dive</span>
            </label>
          </>
        )}

        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div style={{ marginTop: 6, flex: 1 }}>
            {technique === 'weave' && preview.recipe && <DraftPreview rows={preview.recipe.matrix.rows} />}
            {preview.solved && <WeavePlanPreview solved={preview.solved.weave} />}
            {preview.error && <div className="error">{preview.error}</div>}
          </div>
          <div style={{ marginLeft: 8, color: 'var(--muted)', fontSize: 11 }}>
            {preview.solved && (
              <>
                {technique === 'weave' && (
                  <>
                    <div>{preview.solved.weave.actualHeightMm.toFixed(1)} mm tall</div>
                    <div>{preview.solved.weave.transitionGapMm.toFixed(2)} mm gap at the dive</div>
                    <div>bend {preview.solved.weave.transitionBendFactor.toFixed(2)}× Ø</div>
                  </>
                )}
                {technique === 'cord' && (
                  <>
                    <div>{(preview.solved.weave.cordDiameterMm ?? 0).toFixed(2)} mm across</div>
                    <div>lay {(preview.solved.weave.layAngleDeg ?? 0).toFixed(0)}°</div>
                    <div>bend {preview.solved.weave.transitionBendFactor.toFixed(2)}× Ø</div>
                  </>
                )}
                {technique === 'whip' && (
                  <>
                    <div>{(preview.solved.weave.coilDiameterMm ?? 0).toFixed(2)} mm coil</div>
                    <div>{(preview.solved.weave.turns ?? 0)} turns</div>
                    <div>bend {preview.solved.weave.transitionBendFactor.toFixed(2)}× Ø</div>
                  </>
                )}
                {technique === 'shape' && (
                  <>
                    <div>{(preview.solved.weave.outlineLengthMm ?? 0).toFixed(1)} mm around</div>
                    <div>{(preview.solved.weave.stackHeightMm ?? 0).toFixed(1)} mm tall</div>
                    <div>bend {preview.solved.weave.transitionBendFactor.toFixed(2)}× Ø</div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
        <button style={{ width: '100%' }} onClick={createWeave}>
          Create{' '}
          {technique === 'weave'
            ? 'weave'
            : technique === 'shape'
              ? 'woven shape'
              : technique === 'cord'
                ? 'cord'
                : 'whip-stitch'}
        </button>
      </details>

      {/* ---- selected weave ---- */}
      {active && activeRecipe && activeSolved && (
        <div className="panel-section">
          <h3>{active.name}</h3>
          <div className="row">
            <label>Technique</label>
            <span style={{ marginLeft: 'auto' }}>
              {WEAVE_TECHNIQUES.find((entry) => entry.id === activeTechnique)?.label ?? 'Woven panel'}
            </span>
          </div>
          {/* The interlacement of the panel, in the weaving notation: the
              maker can read the over/under pattern without opening anything. */}
          {(activeTechnique === 'weave' || activeTechnique === 'shape') && (
            <div style={{ margin: '6px 0 2px' }}>
              <DraftPreview
                rows={activeSolved.matrix.rows}
                cellPx={12}
                caption={activeTechnique === 'weave'}
                onFlip={activeTechnique === 'shape' ? flipCell : undefined}
              />
              {activeTechnique === 'shape' && (
                <div style={{ color: 'var(--muted)', fontSize: 10, marginTop: 3 }}>
                  {activeRecipe.params.shapeMode === 'crossing'
                    ? 'U = the ring passes over the weaving wire, D = it dives under.'
                    : 'U = the weaving wire passes inside the hoop, D = outside it.'}
                  {' Click a cell to turn it over.'}
                </div>
              )}
            </div>
          )}
          {activeTechnique === 'shape' && (
            <>
              <h3 style={{ marginTop: 10 }}>Stations</h3>
              <div style={{ color: 'var(--muted)', fontSize: 11 }}>
                Every station is a place where a weaving wire crosses the stack. Click one to leave it bare;
                shift-click or drag across the strip to switch a whole run.
              </div>
              <StationStrip
                stations={activeSolved.weave.stations ?? []}
                onToggle={toggleStation}
              />
            </>
          )}
          <div className="row">
            <button
              style={{ flex: 1 }}
              title="Step inside the panel: the wires become separate objects you can grab in 3D"
              onClick={() => {
                if (!active) return;
                setSelectedWeave(active.id);
                openWeaveContents(active.id);
              }}
            >
              Edit contents in 3D
            </button>
            {weaveContentsId === active.id && (
              <button style={{ flex: 1 }} title="Leave the contents of the panel" onClick={closeWeaveContents}>
                Exit contents
              </button>
            )}
          </div>
          <h3 style={{ marginTop: 10 }}>Placement</h3>
          <div style={{ color: 'var(--muted)', fontSize: 11 }}>
            The panel is one object: it moves and turns as a whole. Its size is a recipe, not a transform.
          </div>
          {placementField('X mm', placement.positionMm.x, (value) => placeWeave({ positionMm: { x: value } }), 0.5, 'weave-placement-x')}
          {placementField('Y mm', placement.positionMm.y, (value) => placeWeave({ positionMm: { y: value } }), 0.5, 'weave-placement-y')}
          {placementField('Z mm', placement.positionMm.z, (value) => placeWeave({ positionMm: { z: value } }), 0.5, 'weave-placement-z')}
          {placementField('Turn X °', placement.rotationDeg.x, (value) => placeWeave({ rotationDeg: { x: value } }), 1, 'weave-placement-rx')}
          {placementField('Turn Y °', placement.rotationDeg.y, (value) => placeWeave({ rotationDeg: { y: value } }), 1, 'weave-placement-ry')}
          {placementField('Turn Z °', placement.rotationDeg.z, (value) => placeWeave({ rotationDeg: { z: value } }), 1, 'weave-placement-rz')}
          <div className="row">
            <button
              style={{ flex: 1 }}
              title="Put the panel back where it was solved"
              onClick={() =>
                dispatchCommand({
                  type: 'weave.setPlacement',
                  projectId: project.id,
                  weaveId: active.id,
                  reset: true,
                  at: new Date().toISOString()
                } as never)
              }
            >
              Reset placement
            </button>
          </div>
          {weaveContentsId === active.id && (
            <>
              <h3 style={{ marginTop: 10 }}>Wire in 3D</h3>
              <div className="row">
                <label>Wire</label>
                <select
                  value={selectedStrand?.id ?? ''}
                  onChange={(e) => setSelectedStrand(e.target.value === '' ? null : e.target.value)}
                  style={{ flex: 1 }}
                >
                  <option value="">— pick a wire —</option>
                  {strandOptions.map((strand) => (
                    <option key={strand.id} value={strand.id}>
                      {strand.label} ⌀{strand.wireDiameterMm.toFixed(2)} · {strand.lengthMm.toFixed(1)} mm
                      {strand.handShaped ? ' · hand-shaped' : ''}
                    </option>
                  ))}
                </select>
              </div>
              {selectedStrand && (
                <>
                  <div className="row">
                    <label>Move X</label>
                    <input
                      className="mono"
                      type="number"
                      step={0.1}
                      data-testid="weave-strand-move-x"
                      value={moveEdit && moveEdit.kind === 'moveStrand' ? Number(moveEdit.dxMm.toFixed(3)) : 0}
                      onChange={(e) =>
                        editStrand({
                          kind: 'moveStrand',
                          strandKey: selectedStrand.key,
                          dxMm: Number(e.target.value),
                          dyMm: moveEdit && moveEdit.kind === 'moveStrand' ? moveEdit.dyMm : 0,
                          dzMm: moveEdit && moveEdit.kind === 'moveStrand' ? moveEdit.dzMm : 0
                        })
                      }
                      style={{ width: 72 }}
                    />
                    <label>Move Y</label>
                    <input
                      className="mono"
                      type="number"
                      step={0.1}
                      data-testid="weave-strand-move-y"
                      value={moveEdit && moveEdit.kind === 'moveStrand' ? Number(moveEdit.dyMm.toFixed(3)) : 0}
                      onChange={(e) =>
                        editStrand({
                          kind: 'moveStrand',
                          strandKey: selectedStrand.key,
                          dxMm: moveEdit && moveEdit.kind === 'moveStrand' ? moveEdit.dxMm : 0,
                          dyMm: Number(e.target.value),
                          dzMm: moveEdit && moveEdit.kind === 'moveStrand' ? moveEdit.dzMm : 0
                        })
                      }
                      style={{ width: 72 }}
                    />
                    <label>Move Z</label>
                    <input
                      className="mono"
                      type="number"
                      step={0.1}
                      data-testid="weave-strand-move-z"
                      value={moveEdit && moveEdit.kind === 'moveStrand' ? Number(moveEdit.dzMm.toFixed(3)) : 0}
                      onChange={(e) =>
                        editStrand({
                          kind: 'moveStrand',
                          strandKey: selectedStrand.key,
                          dxMm: moveEdit && moveEdit.kind === 'moveStrand' ? moveEdit.dxMm : 0,
                          dyMm: moveEdit && moveEdit.kind === 'moveStrand' ? moveEdit.dyMm : 0,
                          dzMm: Number(e.target.value)
                        })
                      }
                      style={{ width: 72 }}
                    />
                  </div>
                  <div className="row">
                    <label>Pull at</label>
                    <input
                      className="mono"
                      type="number"
                      step={0.05}
                      min={0}
                      max={1}
                      data-testid="weave-strand-pull-t"
                      value={pullEdit && pullEdit.kind === 'pullStrand' ? Number(pullEdit.t.toFixed(3)) : 0.5}
                      onChange={(e) =>
                        editStrand({
                          kind: 'pullStrand',
                          strandKey: selectedStrand.key,
                          t: Number(e.target.value),
                          dxMm: pullEdit && pullEdit.kind === 'pullStrand' ? pullEdit.dxMm : 0,
                          dyMm: pullEdit && pullEdit.kind === 'pullStrand' ? pullEdit.dyMm : 0,
                          dzMm: pullEdit && pullEdit.kind === 'pullStrand' ? pullEdit.dzMm : 0,
                          falloffMm: pullEdit && pullEdit.kind === 'pullStrand' ? pullEdit.falloffMm : 6
                        })
                      }
                      style={{ width: 72 }}
                    />
                    <label>Pull Z</label>
                    <input
                      className="mono"
                      type="number"
                      step={0.1}
                      data-testid="weave-strand-pull-z"
                      value={pullEdit && pullEdit.kind === 'pullStrand' ? Number(pullEdit.dzMm.toFixed(3)) : 0}
                      onChange={(e) =>
                        editStrand({
                          kind: 'pullStrand',
                          strandKey: selectedStrand.key,
                          t: pullEdit && pullEdit.kind === 'pullStrand' ? pullEdit.t : 0.5,
                          dxMm: pullEdit && pullEdit.kind === 'pullStrand' ? pullEdit.dxMm : 0,
                          dyMm: pullEdit && pullEdit.kind === 'pullStrand' ? pullEdit.dyMm : 0,
                          dzMm: Number(e.target.value),
                          falloffMm: pullEdit && pullEdit.kind === 'pullStrand' ? pullEdit.falloffMm : 6
                        })
                      }
                      style={{ width: 72 }}
                    />
                  </div>
                  <div className="row">
                    <button
                      style={{ flex: 1 }}
                      title="Undo every hand-made 3D edit of this wire"
                      onClick={() => {
                        if (!active) return;
                        const remaining = strandEdits.filter(
                          (edit) => !(edit.strandKey === selectedStrand.key)
                        );
                        for (const edit of strandEdits) {
                          if (edit.strandKey !== selectedStrand.key) continue;
                          if (edit.kind === 'moveStrand') {
                            dispatchCommand({
                              type: 'weave.setOverride',
                              projectId: project.id,
                              weaveId: active.id,
                              patch: {
                                kind: 'moveStrand',
                                strandKey: edit.strandKey,
                                dxMm: 0,
                                dyMm: 0,
                                dzMm: 0
                              },
                              at: new Date().toISOString()
                            } as never);
                          } else {
                            dispatchCommand({
                              type: 'weave.setOverride',
                              projectId: project.id,
                              weaveId: active.id,
                              patch: {
                                kind: 'pullStrand',
                                strandKey: edit.strandKey,
                                t: edit.t,
                                dxMm: 0,
                                dyMm: 0,
                                dzMm: 0,
                                falloffMm: edit.falloffMm
                              },
                              at: new Date().toISOString()
                            } as never);
                          }
                        }
                        void remaining;
                      }}
                    >
                      Clear the edits of this wire
                    </button>
                  </div>
                </>
              )}
            </>
          )}
          {activeTechnique === 'weave' && (
            <>
              <div className="row">
                <label>Pattern</label>
                <select
                  value={activeRecipe.source.kind === 'library' ? activeRecipe.source.patternId : 'plain'}
                  onChange={(e) =>
                    dispatchCommand({
                      type: 'weave.setParam',
                      projectId: project.id,
                      weaveId: active.id,
                      changes: {},
                      source: { kind: 'library', patternId: e.target.value as PatternId },
                      at: new Date().toISOString()
                    } as never)
                  }
                >
                  {PATTERN_LIBRARY.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="row">
                <label>Width</label>
                <input
                  className="mono"
                  type="number"
                  step={0.5}
                  value={activeRecipe.params.widthMm}
                  onChange={(e) => applyToActive({ widthMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Height</label>
                <input
                  className="mono"
                  type="number"
                  step={0.5}
                  value={activeRecipe.params.heightMm}
                  onChange={(e) => applyToActive({ heightMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Base Ø</label>
                <input
                  className="mono"
                  type="number"
                  step={0.05}
                  value={activeRecipe.params.baseWireMm}
                  onChange={(e) => applyToActive({ baseWireMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Weave Ø</label>
                <input
                  className="mono"
                  type="number"
                  step={0.05}
                  value={activeRecipe.params.weaveWireMm}
                  onChange={(e) => applyToActive({ weaveWireMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
            </>
          )}
          {activeTechnique === 'cord' && (
            <>
              <div className="row">
                <label>Length</label>
                <input
                  className="mono"
                  type="number"
                  step={1}
                  value={activeRecipe.params.lengthMm ?? CORD_DEFAULTS.lengthMm}
                  onChange={(e) => applyToActive({ lengthMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Strands</label>
                <input
                  className="mono"
                  type="number"
                  step={1}
                  min={2}
                  value={activeRecipe.params.strandCount ?? CORD_DEFAULTS.strandCount}
                  onChange={(e) => applyToActive({ strandCount: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Strand Ø</label>
                <input
                  className="mono"
                  type="number"
                  step={0.05}
                  value={activeRecipe.params.strandWireMm ?? CORD_DEFAULTS.strandWireMm}
                  onChange={(e) => applyToActive({ strandWireMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Core Ø</label>
                <input
                  className="mono"
                  type="number"
                  step={0.05}
                  value={activeRecipe.params.coreWireMm ?? 0}
                  onChange={(e) => applyToActive({ coreWireMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Lay length</label>
                <input
                  className="mono"
                  type="number"
                  step={0.5}
                  value={activeRecipe.params.layLengthMm ?? CORD_DEFAULTS.layLengthMm}
                  onChange={(e) => applyToActive({ layLengthMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Lay</label>
                <select
                  value={(activeRecipe.params.layDirection ?? 1) === 1 ? 'right' : 'left'}
                  onChange={(e) => applyToActive({ layDirection: e.target.value === 'left' ? -1 : 1 })}
                >
                  <option value="right">right-hand</option>
                  <option value="left">left-hand</option>
                </select>
              </div>
            </>
          )}
          {activeTechnique === 'shape' && (
            <>
              <div className="row">
                <label>Base wires</label>
                <input
                  className="mono"
                  type="number"
                  step={1}
                  min={1}
                  data-testid="weave-shape-base-wires"
                  value={activeRecipe.params.endCount}
                  onChange={(e) => applyToActive({ endCount: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
                <label>Stations</label>
                <input
                  className="mono"
                  type="number"
                  step={1}
                  min={1}
                  data-testid="weave-shape-stations"
                  value={activeRecipe.params.pickCount}
                  onChange={(e) => applyToActive({ pickCount: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Base Ø</label>
                <input
                  className="mono"
                  type="number"
                  step={0.05}
                  value={activeRecipe.params.baseWireMm}
                  onChange={(e) => applyToActive({ baseWireMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
                <label>Weave Ø</label>
                <input
                  className="mono"
                  type="number"
                  step={0.05}
                  value={activeRecipe.params.weaveWireMm}
                  onChange={(e) => applyToActive({ weaveWireMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Crossing</label>
                <select
                  value={activeRecipe.params.shapeMode ?? 'threading'}
                  data-testid="weave-shape-mode"
                  onChange={(e) =>
                    applyToActive({ shapeMode: e.target.value as 'threading' | 'crossing' })
                  }
                >
                  <option value="threading">threading — inside and outside</option>
                  <option value="crossing">crossing — over and under</option>
                </select>
              </div>
              <div className="row">
                <label>Stack pitch</label>
                <input
                  className="mono"
                  type="number"
                  step={0.1}
                  min={0}
                  data-testid="weave-shape-stack-pitch"
                  value={activeRecipe.params.stackPitchMm ?? defaultStackPitch}
                  onChange={(e) => applyToActive({ stackPitchMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
                <label>Nest step</label>
                <input
                  className="mono"
                  type="number"
                  step={0.1}
                  min={0}
                  value={activeRecipe.params.nestStepMm ?? defaultStackPitch}
                  onChange={(e) => applyToActive({ nestStepMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <label className="row">
                <label>Follow the sketch</label>
                <input
                  type="checkbox"
                  checked={activeRecipe.params.followSketch ?? false}
                  onChange={(e) => applyToActive({ followSketch: e.target.checked })}
                />
                <span style={{ color: 'var(--muted)' }}>re-read the shape when it is rebuilt</span>
              </label>
              <h3 style={{ marginTop: 10 }}>Base wires</h3>
              <div className="row">
                <label>at</label>
                <input
                  className="mono"
                  type="number"
                  step={0.05}
                  min={0}
                  max={1}
                  value={shapeTool.at}
                  onChange={(e) => setShapeTool({ ...shapeTool, at: Number(e.target.value) })}
                  style={{ width: 58 }}
                />
                <label>loop ⌀</label>
                <input
                  className="mono"
                  type="number"
                  step={0.1}
                  min={0.2}
                  value={shapeTool.radiusMm}
                  onChange={(e) => setShapeTool({ ...shapeTool, radiusMm: Number(e.target.value) })}
                  style={{ width: 58 }}
                />
                <label>wave</label>
                <input
                  className="mono"
                  type="number"
                  step={0.1}
                  value={shapeTool.amplitudeMm}
                  onChange={(e) => setShapeTool({ ...shapeTool, amplitudeMm: Number(e.target.value) })}
                  style={{ width: 58 }}
                />
              </div>
              {baseStrands.map((strand) => {
                const op = wireShapeOps.find((existing) => existing.end === strand.index);
                return (
                  <div
                    key={strand.id}
                    style={{ borderTop: '1px solid var(--line)', marginTop: 4, paddingTop: 4 }}
                  >
                    <div className="row">
                      <span>base wire {strand.index + 1}</span>
                      <span className="mono" style={{ marginLeft: 'auto' }}>
                        {strand.lengthMm.toFixed(1)} mm
                      </span>
                    </div>
                    <div className="row">
                      <button
                        style={{ flex: 1 }}
                        title="Put a loop into this wire"
                        onClick={() => shapeWire(strand.index, 'loop')}
                      >
                        loop
                      </button>
                      <button
                        style={{ flex: 1 }}
                        title="Ripple a stretch of this wire"
                        onClick={() => shapeWire(strand.index, 'wave')}
                      >
                        wave
                      </button>
                      <button
                        style={{ flex: 1 }}
                        disabled={ctx.selectedIds.length === 0}
                        title="Bend this wire into the curve you drew on the canvas"
                        onClick={() => replaceWire(strand.index)}
                      >
                        drawn curve
                      </button>
                      {op && (
                        <button
                          title="Take the shape out of this wire again"
                          onClick={() => clearWireShape(strand.index, op.kind)}
                        >
                          clear
                        </button>
                      )}
                    </div>
                    {op && (
                      <div style={{ color: 'var(--muted)', fontSize: 10 }}>
                        {op.kind === 'loop'
                          ? `a loop of ${op.radiusMm.toFixed(1)} mm at ${op.t.toFixed(2)} along the wire`
                          : `a wave of ${op.amplitudeMm.toFixed(1)} mm at ${op.t.toFixed(2)} along the wire`}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
          {activeTechnique === 'whip' && (
            <>
              <div className="row">
                <label>Core Ø</label>
                <input
                  className="mono"
                  type="number"
                  step={0.05}
                  value={activeRecipe.params.coreWireMm ?? WHIP_DEFAULTS.coreWireMm}
                  onChange={(e) => applyToActive({ coreWireMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Whip Ø</label>
                <input
                  className="mono"
                  type="number"
                  step={0.05}
                  value={activeRecipe.params.whipWireMm ?? WHIP_DEFAULTS.whipWireMm}
                  onChange={(e) => applyToActive({ whipWireMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Pitch</label>
                <input
                  className="mono"
                  type="number"
                  step={0.05}
                  value={activeRecipe.params.pitchMm ?? WHIP_DEFAULTS.pitchMm}
                  onChange={(e) => applyToActive({ pitchMm: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
              <div className="row">
                <label>Turns</label>
                <input
                  className="mono"
                  type="number"
                  step={1}
                  min={0}
                  value={activeRecipe.params.turns ?? WHIP_DEFAULTS.turns}
                  onChange={(e) => applyToActive({ turns: Number(e.target.value) })}
                  style={{ width: 72 }}
                />
              </div>
            </>
          )}
          {/* The interlacement itself is shown at the top of the panel; here
              the solved plan of the panel is drawn. */}
          <WeavePlanPreview solved={activeSolved.weave} />
          {activeTechnique === 'weave' && (
            <>
              <h3 style={{ marginTop: 10 }}>Rows and columns</h3>
          <div className="row">
            <button
              style={{ flex: 1 }}
              title="Add one more pick at the end"
              onClick={() => {
                const rows = activeSolved.matrix.rows;
                const last = rows[rows.length - 1] ?? '';
                const row = [...last].map((state) => (state === 'U' ? 'D' : 'U')).join('');
                dispatchCommand({
                  type: 'weave.setOverride',
                  projectId: project.id,
                  weaveId: active.id,
                  patch: { kind: 'addPick', index: rows.length, row },
                  at: new Date().toISOString()
                } as never);
              }}
            >
              + pick
            </button>
            <button
              style={{ flex: 1 }}
              title="Add one more base wire at the end"
              onClick={() => {
                const rows = activeSolved.matrix.rows;
                const column = rows.map((row) => (row[row.length - 1] === 'U' ? 'D' : 'U')).join('');
                dispatchCommand({
                  type: 'weave.setOverride',
                  projectId: project.id,
                  weaveId: active.id,
                  patch: { kind: 'addEnd', index: activeSolved.matrix.endCount, column },
                  at: new Date().toISOString()
                } as never);
              }}
            >
              + base wire
            </button>
          </div>
          <div className="row">
            <button
              style={{ flex: 1 }}
              title="Remove the last pick"
              onClick={() =>
                dispatchCommand({
                  type: 'weave.setOverride',
                  projectId: project.id,
                  weaveId: active.id,
                  patch: { kind: 'removePick', pick: activeSolved.matrix.pickCount - 1 },
                  at: new Date().toISOString()
                } as never)
              }
            >
              − pick
            </button>
            <button
              style={{ flex: 1 }}
              title="Remove the last base wire"
              onClick={() =>
                dispatchCommand({
                  type: 'weave.setOverride',
                  projectId: project.id,
                  weaveId: active.id,
                  patch: { kind: 'removeEnd', end: activeSolved.matrix.endCount - 1 },
                  at: new Date().toISOString()
                } as never)
              }
            >
              − base wire
            </button>
          </div>
            </>
          )}
          <div className="row">
            <button
              style={{ flex: 1 }}
              title="Add the selected drawn curves as wires on top of the weave"
              disabled={ctx.selectedIds.length === 0}
              onClick={() => {
                const wireDiameterMm =
                  activeTechnique === 'cord'
                    ? (activeRecipe.params.strandWireMm ?? CORD_DEFAULTS.strandWireMm)
                    : activeTechnique === 'whip'
                      ? (activeRecipe.params.whipWireMm ?? WHIP_DEFAULTS.whipWireMm)
                      : activeRecipe.params.weaveWireMm;
                const selected = ctx.curves.filter((curve) => ctx.selectedIds.includes(curve.id));
                selected.forEach((curve, index) => {
                  const points = curve.points.map((point) => ({ x: point.x, y: point.y, z: 0 }));
                  if (points.length < 2) return;
                  const elements = points.slice(1).map((point, i) => ({
                    kind: 'line' as const,
                    from: points[i],
                    to: point
                  }));
                  const lengthMm = elements.reduce(
                    (sum, element) =>
                      sum +
                      Math.hypot(
                        element.to.x - element.from.x,
                        element.to.y - element.from.y,
                        element.to.z - element.from.z
                      ),
                    0
                  );
                  dispatchCommand({
                    type: 'weave.setOverride',
                    projectId: project.id,
                    weaveId: active.id,
                    patch: {
                      kind: 'addPath',
                      addition: {
                        id: `${active.id}_drawn_${index}_${curve.id}`,
                        role: 'weft',
                        wireDiameterMm,
                        path: { lengthMm, elements }
                      }
                    },
                    at: new Date().toISOString()
                  } as never);
                });
              }}
            >
              Add drawn wires ({ctx.selectedIds.length})
            </button>
          </div>

          <h3 style={{ marginTop: 10 }}>Physical test</h3>
          {verification && (
            <div className="row">
              <span>Status</span>
              <span style={{ marginLeft: 'auto', color: verification.verified ? '#8bf0b0' : 'var(--muted)' }}>
                {verification.verified ? 'verified on the bench' : 'predictions only'}
              </span>
            </div>
          )}
          {verification && !verification.verified && (
            <div style={{ color: 'var(--muted)', fontSize: 11, marginBottom: 4 }}>{verification.reason}</div>
          )}
          <div className="row">
            <label>Wire batch</label>
            <select
              value={active.materialBatchId ?? ''}
              title="The batch the panel is cut from; a tested batch validates the panel"
              onChange={(e) =>
                dispatchCommand({
                  type: 'weave.setMaterialBatch',
                  projectId: project.id,
                  weaveId: active.id,
                  materialBatchId: e.target.value || undefined,
                  at: new Date().toISOString()
                } as never)
              }
            >
              <option value="">none</option>
              {Object.values(project.materials).map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.productName} · {batch.lot}
                </option>
              ))}
            </select>
          </div>
          <div className="row">
            <label>Measure</label>
            <select
              value={measurementDef?.kind ?? ''}
              onChange={(e) => setQuantity(e.target.value as WeaveMeasurementKind)}
            >
              {activeMeasurements.map((entry) => (
                <option key={entry.kind} value={entry.kind}>
                  {entry.label}
                </option>
              ))}
            </select>
          </div>
          {measurementDef && (
            <div style={{ color: 'var(--muted)', fontSize: 11, marginBottom: 4 }}>{measurementDef.how}</div>
          )}
          {predicted && (
            <div className="row">
              <span>Predicted</span>
              <span className="mono" style={{ marginLeft: 'auto' }}>
                {predicted.value.toFixed(2)} mm
              </span>
            </div>
          )}
          <div className="row">
            <button
              style={{ width: '100%' }}
              disabled={!active.materialBatchId}
              title={
                active.materialBatchId
                  ? 'Create a test piece that measures this quantity on the bench'
                  : 'Pick a wire batch first'
              }
              onClick={makeTestPiece}
            >
              Make a test piece
            </button>
          </div>
          {weaveSpecimens.map((specimen) => {
            const results = Object.values(project.testResults).filter(
              (result) => result.specimenId === specimen.id
            );
            const def = specimen.quantity ? WEAVE_MEASUREMENTS.find((entry) => entry.kind === specimen.quantity) : undefined;
            return (
              <div key={specimen.id} style={{ borderTop: '1px solid var(--line)', marginTop: 6, paddingTop: 6 }}>
                <div>{def?.label ?? specimen.description}</div>
                <div className="row">
                  <span style={{ color: 'var(--muted)' }}>expected</span>
                  <span className="mono" style={{ marginLeft: 'auto' }}>
                    {specimen.expected ? `${specimen.expected.value.toFixed(2)} mm` : '—'}
                  </span>
                </div>
                {results.map((result) => (
                  <div className="row" key={result.id}>
                    <span style={{ color: 'var(--muted)' }}>measured</span>
                    <span className="mono" style={{ marginLeft: 'auto' }}>
                      {result.measuredValue.toFixed(2)} mm{' '}
                      {result.accepted ? (
                        <span style={{ color: '#8bf0b0' }}>accepted</span>
                      ) : (
                        <span className="warn">
                          {result.error !== undefined ? `off by ${result.error.toFixed(2)} mm` : 'not accepted'}
                        </span>
                      )}
                    </span>
                  </div>
                ))}
                <div className="row">
                  <input
                    className="mono"
                    type="number"
                    step={0.05}
                    placeholder="measured mm"
                    value={measured[specimen.id] ?? ''}
                    onChange={(e) => setMeasured({ ...measured, [specimen.id]: e.target.value })}
                    style={{ width: 90 }}
                  />
                  <button style={{ marginLeft: 6 }} onClick={() => recordResult(specimen.id)}>
                    Record
                  </button>
                </div>
              </div>
            );
          })}
          <div className="row" style={{ marginTop: 6 }}>
            <button
              style={{ width: '100%' }}
              disabled={!acceptedResult}
              title={
                acceptedResult
                  ? 'The bench confirmed the prediction — label the panel as manufacturing validated'
                  : 'Record an accepted physical test result first'
              }
              onClick={promote}
            >
              Mark as ManufacturingValidated
            </button>
          </div>

          <h3 style={{ marginTop: 10 }}>Cut list</h3>
          {weaveCutList(activeSolved.weave).map((entry) => (
            <div className="row" key={entry.id}>
              <span>{entry.count}×</span>
              <span className="mono">Ø{entry.wireDiameterMm}</span>
              <span className="mono" style={{ marginLeft: 'auto' }}>
                {entry.lengthMm.toFixed(1)} mm
                {entry.lengthMm - entry.minLengthMm > 0.05 ? ` (${entry.minLengthMm.toFixed(1)}–${entry.lengthMm.toFixed(1)})` : ''}
              </span>
            </div>
          ))}

          <h3 style={{ marginTop: 10 }}>Assembly</h3>
          <ol style={{ paddingLeft: 16, margin: 0 }}>
            {weaveAssemblySteps(activeSolved.weave).map((step) => (
              <li key={step.step} style={{ marginBottom: 4 }}>
                <strong>{step.title}.</strong> {step.detail}
                {step.warning && <div className="warn">{step.warning}</div>}
              </li>
            ))}
          </ol>

          <h3 style={{ marginTop: 10 }}>Checks</h3>
          <DiagnosticList diagnostics={activeSolved.diagnostics} />

          <div className="row" style={{ marginTop: 8 }}>
            {hasHandEdits(active.overrides) && (
              <button
                style={{ width: '100%' }}
                title="Throw away the hand-made edits and go back to the parametric recipe"
                onClick={() =>
                  dispatchCommand({
                    type: 'weave.resolve',
                    projectId: project.id,
                    weaveId: active.id,
                    clearOverrides: true,
                    at: new Date().toISOString()
                  } as never)
                }
              >
                Reset hand edits
              </button>
            )}
            <button
              style={{ width: '100%' }}
              onClick={() =>
                dispatchCommand({
                  type: 'weave.remove',
                  projectId: project.id,
                  weaveId: active.id,
                  at: new Date().toISOString()
                } as never)
              }
            >
              Remove weave
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export const weavePanel: PanelDefinition = {
  id: 'weave',
  region: 'inspector',
  order: 10,
  // The weaving controls are a working surface of their own: they own the
  // "Weave" tab of the right panel, so they are always reachable — a maker
  // must be able to start a weave without having a weave first.
  isVisible: () => featureEnabled('weaveGenerator'),
  render: (ctx) => <WeavePanel ctx={ctx} />
};
