import React, { useState } from 'react';
import type { RenderedCurve } from './sketchGeometry';
import { useAppStore } from './store';
import { degreesToRadians, radiansToDegrees } from '../domain/units';
import type { ArcSegment, CurveSegment } from '../geometry/curves';
import { formatLengthMm } from '../domain/units';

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
        { key: 'r', label: 'Radius', value: segment.radiusMm, apply: (s, v) => ({ ...(s as ArcSegment), radiusMm: Math.max(0.05, v) }) },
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
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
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
  const sketchId = curve.sketchId;

  const commit = (segment: CurveSegment) => {
    dispatchCommand({ type: 'curve.setSegments', projectId, sketchId, segments: [{ curveId: curve.id, segment }], at: new Date().toISOString() } as never);
  };

  const fields = fieldsFor(curve.segment);
  const wireValue = curve.wireDiameterMm;

  return (
    <div className="curve-inspector">
      <div className="row"><label>Curve</label><span className="mono">{curve.id.slice(-8)}</span></div>
      <div className="row"><label>Kind</label><span>{curve.kind}{curve.closed ? ' · closed' : ''}</span></div>
      <div className="row"><label>Centreline</label><span>{formatLengthMm(curve.lengthMm)}</span></div>
      <div className="num-grid">
        {fields.map((f) => (
          <NumberField key={f.key} label={f.label} value={f.value} onCommit={(v) => commit(f.apply(curve.segment, v))} unit="mm" />
        ))}
      </div>
      <div className="row">
        <label htmlFor="wire-override">Wire Ø</label>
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
      <div className="row" style={{ gap: 6 }}>
        <button
          disabled={curve.kind === 'arc'}
          title="Split at the parametric midpoint (arcs split later)"
          onClick={() => dispatchCommand({ type: 'curve.split', projectId, sketchId, curveId: curve.id, t: 0.5, at: new Date().toISOString() } as never)}
        >
          Split @ mid
        </button>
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
