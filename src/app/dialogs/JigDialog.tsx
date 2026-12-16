import React, { useState } from 'react';
import { Dialog } from './Dialog';
import { Field, FormButtons, NumberInput, SelectInput, TextInput, requiredNumber, useCommandForm, valueOf } from './formControls';
import type { DialogRequest, DialogValues } from './types';
import { useAppStore } from '../store';
import { evaluateParameters } from '../../math/expressions';

export function JigDialog({ onClose, values }: { onClose: () => void; values?: DialogValues }) {
  const project = useAppStore((state) => state.doc.project);
  const activeSketchId = useAppStore((state) => state.activeSketchId);
  const sketches = project.objectIds.map((id) => project.objects[id]).filter((object) => object.type === 'sketch');
  const evaluated = evaluateParameters(project.parameters);
  const [sketchId, setSketchId] = useState(activeSketchId && project.objects[activeSketchId]?.type === 'sketch' ? activeSketchId : (sketches[0]?.id ?? ''));
  const [name, setName] = useState(valueOf(values, 'name', ''));
  const [mode, setMode] = useState<'v1' | 'v2'>(valueOf(values, 'mode', 'v2') === 'v1' ? 'v1' : 'v2');
  const [wireDiameterMm, setWireDiameterMm] = useState(valueOf(values, 'wire', String(evaluated.wireDiameter?.value ?? 0.8)));
  const [minBendRadiusMm, setMinBendRadiusMm] = useState(valueOf(values, 'radius', '1.6'));
  const [boardMaterial, setBoardMaterial] = useState(valueOf(values, 'material', 'MDF'));
  const { error, handleSubmit } = useCommandForm(onClose);
  if (sketches.length === 0) return <Dialog title="Generate jig" onClose={onClose}><p>Create a sketch with wire paths before generating a jig.</p><div className="dialog-actions"><button onClick={onClose}>Close</button></div></Dialog>;
  return <Dialog title="Generate jig" onClose={onClose}><form onSubmit={(event) => handleSubmit(event, () => ({
    type: 'jig.generate', projectId: project.id, sketchId, name: name.trim() || undefined, mode,
    wireDiameterMm: mode === 'v2' ? requiredNumber(wireDiameterMm, 'Wire diameter') : undefined,
    minBendRadiusMm: mode === 'v2' ? requiredNumber(minBendRadiusMm, 'Minimum bend radius') : undefined,
    boardMaterial: mode === 'v2' ? boardMaterial as 'MDF' | 'steel' | 'printed' : undefined,
    at: new Date().toISOString()
  }))}>
    <Field label="Sketch"><select aria-label="Sketch" value={sketchId} onChange={(event) => setSketchId(event.target.value)}>{sketches.map((sketch) => <option key={sketch.id} value={sketch.id}>{sketch.name}</option>)}</select></Field>
    <TextInput label="Jig name (optional)" value={name} onChange={setName} />
    <SelectInput label="Generator" value={mode} onChange={(value) => setMode(value as 'v1' | 'v2')} options={[{ value: 'v2', label: 'Smart jig (v2) — analysed bends and bench steps' }, { value: 'v1', label: 'Sampled jig (v1)' }]} />
    {mode === 'v2' && <div className="form-grid"><NumberInput label="Wire diameter (mm)" value={wireDiameterMm} onChange={setWireDiameterMm} min={0.000001} /><NumberInput label="Minimum bend radius (mm)" value={minBendRadiusMm} onChange={setMinBendRadiusMm} min={0.000001} /><SelectInput label="Board material" value={boardMaterial} onChange={setBoardMaterial} options={[{ value: 'MDF', label: 'MDF' }, { value: 'steel', label: 'Steel' }, { value: 'printed', label: 'Printed' }]} /></div>}
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Generate jig" onCancel={onClose} />
  </form></Dialog>;
}
