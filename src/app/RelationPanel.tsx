import React, { useMemo } from 'react';
import type { Command } from '../document/commands';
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
        clearanceMm: wrapClearanceMm,
        wireDiameterMm,
        cornerRadiusMm: offsetDistanceMm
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
        clearanceMm: 0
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
    if (components.length !== 2) return;
    dispatchCommand({
      type: 'relation.add',
      projectId: project.id,
      relation: {
        type: 'symmetricTo',
        driver: components[0],
        target: components[1],
        axis: 'x'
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
        distanceMm: 1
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
          <>
            <button data-testid="relation-concentric" onClick={concentric}>
              Concentric with {describeRelationEntity(project, components[0])}
            </button>
            <button data-testid="relation-symmetric" onClick={symmetric}>
              Mirror of {describeRelationEntity(project, components[0])}
            </button>
          </>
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
