import React, { useEffect, useMemo, useState } from 'react';
import type { Command, RelationChanges } from '../document/commands';
import type { ObjectId } from '../domain/ids';
import type { Project } from '../domain/project';
import {
  DEFAULT_WRAP_CLEARANCE_MM,
  relationTypeLabel,
  resolveEntityRef,
  type Relation,
  type RelationEntityRef
} from '../domain/relations';
import { evaluateParameters } from '../math/expressions';
import { minimumBendRadiusPrediction } from '../domain/wireMechanics';

/**
 * E23 — the relation panel.
 *
 * The maker selects a part and a wire path (or two parts, or two paths) and
 * attaches a relation. The relation drives the target: the geometry follows the
 * driver, and changing the driver (or a bound parameter) re-derives it.
 *
 * The panel is registered through the panel registry (invariant I13), so
 * `App.tsx` did not grow a new inline panel.
 */

export interface RelationPanelProps {
  project: Project;
  selectedIds: ObjectId[];
  dispatchCommand: (command: Command) => boolean;
}

/** A readable name for the entity a relation points at. */
export function describeRelationEntity(project: Project, ref: RelationEntityRef): string {
  if (ref.kind === 'component') {
    const object = project.objects[ref.id];
    if (!object) return ref.id;
    return `${object.type} · ${object.name}`;
  }
  for (const sketchId of project.objectIds) {
    const sketch = project.objects[sketchId];
    if (!sketch || sketch.type !== 'sketch') continue;
    const curve = sketch.curves[ref.id];
    if (curve) return `${sketch.name} · ${curve.kind} ${ref.id.slice(-6)}`;
  }
  return ref.id;
}

function relationKey(relation: Relation): string {
  return `${relation.id}-${relation.type}`;
}

interface RelationValueFieldDef {
  field: keyof RelationChanges;
  label: string;
  value: number;
  minimum?: number;
  exclusiveMinimum?: boolean;
}

function relationValueFields(relation: Relation): RelationValueFieldDef[] {
  switch (relation.type) {
    case 'wrapAround':
      return [
        { field: 'clearanceMm', label: 'Wrap clearance', value: relation.clearanceMm, minimum: 0, exclusiveMinimum: true },
        { field: 'wireDiameterMm', label: 'Wrap wire diameter', value: relation.wireDiameterMm, minimum: 0, exclusiveMinimum: true },
        { field: 'cornerRadiusMm', label: 'Wrap corner radius', value: relation.cornerRadiusMm ?? relation.wireDiameterMm / 2 + relation.clearanceMm, minimum: 0, exclusiveMinimum: true }
      ];
    case 'tangentTo':
      return [{ field: 'clearanceMm', label: 'Tangent clearance', value: relation.clearanceMm, minimum: 0 }];
    case 'offsetFrom':
      return [{ field: 'distanceMm', label: 'Offset distance', value: relation.distanceMm }];
    default:
      return [];
  }
}

function RelationValueField({ relation, field, projectId, dispatchCommand }: {
  relation: Relation;
  field: RelationValueFieldDef;
  projectId: string;
  dispatchCommand: (command: Command) => boolean;
}) {
  const [draft, setDraft] = useState(String(field.value));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(String(field.value));
  }, [field.value]);

  const commit = () => {
    const parsed = Number(draft);
    const invalidMinimum = field.minimum !== undefined && (field.exclusiveMinimum ? parsed <= field.minimum : parsed < field.minimum);
    if (!Number.isFinite(parsed) || invalidMinimum || (field.field === 'distanceMm' && parsed === 0)) {
      setError(`${field.label} must be a valid number`);
      return;
    }
    setError(null);
    if (parsed !== field.value) {
      dispatchCommand({
        type: 'relation.update',
        projectId,
        relationId: relation.id,
        changes: { [field.field]: parsed } as RelationChanges,
        at: new Date().toISOString()
      });
    }
  };

  const label = `${field.label} for ${relationTypeLabel(relation.type)}`;
  return <div className="row">
    <label>{label}</label>
    <input
      className="mono"
      type="number"
      step="any"
      aria-label={label}
      data-testid={`relation-value-${relation.id}-${field.field}`}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
          event.currentTarget.blur();
        }
      }}
    />
    {error && <span className="error">{error}</span>}
  </div>;
}

