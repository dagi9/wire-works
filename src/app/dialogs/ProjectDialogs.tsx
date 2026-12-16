import React, { useState } from 'react';
import { Dialog } from './Dialog';
import { CheckInput, Field, FormButtons, NumberInput, TextInput, requiredNumber, useCommandForm, valueOf } from './formControls';
import type { DialogRequest, DialogValues } from './types';
import { useAppStore } from '../store';
import { evaluateParameters } from '../../math/expressions';
import { projectCurves } from '../sketchGeometry';
import { makeStrandFromSelection } from '../makeStrand';
import type { PatternId } from '../../features/weave/engine/patterns/library';
import type { Command } from '../../document/commands';

const now = () => new Date().toISOString();

export function NewProjectDialog({ onClose, values }: { onClose: () => void; values?: DialogValues }) {
  const newDocument = useAppStore((state) => state.newDocument);
  const hasChanges = useAppStore((state) => state.doc.commands.length > 0);
  const [name, setName] = useState(valueOf(values, 'name', 'Untitled project'));
  const [confirmed, setConfirmed] = useState(!hasChanges);
  return (
    <Dialog title="New project" onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); newDocument(name.trim() || 'Untitled project'); onClose(); }}>
        <TextInput label="Project name" value={name} onChange={setName} required />
        {hasChanges && <>
          <p className="warn">This replaces the current project and clears its local autosave. Export the project JSON first if you need a separate copy.</p>
          <CheckInput label="I want to replace the current project" checked={confirmed} onChange={setConfirmed} />
        </>}
        <FormButtons submitLabel="Create project" onCancel={onClose} disabled={!name.trim() || !confirmed} />
      </form>
    </Dialog>
  );
}

export function ProjectSettingsDialog({ onClose }: { onClose: () => void }) {
  const project = useAppStore((state) => state.doc.project);
  const [name, setName] = useState(project.name);
  const [modelling, setModelling] = useState(String(project.tolerances.modellingMm));
  const [fabrication, setFabrication] = useState(String(project.tolerances.fabricationMm));
  const [print, setPrint] = useState(String(project.tolerances.printScaleMmPer100Mm));
  const { error, setError, handleSubmit } = useCommandForm(onClose);
  return (
    <Dialog title="Project settings" onClose={onClose}>
      <form onSubmit={(event) => {
        event.preventDefault();
        try {
          const nextName = name.trim();
          const tolerances = { modellingMm: requiredNumber(modelling, 'Modelling tolerance'), fabricationMm: requiredNumber(fabrication, 'Fabrication tolerance'), printScaleMmPer100Mm: requiredNumber(print, 'Print scale') };
          if (nextName === project.name && JSON.stringify(tolerances) === JSON.stringify(project.tolerances)) { onClose(); return; }
          handleSubmit(event, () => ({ type: 'project.updateSettings', projectId: project.id, name: nextName, tolerances, at: now() }));
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure));
        }
      }}>
        <TextInput label="Project name" value={name} onChange={setName} required />
        <div className="form-grid">
          <NumberInput label="Modelling tolerance (mm)" value={modelling} onChange={setModelling} min={0.000001} />
          <NumberInput label="Fabrication tolerance (mm)" value={fabrication} onChange={setFabrication} min={0.000001} />
          <NumberInput label="Print scale (mm / 100 mm)" value={print} onChange={setPrint} min={0.000001} />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <FormButtons submitLabel="Save settings" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export function ParametersDialog({ onClose }: { onClose: () => void }) {
  const project = useAppStore((state) => state.doc.project);
  const dispatchCommand = useAppStore((state) => state.dispatchCommand);
  const evaluated = evaluateParameters(project.parameters);
  const [name, setName] = useState('');
  const [expression, setExpression] = useState('0.8');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = (command: Command) => {
    const ok = dispatchCommand(command);
    setError(ok ? null : useAppStore.getState().status.replace(/^Error:\s*/, ''));
    return ok;
  };
  return (
    <Dialog title="Project parameters" onClose={onClose} wide>
      <form className="parameter-add" onSubmit={(event) => {
        event.preventDefault();
        if (send({ type: 'parameter.add', projectId: project.id, name: name.trim(), expression: expression.trim(), at: now() })) { setName(''); setExpression('0.8'); }
      }}>
        <TextInput label="New parameter name" value={name} onChange={setName} required placeholder="wireDiameter" />
        <TextInput label="Expression" value={expression} onChange={setExpression} required placeholder="0.8 or 2 * ringRadius" />
        <button className="primary-action" type="submit" disabled={!name.trim() || !expression.trim()}>Add parameter</button>
      </form>
      <div className="parameter-list">
        {Object.values(project.parameters).length === 0 && <p className="empty-note">No parameters yet. Add one above, then bind it in a component inspector.</p>}
        {Object.values(project.parameters).map((parameter) => {
          const result = evaluated[parameter.name];
          const draft = drafts[parameter.id] ?? parameter.expression;
          return <div className="parameter-row" key={parameter.id}>
            <strong>{parameter.name}</strong>
            <input aria-label={`${parameter.name} expression`} value={draft} onChange={(event) => setDrafts({ ...drafts, [parameter.id]: event.target.value })} />
            <span className={result?.value === undefined ? 'error' : 'muted'}>{result?.value === undefined ? (result?.error ?? 'Invalid') : `= ${result.value}`}</span>
            <button type="button" onClick={() => send({ type: 'parameter.set', projectId: project.id, parameterId: parameter.id, expression: draft.trim(), at: now() })}>Save</button>
            {pendingRemove === parameter.id ? <>
              <button type="button" className="danger-action" onClick={() => { if (send({ type: 'parameter.remove', projectId: project.id, parameterId: parameter.id, at: now() })) setPendingRemove(null); }}>Confirm remove</button>
              <button type="button" onClick={() => setPendingRemove(null)}>Keep</button>
            </> : <button type="button" onClick={() => setPendingRemove(parameter.id)}>Remove</button>}
          </div>;
        })}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" onClick={onClose}>Done</button></div>
    </Dialog>
  );
}

