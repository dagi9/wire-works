import React, { useState } from 'react';
import { Dialog } from './Dialog';
import { CheckInput, Field, FormButtons, NumberInput, TextInput, requiredNumber, useCommandForm, valueOf } from './formControls';
import type { DialogRequest } from './types';
import { useAppStore } from '../store';
import { evaluateParameters } from '../../math/expressions';
import type { ProductKind } from '../../products/generators';

const FIELDS: Record<ProductKind, [string, string, string][]> = {
  ring: [['finger', 'Finger diameter (mm)', '17'], ['wire', 'Wire diameter (mm)', '0.8']],
  pendant: [['width', 'Width (mm)', '30'], ['height', 'Height (mm)', '40'], ['bail', 'Bail diameter (mm)', '6'], ['corner', 'Corner radius (mm)', '5'], ['wire', 'Wire diameter (mm)', '0.8']],
  cuff: [['wrist', 'Wrist circumference (mm)', '60'], ['gapDeg', 'Opening (°)', '45'], ['wire', 'Wire diameter (mm)', '1']]
};

export function ProductDialog({ onClose, request }: { onClose: () => void; request: Extract<DialogRequest, { kind: 'product' }> }) {
  const project = useAppStore((state) => state.doc.project);
  const evaluated = evaluateParameters(project.parameters);
  const wireDefault = String(evaluated.wireDiameter?.value ?? 0.8);
  const [name, setName] = useState(valueOf(request.values, 'name', ''));
  const [fields, setFields] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS[request.product].map(([key, , fallback]) => [key, valueOf(request.values, key, key === 'wire' ? wireDefault : fallback)])));
  const [materialBatchId, setMaterialBatchId] = useState(valueOf(request.values, 'material', Object.values(project.materials)[0]?.id ?? ''));
  const [jig, setJig] = useState(request.values?.jig === undefined ? request.product !== 'pendant' : request.values.jig === true || request.values.jig === 'true');
  const { error, handleSubmit } = useCommandForm(onClose);
  const title = request.product[0].toUpperCase() + request.product.slice(1);
  return <Dialog title={`Create ${title.toLowerCase()}`} onClose={onClose}><form onSubmit={(event) => handleSubmit(event, () => ({
    type: 'product.generate', projectId: project.id, kind: request.product, name: name.trim() || undefined,
    params: Object.fromEntries(FIELDS[request.product].map(([key, label]) => [key, requiredNumber(fields[key], label)])),
    materialBatchId: materialBatchId || undefined, jig, at: new Date().toISOString()
  }))}>
    <TextInput label={`${title} name (optional)`} value={name} onChange={setName} placeholder={`${title} ${fields[FIELDS[request.product][0][0]] ?? ''}`} />
    <div className="form-grid">{FIELDS[request.product].map(([key, label]) => <NumberInput key={key} label={label} value={fields[key]} onChange={(value) => setFields({ ...fields, [key]: value })} min={0.000001} />)}</div>
    <Field label="Material batch"><select aria-label="Material batch" value={materialBatchId} onChange={(event) => setMaterialBatchId(event.target.value)}><option value="">No batch assigned</option>{Object.values(project.materials).map((batch) => <option key={batch.id} value={batch.id}>{batch.productName} · lot {batch.lot}</option>)}</select></Field>
    <CheckInput label="Generate a jig for this piece" checked={jig} onChange={setJig} />
    {error && <p className="error" role="alert">{error}</p>}
    <FormButtons submitLabel={`Create ${title.toLowerCase()}`} onCancel={onClose} />
  </form></Dialog>;
}
