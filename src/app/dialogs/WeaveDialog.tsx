import React, { useState } from 'react';
import { Dialog } from './Dialog';
import { FormButtons, NumberInput, SelectInput, TextInput, requiredNumber, useCommandForm, valueOf } from './formControls';
import type { DialogRequest } from './types';
import { useAppStore } from '../store';
import { PATTERN_LIBRARY, type PatternId } from '../../features/weave/engine/patterns/library';

const FIELDS: [string, string, string][] = [
  ['widthMm', 'Width (mm)', '40'],
  ['heightMm', 'Height (mm)', '30'],
  ['warpCount', 'Base wires', '8'],
  ['weftCount', 'Picks', '6'],
  ['baseWireMm', 'Base wire diameter (mm)', '1'],
  ['weaveWireMm', 'Weave wire diameter (mm)', '0.8']
];

export function WeaveDialog({ onClose, request }: { onClose: () => void; request: Extract<DialogRequest, { kind: 'weave' }> }) {
  const project = useAppStore((state) => state.doc.project);
  const [name, setName] = useState(valueOf(request.values, 'name', 'Cuff weave'));
  const [pattern, setPattern] = useState(valueOf(request.values, 'pattern', 'plain'));
  const [fields, setFields] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map(([key, , fallback]) => [key, valueOf(request.values, key, fallback)])));
  const { error, handleSubmit } = useCommandForm(onClose);

  return <Dialog title="Create weave" onClose={onClose}><form onSubmit={(event) => handleSubmit(event, () => ({
    type: 'weave.generate',
    projectId: project.id,
    version: 2,
    technique: 'weave',
    name: name.trim() || undefined,
    widthMm: requiredNumber(fields.widthMm, 'Width (mm)'),
    heightMm: requiredNumber(fields.heightMm, 'Height (mm)'),
    warpCount: requiredNumber(fields.warpCount, 'Base wires'),
    weftCount: requiredNumber(fields.weftCount, 'Picks'),
    wireDiameterMm: requiredNumber(fields.baseWireMm, 'Base wire diameter (mm)'),
    baseWireMm: requiredNumber(fields.baseWireMm, 'Base wire diameter (mm)'),
    weaveWireMm: requiredNumber(fields.weaveWireMm, 'Weave wire diameter (mm)'),
    pattern: pattern as PatternId,
    bendFactor: 2,
    clearanceMm: 0.05,
    tailMm: 5,
    at: new Date().toISOString()
  }))}>
    <TextInput label="Weave name (optional)" value={name} onChange={setName} />
    <SelectInput label="Pattern" value={pattern} onChange={setPattern} options={PATTERN_LIBRARY.map((entry) => ({ value: entry.id, label: entry.label }))} />
    <div className="form-grid">{FIELDS.map(([key, label]) => <NumberInput key={key} label={label} value={fields[key]} onChange={(value) => setFields({ ...fields, [key]: value })} min={0.000001} />)}</div>
    {error && <p className="error" role="alert">{error}</p>}
    <FormButtons submitLabel="Create weave" onCancel={onClose} />
  </form></Dialog>;
}
