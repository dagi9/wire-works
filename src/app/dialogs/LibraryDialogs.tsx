import React, { useState } from 'react';
import { Dialog } from './Dialog';
import { Field, FormButtons, NumberInput, SelectInput, TextInput, requiredNumber, useCommandForm, valueOf } from './formControls';
import type { DialogRequest } from './types';
import { useAppStore } from '../store';
import { insertionPosition } from '../LibraryPanel';
import { RECIPES, recipeById } from '../../domain/recipes';
import { LIBRARY_ENTRY_KINDS, type LibraryEntryKind } from '../../domain/library';

export function LibraryInsertDialog({ onClose, request }: { onClose: () => void; request: Extract<DialogRequest, { kind: 'library-insert' }> }) {
  const project = useAppStore((state) => state.doc.project);
  const recipe = recipeById(request.entry.recipeId ?? '');
  const position = insertionPosition(project);
  const [x, setX] = useState(valueOf(request.values, 'x', String(position.x)));
  const [y, setY] = useState(valueOf(request.values, 'y', String(position.y)));
  const [params, setParams] = useState<Record<string, string>>(() => Object.fromEntries((recipe?.params ?? []).map((param) => [param.name, valueOf(request.values, param.name, String(request.entry.params[param.name] ?? param.default))])));
  const { error, handleSubmit } = useCommandForm(onClose);
  if (!recipe) return <Dialog title="Insert technique" onClose={onClose}><p className="error">This library entry points to a technique that is not available.</p><div className="dialog-actions"><button onClick={onClose}>Close</button></div></Dialog>;
  return <Dialog title={`Insert ${recipe.name}`} onClose={onClose} wide><form onSubmit={(event) => handleSubmit(event, () => ({
    type: 'recipe.insert', projectId: project.id, recipeId: recipe.id,
    params: Object.fromEntries(recipe.params.map((param) => [param.name, requiredNumber(params[param.name] ?? '', param.label)])),
    position: { x: requiredNumber(x, 'X'), y: requiredNumber(y, 'Y') }, at: new Date().toISOString()
  }))}>
    <p>{recipe.description}</p>
    <div className="form-grid">{recipe.params.map((param) => <NumberInput key={param.name} label={`${param.label}${param.unit ? ` (${param.unit})` : ''}`} value={params[param.name] ?? ''} onChange={(value) => setParams({ ...params, [param.name]: value })} min={param.min} max={param.max} />)}</div>
    <div className="form-grid"><NumberInput label="Position X (mm)" value={x} onChange={setX} /><NumberInput label="Position Y (mm)" value={y} onChange={setY} /></div>
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Insert technique" onCancel={onClose} />
  </form></Dialog>;
}

interface ParameterRow { key: string; value: string; numeric: boolean }
const DEFAULT_ROWS: Record<LibraryEntryKind, ParameterRow[]> = {
  stone: [{ key: 'widthMm', value: '8', numeric: true }, { key: 'heightMm', value: '6', numeric: true }, { key: 'depthMm', value: '4', numeric: true }, { key: 'facetCount', value: '8', numeric: true }],
  bead: [{ key: 'outerDiameterMm', value: '4', numeric: true }, { key: 'holeDiameterMm', value: '1', numeric: true }, { key: 'material', value: 'glass', numeric: false }],
  finding: [{ key: 'findingType', value: 'jump-ring', numeric: false }, { key: 'lengthMm', value: '5', numeric: true }, { key: 'wireDiameterMm', value: '0.8', numeric: true }, { key: 'holeDiameterMm', value: '1.2', numeric: true }],
  recipe: [], technique: []
};

export function CustomLibraryDialog({ onClose, request }: { onClose: () => void; request: Extract<DialogRequest, { kind: 'library-custom' }> }) {
  const project = useAppStore((state) => state.doc.project);
  const [kind, setKind] = useState<LibraryEntryKind>(request.entryKind ?? 'stone');
  const [name, setName] = useState(valueOf(request.values, 'name', ''));
  const [tags, setTags] = useState(valueOf(request.values, 'tags', ''));
  const [description, setDescription] = useState(valueOf(request.values, 'description', ''));
  const [recipeId, setRecipeId] = useState(valueOf(request.values, 'recipeId', ''));
  const [rows, setRows] = useState<ParameterRow[]>(DEFAULT_ROWS[request.entryKind ?? 'stone']);
  const { error, handleSubmit } = useCommandForm(onClose);
  const changeKind = (value: string) => { const next = value as LibraryEntryKind; setKind(next); setRows(DEFAULT_ROWS[next]); };
  const recipes = RECIPES;
  return <Dialog title="New library entry" onClose={onClose} wide><form onSubmit={(event) => handleSubmit(event, () => {
    const params: Record<string, number | string> = {};
    for (const row of rows) {
      const key = row.key.trim();
      if (!key) continue;
      if (params[key] !== undefined) throw new Error(`Duplicate parameter: ${key}`);
      if (row.numeric) params[key] = requiredNumber(row.value, key);
      else params[key] = row.value;
    }
    if ((kind === 'recipe' || kind === 'technique') && !recipeId) throw new Error('Choose the technique this entry inserts');
    return { type: 'library.add', projectId: project.id, kind, name: name.trim(), tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean), params,
      componentKind: ['stone', 'bead', 'finding'].includes(kind) ? kind as 'stone' | 'bead' | 'finding' : undefined,
      recipeId: kind === 'recipe' || kind === 'technique' ? recipeId : undefined,
      description: description.trim() || undefined, at: new Date().toISOString() };
  })}>
    <div className="form-grid"><SelectInput label="Entry kind" value={kind} onChange={changeKind} options={[...LIBRARY_ENTRY_KINDS]} /><TextInput label="Name" value={name} onChange={setName} required /><TextInput label="Tags (comma separated)" value={tags} onChange={setTags} /></div>
    <TextInput label="Description" value={description} onChange={setDescription} />
    {(kind === 'recipe' || kind === 'technique') && <Field label="Technique"><select aria-label="Technique" value={recipeId} onChange={(event) => setRecipeId(event.target.value)} required><option value="">Choose a technique</option>{recipes.map((recipe) => <option key={recipe.id} value={recipe.id}>{recipe.name}</option>)}</select></Field>}
    <div className="repeatable-section"><div className="section-actions"><h3>Parameters</h3><button type="button" onClick={() => setRows([...rows, { key: '', value: '', numeric: true }])}>Add parameter</button></div>
      {rows.length === 0 && <p className="muted">This entry uses the technique defaults. Add only the values you want to preset.</p>}
      {rows.map((row, index) => <div className="repeatable-row library-param-row" key={index}><input aria-label={`Parameter ${index + 1} name`} placeholder="Parameter name" value={row.key} onChange={(event) => setRows(rows.map((item, i) => i === index ? { ...item, key: event.target.value } : item))} /><input aria-label={`Parameter ${index + 1} value`} placeholder="Value" value={row.value} onChange={(event) => setRows(rows.map((item, i) => i === index ? { ...item, value: event.target.value } : item))} /><SelectInput label={`Parameter ${index + 1} type`} value={row.numeric ? 'number' : 'text'} onChange={(value) => setRows(rows.map((item, i) => i === index ? { ...item, numeric: value === 'number' } : item))} options={['number', 'text']} /><button type="button" onClick={() => setRows(rows.filter((_, i) => i !== index))}>Remove</button></div>)}
    </div>
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Save library entry" onCancel={onClose} disabled={!name.trim()} />
  </form></Dialog>;
}

