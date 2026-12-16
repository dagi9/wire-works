import React, { useMemo, useState } from 'react';
import type { RenderedCurve } from './sketchGeometry';
import { useAppStore } from './store';
import { degreesToRadians, radiansToDegrees } from '../domain/units';
import type { ArcSegment, CurveSegment } from '../geometry/curves';
import { formatLengthMm } from '../domain/units';
import { evaluateParameters } from '../math/expressions';
import { minimumBendRadiusMm } from '../domain/checks';
import { minimumBendRadiusPrediction, wrapAllowancePrediction } from '../domain/wireMechanics';
import { DEFAULT_WIRE_DIAMETER_MM } from '../domain/makeability';
import { CURVE_SPLIT_POSITION_ERROR, DEFAULT_CURVE_SPLIT_T, isValidCurveSplitPosition } from '../geometry/curveEdit';

const WIRE_PRESETS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1.0, 1.2, 1.6, 2.0];

interface FieldDef {
  key: string;
  label: string;
  value: number;
  apply: (seg: CurveSegment, v: number) => CurveSegment;
}

function fieldsFor(segment: CurveSegment): FieldDef[] {
  switch (segment.type) {
    case 'line':
      return [
        { key: 'sx', label: 'Start X', value: segment.start.x, apply: (s, v) => ({ ...(s as typeof segment), start: { ...(s as typeof segment).start, x: v } }) },
        { key: 'sy', label: 'Start Y', value: segment.start.y, apply: (s, v) => ({ ...(s as typeof segment), start: { ...(s as typeof segment).start, y: v } }) },
        { key: 'ex', label: 'End X', value: segment.end.x, apply: (s, v) => ({ ...(s as typeof segment), end: { ...(s as typeof segment).end, x: v } }) },
        { key: 'ey', label: 'End Y', value: segment.end.y, apply: (s, v) => ({ ...(s as typeof segment), end: { ...(s as typeof segment).end, y: v } }) }
      ];
    case 'cubic':
      return [
        { key: 'p0x', label: 'Anchor X', value: segment.p0.x, apply: (s, v) => ({ ...(s as typeof segment), p0: { ...(s as typeof segment).p0, x: v } }) },
        { key: 'p0y', label: 'Anchor Y', value: segment.p0.y, apply: (s, v) => ({ ...(s as typeof segment), p0: { ...(s as typeof segment).p0, y: v } }) },
        { key: 'p1x', label: 'Handle out X', value: segment.p1.x, apply: (s, v) => ({ ...(s as typeof segment), p1: { ...(s as typeof segment).p1, x: v } }) },
        { key: 'p1y', label: 'Handle out Y', value: segment.p1.y, apply: (s, v) => ({ ...(s as typeof segment), p1: { ...(s as typeof segment).p1, y: v } }) },
        { key: 'p2x', label: 'Handle in X', value: segment.p2.x, apply: (s, v) => ({ ...(s as typeof segment), p2: { ...(s as typeof segment).p2, x: v } }) },
        { key: 'p2y', label: 'Handle in Y', value: segment.p2.y, apply: (s, v) => ({ ...(s as typeof segment), p2: { ...(s as typeof segment).p2, y: v } }) },
        { key: 'p3x', label: 'End X', value: segment.p3.x, apply: (s, v) => ({ ...(s as typeof segment), p3: { ...(s as typeof segment).p3, x: v } }) },
        { key: 'p3y', label: 'End Y', value: segment.p3.y, apply: (s, v) => ({ ...(s as typeof segment), p3: { ...(s as typeof segment).p3, y: v } }) }
      ];
    case 'arc':
      return [
        { key: 'cx', label: 'Center X', value: segment.center.x, apply: (s, v) => ({ ...(s as ArcSegment), center: { ...(s as ArcSegment).center, x: v } }) },
        { key: 'cy', label: 'Center Y', value: segment.center.y, apply: (s, v) => ({ ...(s as ArcSegment), center: { ...(s as ArcSegment).center, y: v } }) },
        { key: 'r', label: 'Radius', value: segment.radiusMm, apply: (s, v) => ({ ...(s as ArcSegment), radiusMm: v }) },
        { key: 'sa', label: 'Start angle °', value: radiansToDegrees(segment.startAngleRad), apply: (s, v) => ({ ...(s as ArcSegment), startAngleRad: degreesToRadians(v) }) },
        { key: 'sw', label: 'Sweep °', value: radiansToDegrees(segment.sweepAngleRad), apply: (s, v) => ({ ...(s as ArcSegment), sweepAngleRad: degreesToRadians(v) }) }
      ];
  }
}

function NumberField({ label, value, onCommit, unit }: { label: string; value: number; onCommit: (v: number) => void; unit?: string }) {
  const [draft, setDraft] = useState(() => String(round3(value)));
  const [editing, setEditing] = useState(false);
  const commit = () => {
    const parsed = Number(draft);
    setEditing(false);
    if (Number.isFinite(parsed) && parsed !== value) onCommit(parsed);
    else setDraft(String(round3(value)));
  };
  return (
    <label className="num-field">
      <span>{label}</span>
      <input
        type="number"
        step="0.1"
        value={editing ? draft : String(round3(value))}
        onFocus={() => { setDraft(String(round3(value))); setEditing(true); }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
            e.currentTarget.blur();
          }
        }}
        aria-label={label}
      />
      {unit && <em>{unit}</em>}
    </label>
  );
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