export function SketchDialog({ onClose, request }: { onClose: () => void; request: Extract<DialogRequest, { kind: 'sketch' }> }) {
  const project = useAppStore((state) => state.doc.project);
  const existing = request.sketchId ? project.objects[request.sketchId] : undefined;
  const [name, setName] = useState(valueOf(request.values, 'name', existing?.type === 'sketch' ? existing.name : `Sketch ${Object.values(project.objects).filter((object) => object.type === 'sketch').length + 1}`));
  const { error, handleSubmit } = useCommandForm(onClose);
  return <Dialog title={existing ? 'Rename sketch' : 'New sketch'} onClose={onClose}><form onSubmit={(event) => handleSubmit(event, () => existing
    ? { type: 'sketch.rename', projectId: project.id, sketchId: existing.id, name: name.trim(), at: now() }
    : { type: 'sketch.add', projectId: project.id, name: name.trim(), at: now() })}>
    <TextInput label="Sketch name" value={name} onChange={setName} required />
    {error && <p className="error" role="alert">{error}</p>}
    <FormButtons submitLabel={existing ? 'Rename sketch' : 'Create sketch'} onCancel={onClose} disabled={!name.trim()} />
  </form></Dialog>;
}

export function MirrorSketchDialog({ onClose, values }: { onClose: () => void; values?: DialogValues }) {
  const project = useAppStore((state) => state.doc.project);
  const activeSketchId = useAppStore((state) => state.activeSketchId);
  const sketch = activeSketchId ? project.objects[activeSketchId] : undefined;
  const [name, setName] = useState(valueOf(values, 'name', sketch?.type === 'sketch' ? `${sketch.name} mirrored` : 'Mirrored sketch'));
  const { error, handleSubmit } = useCommandForm(onClose);
  if (!activeSketchId || sketch?.type !== 'sketch') return <Dialog title="Mirror sketch" onClose={onClose}><p>Create or select a sketch before mirroring it.</p><FormButtons submitLabel="Close" onCancel={onClose} /></Dialog>;
  return <Dialog title="Mirror active sketch across X" onClose={onClose}><form onSubmit={(event) => handleSubmit(event, () => ({ type: 'sketch.mirrorX', projectId: project.id, sourceSketchId: activeSketchId, name: name.trim(), at: now() }))}>
    <p>Creates an independent mirrored copy of <strong>{sketch.name}</strong>.</p>
    <TextInput label="Mirrored sketch name" value={name} onChange={setName} required />
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Mirror sketch" onCancel={onClose} />
  </form></Dialog>;
}

