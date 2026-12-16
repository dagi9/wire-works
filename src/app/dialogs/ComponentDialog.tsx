import React, { useState } from 'react';
import { Dialog } from './Dialog';
import { FormButtons, NumberInput, SelectInput, TextInput, optionalNumber, requiredNumber, useCommandForm, valueOf } from './formControls';
import type { DialogRequest } from './types';
import { useAppStore } from '../store';
import { FINDING_TYPES, STONE_SETTING_TYPES, findingDefaultSizeMm, type ComponentSpec, type CureStep, type FindingType, type StoneSettingType } from '../../domain/components';

const LABELS = { stone: 'Stone', bead: 'Bead', resin: 'Resin region', finding: 'Finding' } as const;
const DEFAULTS = {
  stone: { widthMm: '8', heightMm: '6', depthMm: '3', facetCount: '8' },
  bead: { outerDiameterMm: '4', holeDiameterMm: '1', opacity: '0.8' },
  resin: { widthMm: '20', heightMm: '14', depthMm: '3', layerCount: '1' },
  finding: { lengthMm: '10', wireDiameterMm: '0.8', holeDiameterMm: '1.2' }
};

export function ComponentDialog({ onClose, request }: { onClose: () => void; request: Extract<DialogRequest, { kind: 'component' }> }) {
  const project = useAppStore((state) => state.doc.project);
  const kind = request.component;
  const [name, setName] = useState(valueOf(request.values, 'name', LABELS[kind]));
  const [x, setX] = useState(valueOf(request.values, 'x', '0'));
  const [y, setY] = useState(valueOf(request.values, 'y', '0'));
  const [fields, setFields] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(DEFAULTS[kind]).map(([key, fallback]) => [key, valueOf(request.values, key, fallback)])));
  const [settingType, setSettingType] = useState<StoneSettingType>(valueOf(request.values, 'settingType', 'wire-wrap') as StoneSettingType);
  const [material, setMaterial] = useState(valueOf(request.values, 'material', 'glass'));
  const [findingType, setFindingType] = useState<FindingType>(valueOf(request.values, 'findingType', 'jump-ring') as FindingType);
  const [cureSchedule, setCureSchedule] = useState<CureStep[]>([]);
  const { error, handleSubmit } = useCommandForm(onClose);
  const update = (key: string, value: string) => setFields({ ...fields, [key]: value });
  const number = (key: string) => requiredNumber(fields[key] ?? '', key);
  const updateFinding = (value: string) => {
    const next = value as FindingType;
    setFindingType(next);
    const defaults = findingDefaultSizeMm(next);
    setFields({ ...fields, lengthMm: String(defaults.lengthMm), wireDiameterMm: String(defaults.wireDiameterMm), holeDiameterMm: String(defaults.holeDiameterMm ?? '') });
  };
  return <Dialog title={`Add ${LABELS[kind].toLowerCase()}`} onClose={onClose} wide={kind === 'resin'}><form onSubmit={(event) => handleSubmit(event, () => {
    const base = { name: name.trim() || LABELS[kind], position: { x: requiredNumber(x, 'X'), y: requiredNumber(y, 'Y') } };
    let spec: ComponentSpec;
    if (kind === 'stone') spec = { ...base, kind, widthMm: number('widthMm'), heightMm: number('heightMm'), depthMm: number('depthMm'), facetCount: Math.round(number('facetCount')), settingType };
    else if (kind === 'bead') spec = { ...base, kind, outerDiameterMm: number('outerDiameterMm'), holeDiameterMm: number('holeDiameterMm'), material: material.trim() || undefined, opacity: number('opacity') };
    else if (kind === 'resin') spec = { ...base, kind, widthMm: number('widthMm'), heightMm: number('heightMm'), depthMm: number('depthMm'), layerCount: Math.round(number('layerCount')), cureSchedule: cureSchedule.length > 0 ? cureSchedule : undefined };
    else spec = { ...base, kind, findingType, lengthMm: number('lengthMm'), wireDiameterMm: number('wireDiameterMm'), holeDiameterMm: optionalNumber(fields.holeDiameterMm ?? '', 'Hole diameter') };
    return { type: 'component.add', projectId: project.id, spec, at: new Date().toISOString() };
  })}>
    <div className="form-grid"><TextInput label="Name" value={name} onChange={setName} required /><NumberInput label="Position X (mm)" value={x} onChange={setX} /><NumberInput label="Position Y (mm)" value={y} onChange={setY} /></div>
    {kind === 'stone' && <div className="form-grid"><NumberInput label="Width (mm)" value={fields.widthMm} onChange={(v) => update('widthMm', v)} min={0.000001} /><NumberInput label="Height (mm)" value={fields.heightMm} onChange={(v) => update('heightMm', v)} min={0.000001} /><NumberInput label="Depth (mm)" value={fields.depthMm} onChange={(v) => update('depthMm', v)} min={0.000001} /><NumberInput label="Facet count" value={fields.facetCount} onChange={(v) => update('facetCount', v)} min={1} step={1} /><SelectInput label="Setting" value={settingType} onChange={(v) => setSettingType(v as StoneSettingType)} options={[...STONE_SETTING_TYPES]} /></div>}
    {kind === 'bead' && <div className="form-grid"><NumberInput label="Outer diameter (mm)" value={fields.outerDiameterMm} onChange={(v) => update('outerDiameterMm', v)} min={0.000001} /><NumberInput label="Hole diameter (mm)" value={fields.holeDiameterMm} onChange={(v) => update('holeDiameterMm', v)} min={0.000001} /><TextInput label="Material" value={material} onChange={setMaterial} /><NumberInput label="Opacity (0–1)" value={fields.opacity} onChange={(v) => update('opacity', v)} min={0} max={1} /></div>}
    {kind === 'resin' && <>
      <div className="form-grid"><NumberInput label="Width (mm)" value={fields.widthMm} onChange={(v) => update('widthMm', v)} min={0.000001} /><NumberInput label="Height (mm)" value={fields.heightMm} onChange={(v) => update('heightMm', v)} min={0.000001} /><NumberInput label="Depth (mm)" value={fields.depthMm} onChange={(v) => update('depthMm', v)} min={0.000001} /><NumberInput label="Layer count" value={fields.layerCount} onChange={(v) => update('layerCount', v)} min={1} step={1} /></div>
      <div className="repeatable-section"><div className="section-actions"><h3>Cure schedule (optional)</h3><button type="button" onClick={() => setCureSchedule([...cureSchedule, { layerIndex: cureSchedule.length, thicknessMm: number('depthMm'), uvTimeSec: 30, lampWatts: 36 }])}>Add cure step</button></div>
        {cureSchedule.map((step, index) => <div className="repeatable-row" key={index}><NumberInput label={`Layer ${index + 1} thickness (mm)`} value={String(step.thicknessMm)} onChange={(v) => setCureSchedule(cureSchedule.map((item, i) => i === index ? { ...item, thicknessMm: requiredNumber(v, 'Thickness') } : item))} min={0.000001} /><NumberInput label="UV time (seconds)" value={String(step.uvTimeSec)} onChange={(v) => setCureSchedule(cureSchedule.map((item, i) => i === index ? { ...item, uvTimeSec: requiredNumber(v, 'UV time') } : item))} min={0} /><NumberInput label="Lamp (W)" value={String(step.lampWatts)} onChange={(v) => setCureSchedule(cureSchedule.map((item, i) => i === index ? { ...item, lampWatts: requiredNumber(v, 'Lamp watts') } : item))} min={0.000001} /><button type="button" onClick={() => setCureSchedule(cureSchedule.filter((_, i) => i !== index).map((item, i) => ({ ...item, layerIndex: i })))}>Remove</button></div>)}
      </div>
    </>}
    {kind === 'finding' && <div className="form-grid"><SelectInput label="Finding type" value={findingType} onChange={updateFinding} options={[...FINDING_TYPES]} /><NumberInput label="Length (mm)" value={fields.lengthMm} onChange={(v) => update('lengthMm', v)} min={0.000001} /><NumberInput label="Wire diameter (mm)" value={fields.wireDiameterMm} onChange={(v) => update('wireDiameterMm', v)} min={0.000001} /><NumberInput label="Hole diameter (mm, optional)" value={fields.holeDiameterMm} onChange={(v) => update('holeDiameterMm', v)} min={0.000001} required={false} /></div>}
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel={`Add ${LABELS[kind].toLowerCase()}`} onCancel={onClose} />
  </form></Dialog>;
}
