import React, { useEffect, useState } from 'react';
import type { Command } from '../document/commands';
import type { ComponentObject, ComponentSpec } from '../domain/components';
import { componentBoundsMm, componentCentreMm } from '../domain/components';
import type { ObjectId } from '../domain/ids';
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

export function ComponentInspector({ component, projectId, dispatchCommand }: ComponentInspectorProps) {
  const [error, setError] = useState<string | null>(null);
  const bounds = componentBoundsMm(component);
  const centre = componentCentreMm(component);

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
