import React, { useMemo, useState } from 'react';
import type { PanelContext, PanelDefinition } from './registry';
import type { WeaveObject } from '../../domain/objects';
import { PATTERN_LIBRARY, findPattern, type PatternId } from '../../weave/patterns/library';
import { buildRecipe, emptyOverrides, solveRecipe } from '../../weave/recipe';
import { parseDraft } from '../../weave/draft/parse';
import { formatDraft } from '../../weave/draft/parse';
import { weaveAssemblySteps, weaveCutList } from '../../weave/instructions';
import type { WeaveDiagnostic } from '../../weave/matrix/rules';
import type { WeaveRecipeParams } from '../../weave/recipe';
import type { WeaveOverrides } from '../../weave/recipe';
import { featureEnabled } from '../../platform/features';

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

/** Small drawing of the interlacement: filled = base wire over. */
function DraftPreview({ rows, cellPx = 7 }: { rows: string[]; cellPx?: number }) {
  if (rows.length === 0) return null;
  const width = Math.max(...rows.map((row) => row.length));
  return (
    <svg
      width={width * cellPx}
      height={rows.length * cellPx}
      viewBox={`0 0 ${width * cellPx} ${rows.length * cellPx}`}
      data-testid="weave-draft-preview"
      style={{ background: '#0c0e12', border: '1px solid var(--line)', borderRadius: 3 }}
    >
      {rows.map((row, pick) =>
        [...row].map((state, end) => (
          <rect
            key={`${pick}:${end}`}
            x={end * cellPx}
            y={pick * cellPx}
            width={cellPx - 0.5}
            height={cellPx - 0.5}
            fill={state === 'U' ? '#e8b04b' : '#243040'}
            stroke="#0c0e12"
            strokeWidth={0.4}
          />
        ))
      )}
    </svg>
  );
}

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
  const active = weaves.find((weave) => weave.id === activeId) ?? weaves[0];

  const [pattern, setPattern] = useState<PatternId>('twill2');
  const [seedText, setSeedText] = useState('1234');
  const [draftText, setDraftText] = useState('');
  const [params, setParams] = useState<WeaveRecipeParams>(DEFAULTS);

  const preview = useMemo(() => {
    try {
      const source = draftText.trim()
        ? { kind: 'draft' as const, draft: parseDraft(draftText) }
        : seedText.trim() !== ''
          ? { kind: 'random' as const, seed: Number(seedText) || 0 }
          : { kind: 'library' as const, patternId: pattern };
      const recipe = buildRecipe(source, params);
      const solved = solveRecipe(recipe, emptyOverrides());
      return { recipe, solved, error: null as string | null };
    } catch (error) {
      return { recipe: null, solved: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [pattern, seedText, draftText, params]);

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
    dispatchCommand({
      type: 'weave.generate',
      projectId: project.id,
      version: 2,
      name: `Weave ${params.endCount}x${params.pickCount}`,
      widthMm: params.widthMm,
      heightMm: params.heightMm,
      warpCount: params.endCount,
      weftCount: params.pickCount,
      wireDiameterMm: params.baseWireMm,
      baseWireMm: params.baseWireMm,
      weaveWireMm: params.weaveWireMm,
      bendFactor: params.bendFactor,
      clearanceMm: params.clearanceMm,
      tailMm: params.tailMm,
      allowBow: params.allowBow,
      cylinderRadiusMm: params.cylinderRadiusMm ?? undefined,
      pattern,
      seed: seedText.trim() !== '' && !draftText.trim() ? Number(seedText) || 0 : undefined,
      draft: draftText.trim() ? parseDraft(draftText) : undefined,
      at: new Date().toISOString()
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

  const activeRecipe = active?.recipe;
  const activeSolved = activeRecipe ? solveRecipe(activeRecipe, active.overrides ?? emptyOverrides()) : null;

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
              onClick={() => setActiveId(weave.id)}
            >
              {weave.name}
            </button>
          ))}
        </div>
      )}

      {/* ---- new weave ---- */}
      <div className="panel-section">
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
        {numberField('Bend ×Ø', 'bendFactor', 0.1, 0.5)}
        {numberField('Clearance', 'clearanceMm', 0.01, 0)}
        {numberField('Tail', 'tailMm', 0.5, 0)}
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

        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div style={{ marginTop: 6 }}>
            {preview.recipe && <DraftPreview rows={preview.recipe.matrix.rows} />}
            {preview.error && <div className="error">{preview.error}</div>}
          </div>
          <div style={{ marginLeft: 8, color: 'var(--muted)', fontSize: 11 }}>
            {preview.solved && (
              <>
                <div>{preview.solved.weave.actualHeightMm.toFixed(1)} mm tall</div>
                <div>{preview.solved.weave.transitionGapMm.toFixed(2)} mm gap at the dive</div>
                <div>bend {preview.solved.weave.transitionBendFactor.toFixed(2)}× Ø</div>
              </>
            )}
          </div>
        </div>
        <button style={{ width: '100%' }} onClick={createWeave}>
          Create weave
        </button>
      </div>

      {/* ---- selected weave ---- */}
      {active && activeRecipe && activeSolved && (
        <div className="panel-section">
          <h3>{active.name}</h3>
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
          <DraftPreview rows={activeSolved.matrix.rows} />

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
          <div className="row">
            <button
              style={{ flex: 1 }}
              title="Add the selected drawn curves as wires on top of the weave"
              disabled={ctx.selectedIds.length === 0}
              onClick={() => {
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
                        wireDiameterMm: activeRecipe.params.weaveWireMm,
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
  isVisible: () => featureEnabled('weaveGenerator'),
  render: (ctx) => <WeavePanel ctx={ctx} />
};