export function StrandDialog({ onClose, selection = false, values }: { onClose: () => void; selection?: boolean; values?: DialogValues }) {
  const project = useAppStore((state) => state.doc.project);
  const activeSketchId = useAppStore((state) => state.activeSketchId);
  const selectedIds = useAppStore((state) => state.selectedCurveIds);
  const materials = Object.values(project.materials);
  const [name, setName] = useState(valueOf(values, 'name', selection ? 'Selection' : 'Wire strand'));
  const [materialBatchId, setMaterialBatchId] = useState('');
  const { error, setError } = useCommandForm(onClose);
  const curves = projectCurves(project.objectIds.map((id) => project.objects[id]).filter((object) => object?.type === 'sketch' && !object.weaveOwner) as never);
  if (selection && selectedIds.length === 0) return <Dialog title="Make strand from selection" onClose={onClose}><p>Select one or more curves first.</p><div className="dialog-actions"><button onClick={onClose}>Close</button></div></Dialog>;
  if (!selection && (!activeSketchId || project.objects[activeSketchId]?.type !== 'sketch')) return <Dialog title="Make strand" onClose={onClose}><p>Create or select a sketch first.</p><div className="dialog-actions"><button onClick={onClose}>Close</button></div></Dialog>;
  return <Dialog title={selection ? 'Make strand from selection' : 'Make strand from active sketch'} onClose={onClose}><form onSubmit={(event) => {
    event.preventDefault();
    if (selection) {
      const ok = makeStrandFromSelection(useAppStore.getState().dispatchCommand, project.id, curves.filter((curve) => selectedIds.includes(curve.id)), name.trim());
      if (ok) onClose(); else setError('The selected curves could not be made into a strand.');
      return;
    }
    try {
      const { submit } = { submit: useAppStore.getState().dispatchCommand };
      const ok = submit({ type: 'strand.add', projectId: project.id, sketchId: activeSketchId!, name: name.trim(), materialBatchId: materialBatchId || undefined, at: now() });
      if (ok) onClose(); else setError(useAppStore.getState().status.replace(/^Error:\s*/, ''));
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
  }}>
    <TextInput label="Strand name" value={name} onChange={setName} required />
    {!selection && <Field label="Material batch"><select aria-label="Material batch" value={materialBatchId} onChange={(event) => setMaterialBatchId(event.target.value)}><option value="">No batch assigned</option>{materials.map((batch) => <option key={batch.id} value={batch.id}>{batch.productName} · lot {batch.lot}</option>)}</select></Field>}
    {selection && <p className="muted">The selected curves are copied into a new sketch; the originals stay editable.</p>}
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Make strand" onCancel={onClose} disabled={!name.trim()} />
  </form></Dialog>;
}

export function WeaveConvertDialog({ onClose, selection = false, values }: { onClose: () => void; selection?: boolean; values?: DialogValues }) {
  const project = useAppStore((state) => state.doc.project);
  const activeSketchId = useAppStore((state) => state.activeSketchId);
  const selectedCurveIds = useAppStore((state) => state.selectedCurveIds);
  const materials = Object.values(project.materials);
  const [name, setName] = useState(valueOf(values, 'name', selection ? 'Woven object' : 'Conversion'));
  const [warpCount, setWarpCount] = useState('8');
  const [weftCount, setWeftCount] = useState('6');
  const [wireDiameterMm, setWireDiameterMm] = useState('0.8');
  const [pattern, setPattern] = useState<PatternId>('twill2');
  const { error, setError } = useCommandForm(onClose);

  if (selection && selectedCurveIds.length === 0) return <Dialog title="Convert to Woven Object" onClose={onClose}><p>Select closed curves first.</p><div className="dialog-actions"><button onClick={onClose}>Close</button></div></Dialog>;
  if (!activeSketchId || project.objects[activeSketchId]?.type !== 'sketch') return <Dialog title="Convert to Woven Object" onClose={onClose}><p>Select or create a sketch first.</p><div className="dialog-actions"><button onClick={onClose}>Close</button></div></Dialog>;

  const at = () => new Date().toISOString();
  const projectId = project.id;

  const dispatch = useAppStore.getState().dispatchCommand;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const weaveId = `wv_${Date.now()}`;
    const featureId = `feat_${Date.now()}`;
    const sketchId = `wsk_${Date.now()}`;
    const ok = dispatch({
      type: 'weave.convert',
      projectId,
      sourceSketchId: activeSketchId,
      curveIds: selectedCurveIds,
      weaveId,
      featureId,
      sketchId,
      name: name.trim(),
      warpCount: requiredNumber(warpCount, 'Base wires'),
      weftCount: requiredNumber(weftCount, 'Stations'),
      wireDiameterMm: requiredNumber(wireDiameterMm, 'Wire diameter'),
      pattern,
      at: now()
    });
    if (ok) onClose(); else setError(useAppStore.getState().status.replace(/^Error:\s*/, ''));
  };

  return <Dialog title="Convert to Woven Object" onClose={onClose}><form onSubmit={handleSubmit}>
    <TextInput label="Woven object name" value={name} onChange={setName} required />
    <div className="row">
      <NumberInput label="Base wires" value={String(warpCount)} onChange={setWarpCount} min={1} />
      <NumberInput label="Stations" value={String(weftCount)} onChange={setWeftCount} min={1} />
    </div>
    <NumberInput label="Wire diameter (mm)" value={String(wireDiameterMm)} onChange={setWireDiameterMm} min={0.01} step={0.01} />
    <div className="row">
      <label>Pattern</label>
      <select value={pattern} onChange={(e) => setPattern(e.target.value as PatternId)}>
        <option value="twill2">Twill 2</option>
        <option value="plain">Plain</option>
      </select>
    </div>
    <p className="muted">{selectedCurveIds.length} closed curve{selectedCurveIds.length === 1 ? '' : 's'} from the active sketch will become the master outline.</p>
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Convert" onCancel={onClose} disabled={!name.trim()} />
  </form></Dialog>;
}