export function RelationPanel({ project, selectedIds, dispatchCommand }: RelationPanelProps) {
  const relations = useMemo(() => Object.values(project.relations ?? {}), [project.relations]);
  const selected = useMemo(
    () => selectedIds.map((id) => resolveEntityRef(project, id)).filter((ref): ref is RelationEntityRef => !!ref),
    [project, selectedIds]
  );
  const components = selected.filter((ref) => ref.kind === 'component');
  const curves = selected.filter((ref) => ref.kind === 'curve');

  const evaluated = useMemo(() => evaluateParameters(project.parameters), [project.parameters]);
  const wireDiameterMm = evaluated.wireDiameter?.value ?? 0.8;
  const batch = Object.values(project.materials)[0];
  const calibration = Object.values(project.calibrations)[0];

  /**
   * A wrap has to satisfy two rules at once:
   *
   *   - the wire keeps a gap to the part, so the centreline sits at
   *     wire radius + clearance;
   *   - the bend at the corners has to be reachable with the wire in use, so
   *     the corner radius cannot be smaller than the minimum bend radius.
   *
   * A constant gap around a sharp corner needs the corner radius to be exactly
   * that gap distance — a wider bend would cut into the corner. The gap is
   * therefore widened until the corner bend is bendable.
   */
  let minimumBendRadiusMm = wireDiameterMm;
  try {
    const bend = minimumBendRadiusPrediction({ batch, calibration, diameterMm: wireDiameterMm });
    if (Number.isFinite(bend.value)) minimumBendRadiusMm = bend.value;
  } catch {
    // Without a material batch the workshop default is used.
  }
  const offsetDistanceMm = Math.max(wireDiameterMm / 2 + DEFAULT_WRAP_CLEARANCE_MM, minimumBendRadiusMm);
  const wrapClearanceMm = offsetDistanceMm - wireDiameterMm / 2;
  const [wrapWireDraft, setWrapWireDraft] = useState('');
  const [wrapClearanceDraft, setWrapClearanceDraft] = useState('');
  const [cornerRadiusDraft, setCornerRadiusDraft] = useState('');
  const [tangentClearanceDraft, setTangentClearanceDraft] = useState('0');
  const [axis, setAxis] = useState<'x' | 'y'>('x');
  const [offsetDraft, setOffsetDraft] = useState('1');

  const now = () => new Date().toISOString();

  const wrap = () => {
    if (components.length !== 1 || curves.length !== 1) return;
    dispatchCommand({
      type: 'relation.add',
      projectId: project.id,
      relation: {
        type: 'wrapAround',
        driver: components[0],
        target: curves[0],
        clearanceMm: wrapClearanceDraft.trim() ? Number(wrapClearanceDraft) : wrapClearanceMm,
        wireDiameterMm: wrapWireDraft.trim() ? Number(wrapWireDraft) : wireDiameterMm,
        cornerRadiusMm: cornerRadiusDraft.trim() ? Number(cornerRadiusDraft) : offsetDistanceMm
      },
      at: now()
    });
  };

  const tangent = () => {
    if (components.length !== 1 || curves.length !== 1) return;
    dispatchCommand({
      type: 'relation.add',
      projectId: project.id,
      relation: {
        type: 'tangentTo',
        driver: components[0],
        target: curves[0],
        clearanceMm: tangentClearanceDraft.trim() ? Number(tangentClearanceDraft) : 0
      },
      at: now()
    });
  };

  const concentric = () => {
    if (components.length !== 2) return;
    dispatchCommand({
      type: 'relation.add',
      projectId: project.id,
      relation: {
        type: 'concentricWith',
        driver: components[0],
        target: components[1]
      },
      at: now()
    });
  };

  const symmetric = () => {
    if (selected.length !== 2) return;
    dispatchCommand({
      type: 'relation.add',
      projectId: project.id,
      relation: {
        type: 'symmetricTo',
        driver: selected[0],
        target: selected[1],
        axis
      },
      at: now()
    });
  };

  const offset = () => {
    if (curves.length !== 2) return;
    dispatchCommand({
      type: 'relation.add',
      projectId: project.id,
      relation: {
        type: 'offsetFrom',
        driver: curves[0],
        target: curves[1],
        distanceMm: Number(offsetDraft)
      },
      at: now()
    });
  };

  const equalLength = () => {
    if (curves.length !== 2) return;
    dispatchCommand({
      type: 'relation.add',
      projectId: project.id,
      relation: {
        type: 'lengthEquals',
        driver: curves[0],
        target: curves[1]
      },
      at: now()
    });
  };

  return (
    <div className="relation-panel">
      <h3>Relations</h3>
      {relations.length === 0 && (
        <div style={{ color: 'var(--muted)' }}>
          No relations yet. Select a stone and a wire path, then wrap the wire around it.
        </div>
      )}
      {relations.map((relation) => (
        <div className="relation-row" key={relationKey(relation)} data-testid="relation-item" data-relation-id={relation.id}>
          <div className="relation-body">
            <span className="relation-type">{relationTypeLabel(relation.type)}</span>
            <span className="relation-detail">
              {describeRelationEntity(project, relation.driver)} → {describeRelationEntity(project, relation.target)}
            </span>
            {relationValueFields(relation).map((field) => (
              <RelationValueField
                key={field.field}
                relation={relation}
                field={field}
                projectId={project.id}
                dispatchCommand={dispatchCommand}
              />
            ))}
          </div>
          <button
            title="Remove this relation"
            data-testid="relation-remove"
            onClick={() =>
              dispatchCommand({ type: 'relation.remove', projectId: project.id, relationId: relation.id, at: now() })
            }
          >
            ✕
          </button>
        </div>
      ))}

      <fieldset className="relation-options">
        <legend>Relation options</legend>
        <label>Wire diameter (mm)<input aria-label="Relation wire diameter" type="number" min={0.01} step="any" placeholder={String(wireDiameterMm)} value={wrapWireDraft} onChange={(event) => setWrapWireDraft(event.target.value)} /></label>
        <label>Wrap clearance (mm)<input aria-label="Wrap clearance" type="number" min={0} step="any" placeholder={String(wrapClearanceMm)} value={wrapClearanceDraft} onChange={(event) => setWrapClearanceDraft(event.target.value)} /></label>
        <label>Corner radius (mm)<input aria-label="Wrap corner radius" type="number" min={0.000001} step="any" placeholder={String(offsetDistanceMm)} value={cornerRadiusDraft} onChange={(event) => setCornerRadiusDraft(event.target.value)} /></label>
        <label>Tangent clearance (mm)<input aria-label="Tangent clearance" type="number" min={0} step="any" value={tangentClearanceDraft} onChange={(event) => setTangentClearanceDraft(event.target.value)} /></label>
        <label>Offset distance (mm)<input aria-label="Offset distance" type="number" min={0.000001} step="any" value={offsetDraft} onChange={(event) => setOffsetDraft(event.target.value)} /></label>
      </fieldset>
      <div className="relation-actions">
        {components.length === 1 && curves.length === 1 && (
          <>
            <button data-testid="relation-wrap" onClick={wrap} title="Derive the wire path from the part">
              Wrap wire around {describeRelationEntity(project, components[0])}
            </button>
            <button data-testid="relation-tangent" onClick={tangent} title="Move the wire until it touches the part">
              Make wire tangent to {describeRelationEntity(project, components[0])}
            </button>
          </>
        )}
        {components.length === 2 && (
          <button data-testid="relation-concentric" onClick={concentric}>
            Concentric with {describeRelationEntity(project, components[0])}
          </button>
        )}
        {selected.length === 2 && (
          <div className="relation-option-row">
            <select aria-label="Symmetry axis" value={axis} onChange={(event) => setAxis(event.target.value as 'x' | 'y')}><option value="x">X axis</option><option value="y">Y axis</option></select>
            <button data-testid="relation-symmetric" onClick={symmetric}>
              Mirror of {describeRelationEntity(project, selected[0])}
            </button>
          </div>
        )}
        {curves.length === 2 && (
          <>
            <button data-testid="relation-offset" onClick={offset}>
              Offset from {describeRelationEntity(project, curves[0])}
            </button>
            <button data-testid="relation-length" onClick={equalLength}>
              Same length as {describeRelationEntity(project, curves[0])}
            </button>
          </>
        )}
        {selected.length === 0 && <div style={{ color: 'var(--muted)' }}>Select a part and a wire path to attach a relation.</div>}
      </div>
    </div>
  );
}
