import React, { useEffect, useMemo, useState } from 'react';
import type { Command } from '../document/commands';
import type { ComponentObject, ComponentSpec } from '../domain/components';
import {
  beadPassableWireMaxMm,
  componentBoundsMm,
  componentCentreMm,
  stoneSeatClearanceMm,
  stoneSeatRequiredWidthMm
} from '../domain/components';
import type { ObjectId } from '../domain/ids';
import { evaluateParameters } from '../math/expressions';
import { DEFAULT_WIRE_DIAMETER_MM } from '../domain/makeability';
import { useAppStore } from './store';

/**
 * E21 component inspector.
 *
 * Every edit is a `component.update` command, so the change is replayable and
 * undoable. Invalid values are rejected inline — never silently clamped.
 */

export interface ComponentInspectorProps {
  component: ComponentObject;
  projectId: ObjectId;
  /** Returns false when the command was rejected (the reason lands in the status bar). */
  dispatchCommand: (command: Command) => boolean;
}

interface NumberFieldProps {
  label: string;
  value: number;
  /** Extra validation beyond "positive finite number". */
  validate?: (value: number) => string | null;
  onCommit: (value: number) => void;
}

function NumberField({ label, value, validate, onCommit }: NumberFieldProps) {
  const [draft, setDraft] = useState(() => String(value));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = Number(draft);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError(`${label} must be a positive number`);
      return;
    }
    const custom = validate?.(parsed) ?? null;
    if (custom) {
      setError(custom);
      return;
    }
    setError(null);
    onCommit(parsed);
  };

  return (
    <div className="row">
      <label>{label}</label>
      <input
        className="mono"
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
      {error && <span className="error">{error}</span>}
    </div>
  );
}

/** Build the creation spec of a component (used by Duplicate). */
export function componentSpecOf(component: ComponentObject, name = component.name, offsetMm = 0): ComponentSpec {
  const position = { x: component.position.x + offsetMm, y: component.position.y + offsetMm };
  switch (component.type) {
    case 'stone':
      return {
        kind: 'stone',
        name,
        position,
        widthMm: component.widthMm,
        heightMm: component.heightMm,
        depthMm: component.depthMm,
        facetCount: component.facetCount,
        settingType: component.settingType
      };
    case 'bead':
      return {
        kind: 'bead',
        name,
        position,
        outerDiameterMm: component.outerDiameterMm,
        holeDiameterMm: component.holeDiameterMm,
        material: component.material,
        opacity: component.opacity
      };
    case 'resin':
      return {
        kind: 'resin',
        name,
        position,
        widthMm: component.widthMm,
        heightMm: component.heightMm,
        depthMm: component.depthMm,
        layerCount: component.layerCount,
        cureSchedule: component.cureSchedule
      };
    case 'finding':
      return {
        kind: 'finding',
        name,
        position,
        findingType: component.findingType,
        wireDiameterMm: component.wireDiameterMm,
        lengthMm: component.lengthMm,
        holeDiameterMm: component.holeDiameterMm
      };
  }
}

/** The numeric fields of a component that a project parameter can drive. */
export function bindableComponentFields(component: ComponentObject): { field: string; label: string }[] {
  switch (component.type) {
    case 'stone':
      return [
        { field: 'widthMm', label: 'Width' },
        { field: 'heightMm', label: 'Height' },
        { field: 'depthMm', label: 'Depth' }
      ];
    case 'bead':
      return [
        { field: 'outerDiameterMm', label: 'Outer Ø' },
        { field: 'holeDiameterMm', label: 'Hole Ø' }
      ];
    case 'resin':
      return [
        { field: 'widthMm', label: 'Width' },
        { field: 'heightMm', label: 'Height' },
        { field: 'depthMm', label: 'Depth' }
      ];
    case 'finding':
      return [
        { field: 'lengthMm', label: 'Length' },
        { field: 'wireDiameterMm', label: 'Wire Ø' }
      ];
  }
}