export function CurveInspector({ curve }: { curve: RenderedCurve }) {
  const dispatchCommand = useAppStore((s) => s.dispatchCommand);
  const clearSelection = useAppStore((s) => s.clearSelection);
  const setSelection = useAppStore((s) => s.setSelection);
  const projectId = useAppStore((s) => s.doc.project.id);
  const parameters = useAppStore((s) => s.doc.project.parameters);
  const materials = useAppStore((s) => s.doc.project.materials);
  const calibrations = useAppStore((s) => s.doc.project.calibrations);
  const sketchId = curve.sketchId;

  const commit = (segment: CurveSegment) => {
    dispatchCommand({ type: 'curve.setSegments', projectId, sketchId, segments: [{ curveId: curve.id, segment }], at: new Date().toISOString() } as never);
  };

  const fields = fieldsFor(curve.segment);
  const wireValue = curve.wireDiameterMm;
  const [splitPosition, setSplitPosition] = useState(String(DEFAULT_CURVE_SPLIT_T));
  const [splitError, setSplitError] = useState<string | null>(null);

  // Always-on makeability numbers (E22-T7): effective wire, modelled bend,
  // required bend radius for the temper in use and the wrap allowance.
  const effectiveWireMm = useMemo(() => {
    if (curve.wireDiameterMm !== undefined) return curve.wireDiameterMm;
    const evaluated = evaluateParameters(parameters);
    return evaluated.wireDiameter?.value ?? DEFAULT_WIRE_DIAMETER_MM;
  }, [curve.wireDiameterMm, parameters]);

  const bendRadiusMm = useMemo(() => minimumBendRadiusMm(curve.segment), [curve.segment]);

  const bendPrediction = useMemo(() => {
    try {
      return minimumBendRadiusPrediction({
        batch: Object.values(materials)[0],
        calibration: Object.values(calibrations)[0],
        diameterMm: effectiveWireMm
      });
    } catch {
      return null;
    }
  }, [materials, calibrations, effectiveWireMm]);

  const wrapPrediction = useMemo(() => wrapAllowancePrediction(effectiveWireMm), [effectiveWireMm]);

  return (
    <div className="curve-inspector">
      <div className="row"><label>Curve</label><span className="mono">{curve.id.slice(-8)}</span></div>
      <div className="row"><label>Kind</label><span>{curve.kind}{curve.closed ? ' · closed' : ''}</span></div>
      <div className="row"><label>Centreline</label><span>{formatLengthMm(curve.lengthMm)}</span></div>
      <div className="row" data-testid="curve-wire-diameter">
        <label>Wire Ø</label>
        <span>{formatLengthMm(effectiveWireMm)}</span>
      </div>
      <div className="row" data-testid="curve-bend-radius">
        <label>Bend R</label>
        <span>{Number.isFinite(bendRadiusMm) ? formatLengthMm(bendRadiusMm) : 'straight'}</span>
      </div>
      <div className="row" data-testid="curve-min-bend-radius">
        <label>Min bend R</label>
        <span>
          {bendPrediction ? (
            <>
              {formatLengthMm(bendPrediction.value)} <em>({bendPrediction.confidence})</em>
            </>
          ) : (
            <span style={{ color: 'var(--muted)' }}>needs a wire diameter</span>
          )}
        </span>
      </div>
      <div className="row" data-testid="curve-wrap-allowance">
        <label>Wrap allowance</label>
        <span>
          {formatLengthMm(wrapPrediction.value)} <em>({wrapPrediction.confidence})</em>
        </span>
      </div>
      <div className="num-grid">
        {fields.map((f) => (
          <NumberField
            key={f.key}
            label={f.label}
            value={f.value}
            onCommit={(v) => {
              const segment = f.apply(curve.segment, v);
              if (segment.type === 'arc' && (!Number.isFinite(segment.radiusMm) || segment.radiusMm <= 0)) return;
              commit(segment);
            }}
            unit="mm"
          />
        ))}
      </div>
      <div className="row">
        <label htmlFor="wire-override">Wire Ø override</label>
        <select
          id="wire-override"
          value={wireValue === undefined ? 'inherit' : String(wireValue)}
          onChange={(e) => {
            const raw = e.target.value;
            dispatchCommand({
              type: 'curve.setWireDiameter',
              projectId,
              sketchId,
              curveId: curve.id,
              diameterMm: raw === 'inherit' ? undefined : Number(raw),
              at: new Date().toISOString()
            } as never);
          }}
        >
          <option value="inherit">inherit parameter</option>
          {WIRE_PRESETS.map((d) => (
            <option key={d} value={d}>{d} mm</option>
          ))}
        </select>
      </div>
      <div className="row">
        <label htmlFor="curve-split-position">Split position</label>
        <input
          id="curve-split-position"
          type="number"
          min="0.001"
          max="0.999"
          step="0.001"
          value={splitPosition}
          onChange={(event) => {
            setSplitPosition(event.target.value);
            setSplitError(null);
          }}
        />
        <button
          disabled={curve.kind === 'arc'}
          title="Split the curve at the chosen parametric position"
          onClick={() => {
            const position = Number(splitPosition);
            if (!isValidCurveSplitPosition(position)) {
              setSplitError(CURVE_SPLIT_POSITION_ERROR);
              return;
            }
            setSplitError(null);
            dispatchCommand({ type: 'curve.split', projectId, sketchId, curveId: curve.id, t: position, at: new Date().toISOString() } as never);
          }}
        >
          Split curve
        </button>
        {splitError && <span className="error">{splitError}</span>}
      </div>
      <div className="row" style={{ gap: 6 }}>
        <button
          style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}
          onClick={() => {
            dispatchCommand({ type: 'curve.remove', projectId, sketchId, curveId: curve.id, at: new Date().toISOString() } as never);
            clearSelection();
            setSelection([]);
          }}
        >
          Delete curve
        </button>
      </div>
    </div>
  );
}