export function ComponentInspector({ component, projectId, dispatchCommand }: ComponentInspectorProps) {
  const [error, setError] = useState<string | null>(null);
  const bounds = componentBoundsMm(component);
  const centre = componentCentreMm(component);
  const parameters = useAppStore((s) => s.doc.project.parameters);
  const wireDiameterMm = useMemo(() => {
    const evaluated = evaluateParameters(parameters);
    return evaluated.wireDiameter?.value ?? DEFAULT_WIRE_DIAMETER_MM;
  }, [parameters]);

  const send = (command: Command) => {
    const ok = dispatchCommand(command);
    if (!ok) {
      const status = useAppStore.getState().status;
      setError(status.startsWith('Error: ') ? status.slice('Error: '.length) : status);
    } else {
      setError(null);
    }
  };

  const update = (changes: Record<string, unknown>) => {
    send({
      type: 'component.update',
      projectId,
      componentId: component.id,
      changes: { kind: component.type, ...changes } as never,
      at: new Date().toISOString()
    });
  };

  return (
    <div className="component-inspector" data-testid="component-inspector">
      <div className="row">
        <label>Component</label>
        <span className="mono">{component.type}</span>
      </div>
      <div className="row">
        <label>Name</label>
        <input
          aria-label="Component name"
          value={component.name}
          onChange={(e) => update({ name: e.target.value })}
        />
      </div>
      <div className="row">
        <label>Centre</label>
        <span className="mono">
          {centre.x.toFixed(2)}, {centre.y.toFixed(2)} mm
        </span>
      </div>
      <div className="row">
        <label>Bounds</label>
        <span className="mono">
          {(bounds.maxX - bounds.minX).toFixed(2)} × {(bounds.maxY - bounds.minY).toFixed(2)} mm
        </span>
      </div>

      {/* Always-on makeability numbers (E22-T7): size, hole and clearance. */}
      <div className="row" data-testid="component-size">
        <label>Size</label>
        <span className="mono">
          {component.type === 'stone' && `${component.widthMm.toFixed(2)} × ${component.heightMm.toFixed(2)} × ${component.depthMm.toFixed(2)} mm`}
          {component.type === 'bead' && `Ø${component.outerDiameterMm.toFixed(2)} mm · hole Ø${component.holeDiameterMm.toFixed(2)} mm`}
          {component.type === 'resin' && `${component.widthMm.toFixed(2)} × ${component.heightMm.toFixed(2)} × ${component.depthMm.toFixed(2)} mm`}
          {component.type === 'finding' && `${component.lengthMm.toFixed(2)} × Ø${component.wireDiameterMm.toFixed(2)} mm`}
        </span>
      </div>

      {component.type === 'stone' && (
        <>
          <div className="row" data-testid="component-seat-clearance">
            <label>Seat clearance</label>
            <span>
              {stoneSeatClearanceMm(component, wireDiameterMm).toFixed(2)} mm <em>(Heuristic)</em>
            </span>
          </div>
          <div className="row" data-testid="component-seat-width">
            <label>Seat width</label>
            <span>{stoneSeatRequiredWidthMm(component, wireDiameterMm).toFixed(2)} mm</span>
          </div>
        </>
      )}

      {component.type === 'bead' && (
        <div className="row" data-testid="component-max-wire">
          <label>Max wire</label>
          <span>
            Ø{beadPassableWireMaxMm(component.holeDiameterMm).toFixed(2)} mm <em>(Exact)</em>
          </span>
        </div>
      )}

      {component.type === 'resin' && (
        <div className="row" data-testid="component-pour">
          <label>Pour</label>
          <span>
            {component.depthMm.toFixed(2)} mm · {component.layerCount} layer{component.layerCount === 1 ? '' : 's'}
          </span>
        </div>
      )}

      {component.type === 'finding' && component.holeDiameterMm !== undefined && (
        <div className="row" data-testid="component-hole">
          <label>Hole Ø</label>
          <span>{component.holeDiameterMm.toFixed(2)} mm</span>
        </div>
      )}

      {component.type === 'stone' && (
        <>
          <NumberField label="Width" value={component.widthMm} onCommit={(v) => update({ widthMm: v })} />
          <NumberField label="Height" value={component.heightMm} onCommit={(v) => update({ heightMm: v })} />
          <NumberField label="Depth" value={component.depthMm} onCommit={(v) => update({ depthMm: v })} />
          <div className="row">
            <label>Setting</label>
            <select aria-label="Setting" value={component.settingType} onChange={(e) => update({ settingType: e.target.value })}>
              <option value="bezel">bezel</option>
              <option value="prong">prong</option>
              <option value="wire-wrap">wire-wrap</option>
              <option value="channel">channel</option>
            </select>
          </div>
        </>
      )}

      {component.type === 'bead' && (
        <>
          <NumberField label="Outer Ø" value={component.outerDiameterMm} onCommit={(v) => update({ outerDiameterMm: v })} />
          <NumberField
            label="Hole Ø"
            value={component.holeDiameterMm}
            validate={(v) => (v >= component.outerDiameterMm ? 'Hole Ø must be smaller than the outer Ø' : null)}
            onCommit={(v) => update({ holeDiameterMm: v })}
          />
          <div className="row">
            <label>Material</label>
            <input aria-label="Material" value={component.material ?? ''} onChange={(e) => update({ material: e.target.value })} />
          </div>
        </>
      )}

      {component.type === 'resin' && (
        <>
          <NumberField label="Width" value={component.widthMm} onCommit={(v) => update({ widthMm: v })} />
          <NumberField label="Height" value={component.heightMm} onCommit={(v) => update({ heightMm: v })} />
          <NumberField label="Depth" value={component.depthMm} onCommit={(v) => update({ depthMm: v })} />
          <NumberField label="Layers" value={component.layerCount} onCommit={(v) => update({ layerCount: Math.round(v) })} />
        </>
      )}

      {component.type === 'finding' && (
        <>
          <div className="row">
            <label>Finding</label>
            <select aria-label="Finding type" value={component.findingType} onChange={(e) => update({ findingType: e.target.value })}>
              <option value="earring-hook">earring-hook</option>
              <option value="jump-ring">jump-ring</option>
              <option value="head-pin">head-pin</option>
              <option value="eye-pin">eye-pin</option>
              <option value="clasp">clasp</option>
              <option value="bail">bail</option>
              <option value="connector">connector</option>
            </select>
          </div>
          <NumberField label="Length" value={component.lengthMm} onCommit={(v) => update({ lengthMm: v })} />
          <NumberField label="Wire Ø" value={component.wireDiameterMm} onCommit={(v) => update({ wireDiameterMm: v })} />
          {component.holeDiameterMm !== undefined && (
            <NumberField label="Hole Ø" value={component.holeDiameterMm} onCommit={(v) => update({ holeDiameterMm: v })} />
          )}
        </>
      )}

      <div className="row">
        <label>Outline</label>
        <span className="mono">
          {component.outline ? `${component.outline.curves.length} curves` : 'primitive (no traced outline)'}
        </span>
      </div>

      {/* E23: bind a dimension to a project parameter; the family follows it. */}
      <div className="parameter-bindings" data-testid="component-bindings">
        <div className="row">
          <label>Driven by</label>
          <span style={{ color: 'var(--muted)' }}>parameter</span>
        </div>
        {bindableComponentFields(component).map(({ field, label }) => (
          <div className="row" key={field}>
            <label>{label}</label>
            <select
              aria-label={`${label} parameter`}
              value={component.parameterRefs?.[field] ?? ''}
              onChange={(e) => {
                const next = { ...(component.parameterRefs ?? {}) };
                if (e.target.value) next[field] = e.target.value;
                else delete next[field];
                update({ parameterRefs: Object.keys(next).length > 0 ? next : undefined });
              }}
            >
              <option value="">—</option>
              {Object.values(parameters).map((parameter) => (
                <option key={parameter.name} value={parameter.name}>
                  {parameter.name}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      {error && <div className="error">{error}</div>}

      <div className="row">
        <button
          style={{ flex: 1 }}
          title="Create a copy of this component offset by 2 mm"
          onClick={() =>
            send({
              type: 'component.add',
              projectId,
              spec: componentSpecOf(component, `${component.name} copy`, 2),
              at: new Date().toISOString()
            })
          }
        >
          Duplicate
        </button>
        <button
          style={{ flex: 1 }}
          title="Remove this component from the document"
          onClick={() =>
            send({
              type: 'component.remove',
              projectId,
              componentId: component.id,
              at: new Date().toISOString()
            })
          }
        >
          Delete
        </button>
      </div>
    </div>
  );
}
