import React, { useEffect, useState } from 'react';
import { Dialog } from './dialogs/Dialog';
import { CheckInput, Field, FormButtons, NumberInput, SelectInput, TextInput, optionalNumber, requiredNumber, useCommandForm } from './dialogs/formControls';
import { useAppStore } from './store';
import type { WireSurface, WireTemper } from '../domain/material';
import type { CalculationConfidence } from '../domain/confidence';
import type { CalibrationTestType, FixtureType } from '../domain/validation';

const now = () => new Date().toISOString();
const TEMPERS: WireTemper[] = ['dead-soft', 'half-hard', 'full-hard', 'unknown'];
const SURFACES: WireSurface[] = ['bare', 'coated'];
const TEST_TYPES: CalibrationTestType[] = ['mandrel-wrap-unload', 'controlled-bend-unload', 'coil-winding-release', 'repeated-bend', 'pull-through', 'coated-surface-damage'];
const FIXTURE_TYPES: FixtureType[] = ['mandrel', 'angle-bend', 'coil', 'pull-through', 'surface', 'other'];
const CONFIDENCE: CalculationConfidence[] = ['Exact', 'Measured', 'Interpolated', 'Extrapolated', 'Heuristic', 'Unavailable'];

export type BenchAction = 'material' | 'calibration' | 'fixture' | 'measurement' | 'specimen' | 'result' | 'release';
type BenchDialog = BenchAction | { reject: string } | null;

function MaterialDialog({ onClose }: { onClose: () => void }) {
  const projectId = useAppStore((state) => state.doc.project.id);
  const [fields, setFields] = useState<Record<string, string>>({ supplier: '', productName: '', lot: '', alloy: 'copper', nominalDiameterMm: '0.8', measuredDiameterMm: '', ovalityMm: '', measuredMassPerMeterG: '', stockLengthMm: '', coating: '', purchasedAt: '', notes: '' });
  const [temper, setTemper] = useState<WireTemper>('unknown');
  const [surface, setSurface] = useState<WireSurface>('bare');
  const { error, handleSubmit } = useCommandForm(onClose);
  const text = (key: string, label: string, required = false, type: 'text' | 'date' = 'text') => <TextInput label={label} value={fields[key]} onChange={(value) => setFields({ ...fields, [key]: value })} required={required} type={type} />;
  const number = (key: string, label: string, required = false) => <NumberInput label={label} value={fields[key]} onChange={(value) => setFields({ ...fields, [key]: value })} required={required} min={0.000001} />;
  return <Dialog title="Add material batch" onClose={onClose} wide><form onSubmit={(event) => handleSubmit(event, () => ({ type: 'material.batch.add', projectId, at: now(), batch: {
    supplier: fields.supplier.trim(), productName: fields.productName.trim(), lot: fields.lot.trim(), alloy: fields.alloy.trim(), temper, surface,
    nominalDiameterMm: requiredNumber(fields.nominalDiameterMm, 'Nominal diameter'), measuredDiameterMm: optionalNumber(fields.measuredDiameterMm, 'Measured diameter'), ovalityMm: optionalNumber(fields.ovalityMm, 'Ovality'),
    measuredMassPerMeterG: optionalNumber(fields.measuredMassPerMeterG, 'Measured mass'), stockLengthMm: optionalNumber(fields.stockLengthMm, 'Stock length'), coating: fields.coating.trim() || undefined,
    purchasedAt: fields.purchasedAt || undefined, notes: fields.notes.trim() || undefined
  } }))}>
    <div className="form-grid">{text('supplier', 'Supplier', true)}{text('productName', 'Product name', true)}{text('lot', 'Lot / batch', true)}{text('alloy', 'Alloy', true)}<SelectInput label="Temper" value={temper} onChange={(value) => setTemper(value as WireTemper)} options={TEMPERS} /><SelectInput label="Surface" value={surface} onChange={(value) => setSurface(value as WireSurface)} options={SURFACES} />{text('coating', 'Coating (optional)')}{number('nominalDiameterMm', 'Nominal diameter (mm)', true)}{number('measuredDiameterMm', 'Measured diameter (mm)')}{number('ovalityMm', 'Ovality (mm)')}{number('measuredMassPerMeterG', 'Measured mass (g/m)')}{number('stockLengthMm', 'Stock length (mm)')}{text('purchasedAt', 'Purchase date', false, 'date')}</div>
    <label className="form-field"><span>Notes</span><textarea aria-label="Notes" value={fields.notes} onChange={(event) => setFields({ ...fields, notes: event.target.value })} /></label>
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Add material batch" onCancel={onClose} />
  </form></Dialog>;
}

function CalibrationDialog({ onClose }: { onClose: () => void }) {
  const projectId = useAppStore((state) => state.doc.project.id);
  const [family, setFamily] = useState('copper');
  const [min, setMin] = useState('0.2');
  const [max, setMax] = useState('2');
  const [surfaces, setSurfaces] = useState<WireSurface[]>(['bare']);
  const [tempers, setTempers] = useState<WireTemper[]>([]);
  const [notes, setNotes] = useState('');
  const { error, setError, handleSubmit } = useCommandForm(onClose);
  const toggle = <T,>(list: T[], value: T, set: (next: T[]) => void) => set(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  return <Dialog title="Add calibration set" onClose={onClose}><form onSubmit={(event) => {
    if (surfaces.length === 0) { event.preventDefault(); setError('Select at least one surface'); return; }
    handleSubmit(event, () => ({ type: 'calibration.add', projectId, at: now(), calibration: { version: 1, materialFamily: family.trim(), diameterRangeMm: { min: requiredNumber(min, 'Minimum diameter'), max: requiredNumber(max, 'Maximum diameter') }, surfaces, tempers: tempers.length > 0 ? tempers : undefined, createdAt: now(), measurements: [], notes: notes.trim() || undefined } }));
  }}>
    <TextInput label="Material family" value={family} onChange={setFamily} required /><div className="form-grid"><NumberInput label="Minimum diameter (mm)" value={min} onChange={setMin} min={0.000001} /><NumberInput label="Maximum diameter (mm)" value={max} onChange={setMax} min={0.000001} /></div>
    <fieldset><legend>Surfaces covered</legend>{SURFACES.map((surface) => <CheckInput key={surface} label={surface} checked={surfaces.includes(surface)} onChange={() => toggle(surfaces, surface, setSurfaces)} />)}</fieldset>
    <fieldset><legend>Tempers covered (none selected = all)</legend>{TEMPERS.map((temper) => <CheckInput key={temper} label={temper} checked={tempers.includes(temper)} onChange={() => toggle(tempers, temper, setTempers)} />)}</fieldset>
    <TextInput label="Notes" value={notes} onChange={setNotes} />{error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Add calibration set" onCancel={onClose} />
  </form></Dialog>;
}

function FixtureDialog({ onClose }: { onClose: () => void }) {
  const projectId = useAppStore((state) => state.doc.project.id);
  const [name, setName] = useState('');
  const [type, setType] = useState<FixtureType>('mandrel');
  const [mandrels, setMandrels] = useState('');
  const [angle, setAngle] = useState('');
  const [notes, setNotes] = useState('');
  const { error, handleSubmit } = useCommandForm(onClose);
  return <Dialog title="Add calibration fixture" onClose={onClose}><form onSubmit={(event) => handleSubmit(event, () => ({ type: 'fixture.add', projectId, at: now(), fixture: { name: name.trim(), type, mandrelDiametersMm: mandrels.trim() ? mandrels.split(',').map((value) => requiredNumber(value, 'Mandrel diameter')) : undefined, angleReferenceDeg: optionalNumber(angle, 'Angle reference'), notes: notes.trim() || undefined } }))}>
    <TextInput label="Fixture name" value={name} onChange={setName} required /><SelectInput label="Fixture type" value={type} onChange={(value) => setType(value as FixtureType)} options={FIXTURE_TYPES} /><TextInput label="Mandrel diameters (mm, comma separated)" value={mandrels} onChange={setMandrels} /><NumberInput label="Angle reference (°, optional)" value={angle} onChange={setAngle} required={false} /><TextInput label="Notes" value={notes} onChange={setNotes} />
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Add fixture" onCancel={onClose} disabled={!name.trim()} />
  </form></Dialog>;
}

interface ReadingRow { key: string; value: string; numeric: boolean }
function ReadingRows({ title, rows, setRows, numericOnly = false }: { title: string; rows: ReadingRow[]; setRows: (rows: ReadingRow[]) => void; numericOnly?: boolean }) {
  return <div className="repeatable-section"><div className="section-actions"><h3>{title}</h3><button type="button" onClick={() => setRows([...rows, { key: '', value: '', numeric: true }])}>Add reading</button></div>{rows.map((row, index) => <div className="repeatable-row" key={index}><input aria-label={`${title} ${index + 1} name`} placeholder="Reading name" value={row.key} onChange={(event) => setRows(rows.map((item, i) => i === index ? { ...item, key: event.target.value } : item))} /><input aria-label={`${title} ${index + 1} value`} placeholder="Value" value={row.value} onChange={(event) => setRows(rows.map((item, i) => i === index ? { ...item, value: event.target.value } : item))} />{!numericOnly && <SelectInput label={`${title} ${index + 1} type`} value={row.numeric ? 'number' : 'text'} onChange={(value) => setRows(rows.map((item, i) => i === index ? { ...item, numeric: value === 'number' } : item))} options={['number', 'text']} />}<button type="button" onClick={() => setRows(rows.filter((_, i) => i !== index))}>Remove</button></div>)}</div>;
}

function MeasurementDialog({ onClose }: { onClose: () => void }) {
  const project = useAppStore((state) => state.doc.project);
  const materials = Object.values(project.materials);
  const fixtures = Object.values(project.fixtures);
  const [fields, setFields] = useState({ calibrationSetId: '', materialBatchId: materials[0]?.id ?? '', fixtureId: fixtures[0]?.id ?? '', testType: TEST_TYPES[0] as string, date: now().slice(0, 10), operator: '', specimenId: '', method: '' });
  const [valid, setValid] = useState(true);
  const [rawRows, setRawRows] = useState<ReadingRow[]>([]);
  const [derivedRows, setDerivedRows] = useState<ReadingRow[]>([]);
  const { error, handleSubmit } = useCommandForm(onClose);
  const update = (key: string, value: string) => setFields({ ...fields, [key]: value });
  if (materials.length === 0 || fixtures.length === 0) return <Dialog title="Add calibration measurement" onClose={onClose}><p>Add a material batch and a fixture before recording a measurement.</p><div className="dialog-actions"><button onClick={onClose}>Close</button></div></Dialog>;
  return <Dialog title="Add calibration measurement" onClose={onClose} wide><form onSubmit={(event) => {
    handleSubmit(event, () => {
      const raw: Record<string, number | string> = {};
      const derived: Record<string, number> = {};
      for (const row of rawRows) if (row.key.trim()) { if (raw[row.key.trim()] !== undefined || derived[row.key.trim()] !== undefined) throw new Error(`Duplicate reading: ${row.key}`); raw[row.key.trim()] = row.numeric ? requiredNumber(row.value, row.key) : row.value; }
      for (const row of derivedRows) if (row.key.trim()) { if (raw[row.key.trim()] !== undefined || derived[row.key.trim()] !== undefined) throw new Error(`Duplicate reading: ${row.key}`); derived[row.key.trim()] = requiredNumber(row.value, row.key); }
      return { type: 'calibration.measurement.add', projectId: project.id, at: now(), measurement: { calibrationSetId: fields.calibrationSetId || undefined, materialBatchId: fields.materialBatchId, fixtureId: fields.fixtureId, testType: fields.testType as CalibrationTestType, date: fields.date, operator: fields.operator.trim(), specimenId: fields.specimenId.trim(), method: fields.method.trim(), raw, derived, valid, createdAt: now() } };
    });
  }}>
    <div className="form-grid"><Field label="Calibration set"><select aria-label="Calibration set" value={fields.calibrationSetId} onChange={(event) => update('calibrationSetId', event.target.value)}><option value="">Unassigned</option>{Object.values(project.calibrations).map((set) => <option key={set.id} value={set.id}>{set.materialFamily} · {set.diameterRangeMm.min}–{set.diameterRangeMm.max} mm</option>)}</select></Field><Field label="Material batch"><select aria-label="Material batch" value={fields.materialBatchId} onChange={(event) => update('materialBatchId', event.target.value)}>{materials.map((batch) => <option key={batch.id} value={batch.id}>{batch.productName} · {batch.lot}</option>)}</select></Field><Field label="Fixture"><select aria-label="Fixture" value={fields.fixtureId} onChange={(event) => update('fixtureId', event.target.value)}>{fixtures.map((fixture) => <option key={fixture.id} value={fixture.id}>{fixture.name}</option>)}</select></Field><SelectInput label="Test type" value={fields.testType} onChange={(value) => update('testType', value)} options={TEST_TYPES} /><TextInput label="Test date" type="date" value={fields.date} onChange={(value) => update('date', value)} required /><TextInput label="Operator" value={fields.operator} onChange={(value) => update('operator', value)} required /><TextInput label="Specimen identifier" value={fields.specimenId} onChange={(value) => update('specimenId', value)} required /><TextInput label="Method" value={fields.method} onChange={(value) => update('method', value)} required /></div>
    <CheckInput label="Measurement is valid" checked={valid} onChange={setValid} /><ReadingRows title="Raw readings" rows={rawRows} setRows={setRawRows} /><ReadingRows title="Derived readings" rows={derivedRows} setRows={setDerivedRows} numericOnly />
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Add measurement" onCancel={onClose} disabled={!fields.operator.trim() || !fields.specimenId.trim() || !fields.method.trim()} />
  </form></Dialog>;
}

function RejectMeasurementDialog({ measurementId, onClose }: { measurementId: string; onClose: () => void }) {
  const projectId = useAppStore((state) => state.doc.project.id);
  const [reason, setReason] = useState('');
  const { error, handleSubmit } = useCommandForm(onClose);
  return <Dialog title="Reject measurement" onClose={onClose}><form onSubmit={(event) => handleSubmit(event, () => ({ type: 'calibration.measurement.setValidity', projectId, measurementId, valid: false, rejectionReason: reason.trim(), at: now() }))}><TextInput label="Rejection reason" value={reason} onChange={setReason} required />{error && <p className="error">{error}</p>}<FormButtons submitLabel="Reject measurement" onCancel={onClose} disabled={!reason.trim()} /></form></Dialog>;
}

function SpecimenDialog({ onClose }: { onClose: () => void }) {
  const project = useAppStore((state) => state.doc.project);
  const materials = Object.values(project.materials);
  const [description, setDescription] = useState('Physical test specimen');
  const [batch, setBatch] = useState(materials[0]?.id ?? '');
  const [calibration, setCalibration] = useState('');
  const [feature, setFeature] = useState('');
  const [strand, setStrand] = useState('');
  const [quantity, setQuantity] = useState('');
  const [expected, setExpected] = useState('');
  const [unit, setUnit] = useState('mm');
  const [confidence, setConfidence] = useState<CalculationConfidence>('Heuristic');
  const { error, handleSubmit } = useCommandForm(onClose);
  if (materials.length === 0) return <Dialog title="Add physical specimen" onClose={onClose}><p>Add a material batch before creating a specimen.</p><div className="dialog-actions"><button onClick={onClose}>Close</button></div></Dialog>;
  return <Dialog title="Add physical specimen" onClose={onClose} wide><form onSubmit={(event) => handleSubmit(event, () => ({ type: 'physicalTest.specimen.add', projectId: project.id, at: now(), specimen: { description: description.trim(), materialBatchId: batch, calibrationSetId: calibration || undefined, featureId: feature || undefined, strandId: strand || undefined, quantity: quantity.trim() || undefined, expected: expected.trim() ? { value: requiredNumber(expected, 'Expected value'), unit: unit.trim() || 'mm', confidence } : undefined, createdAt: now() } }))}>
    <TextInput label="Description" value={description} onChange={setDescription} required /><div className="form-grid"><Field label="Material batch"><select aria-label="Material batch" value={batch} onChange={(event) => setBatch(event.target.value)}>{materials.map((item) => <option key={item.id} value={item.id}>{item.productName} · {item.lot}</option>)}</select></Field><Field label="Calibration set"><select aria-label="Calibration set" value={calibration} onChange={(event) => setCalibration(event.target.value)}><option value="">Unassigned</option>{Object.values(project.calibrations).map((item) => <option key={item.id} value={item.id}>{item.materialFamily}</option>)}</select></Field><Field label="Feature (optional)"><select aria-label="Feature" value={feature} onChange={(event) => setFeature(event.target.value)}><option value="">Whole material batch</option>{Object.values(project.features).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.kind}</option>)}</select></Field><Field label="Strand (optional)"><select aria-label="Strand" value={strand} onChange={(event) => setStrand(event.target.value)}><option value="">No specific strand</option>{Object.values(project.objects).filter((object) => object.type === 'strand').map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field><TextInput label="Quantity (optional)" value={quantity} onChange={setQuantity} placeholder="bandWidthMm, bendRadiusMm…" /></div>
    <fieldset><legend>Optional expected result</legend><div className="form-grid"><NumberInput label="Expected value" value={expected} onChange={setExpected} required={false} /><TextInput label="Unit" value={unit} onChange={setUnit} /><SelectInput label="Confidence" value={confidence} onChange={(value) => setConfidence(value as CalculationConfidence)} options={CONFIDENCE} /></div></fieldset>
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Add specimen" onCancel={onClose} disabled={!description.trim()} />
  </form></Dialog>;
}

function ResultDialog({ onClose }: { onClose: () => void }) {
  const project = useAppStore((state) => state.doc.project);
  const specimens = Object.values(project.specimens);
  const [specimenId, setSpecimenId] = useState(specimens[0]?.id ?? '');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState('mm');
  const [decision, setDecision] = useState('auto');
  const [reason, setReason] = useState('');
  const { error, handleSubmit } = useCommandForm(onClose);
  if (specimens.length === 0) return <Dialog title="Record physical result" onClose={onClose}><p>Create a physical specimen before recording its result.</p><div className="dialog-actions"><button onClick={onClose}>Close</button></div></Dialog>;
  return <Dialog title="Record physical result" onClose={onClose}><form onSubmit={(event) => handleSubmit(event, () => ({ type: 'physicalTest.result.record', projectId: project.id, specimenId, measuredValue: requiredNumber(value, 'Measured value'), unit: unit.trim() || 'mm', accepted: decision === 'auto' ? undefined : decision === 'accepted', reason: reason.trim() || undefined, at: now() }))}>
    <Field label="Specimen"><select aria-label="Specimen" value={specimenId} onChange={(event) => setSpecimenId(event.target.value)}>{specimens.map((specimen) => <option key={specimen.id} value={specimen.id}>{specimen.description}</option>)}</select></Field><div className="form-grid"><NumberInput label="Measured value" value={value} onChange={setValue} /><TextInput label="Unit" value={unit} onChange={setUnit} required /><SelectInput label="Decision" value={decision} onChange={setDecision} options={[{ value: 'auto', label: 'Decide from tolerance' }, { value: 'accepted', label: 'Accept' }, { value: 'rejected', label: 'Reject' }]} /></div><TextInput label="Reason / notes" value={reason} onChange={setReason} />
    {error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Record result" onCancel={onClose} />
  </form></Dialog>;
}

function ReleaseDialog({ onClose }: { onClose: () => void }) {
  const project = useAppStore((state) => state.doc.project);
  const setSelection = useAppStore((state) => state.setSelection);
  const features = Object.values(project.features);
  const [featureId, setFeatureId] = useState(features[0]?.id ?? '');
  const [label, setLabel] = useState<'Preview' | 'ManufacturingValidated'>('Preview');
  const { error, submit } = useCommandForm(onClose);
  if (features.length === 0) return <Dialog title="Set release label" onClose={onClose}><p>Create a sketch, product, or weave before setting a release label.</p><div className="dialog-actions"><button onClick={onClose}>Close</button></div></Dialog>;
  return <Dialog title="Set release label" onClose={onClose}><form onSubmit={(event) => {
    event.preventDefault();
    const feature = project.features[featureId];
    const ok = submit({ type: 'feature.setReleaseLabel', projectId: project.id, featureId, label, at: now() });
    if (ok && feature) setSelection([feature.objectId]);
  }}>
    <Field label="Feature"><select aria-label="Feature" value={featureId} onChange={(event) => setFeatureId(event.target.value)}>{features.map((feature) => <option key={feature.id} value={feature.id}>{feature.name} · {feature.kind} · {feature.confidence}</option>)}</select></Field><SelectInput label="Release label" value={label} onChange={(value) => setLabel(value as typeof label)} options={[{ value: 'Preview', label: 'Preview' }, { value: 'ManufacturingValidated', label: 'ManufacturingValidated' }]} />
    {label === 'ManufacturingValidated' && <p className="warn">The app will require an accepted physical result for this feature or its material batch. There is no bypass.</p>}{error && <p className="error" role="alert">{error}</p>}<FormButtons submitLabel="Set release label" onCancel={onClose} />
  </form></Dialog>;
}

export function BenchWorkspace({ action, onActionHandled }: { action?: BenchAction; onActionHandled?: () => void }) {
  const project = useAppStore((state) => state.doc.project);
  const [dialog, setDialog] = useState<BenchDialog>(null);
  useEffect(() => {
    if (action) setDialog(action);
  }, [action]);
  const close = () => {
    setDialog(null);
    onActionHandled?.();
  };
  const materials = Object.values(project.materials);
  const calibrations = Object.values(project.calibrations);
  const fixtures = Object.values(project.fixtures);
  const measurements = Object.values(project.measurements);
  const specimens = Object.values(project.specimens);
  const results = Object.values(project.testResults);
  return <div className="bench-workspace">
    <section className="panel-section"><div className="section-actions"><h3>Materials</h3><button onClick={() => setDialog('material')}>Add material</button></div>{materials.length === 0 ? <p className="empty-note">Record the actual wire batch before trusting predictions.</p> : materials.map((batch) => <div className="bench-record" key={batch.id}><strong>{batch.productName}</strong><span>{batch.supplier} · lot {batch.lot}</span><span>{batch.alloy} · {batch.temper} · {batch.surface} · Ø{batch.measuredDiameterMm ?? batch.nominalDiameterMm} mm</span></div>)}</section>
    <section className="panel-section"><div className="section-actions"><h3>Calibration</h3><span className="button-group"><button onClick={() => setDialog('calibration')}>Add set</button><button onClick={() => setDialog('fixture')}>Add fixture</button><button onClick={() => setDialog('measurement')}>Add measurement</button></span></div>{calibrations.map((set) => <div className="bench-record" key={set.id}><strong>{set.materialFamily}</strong><span>Ø{set.diameterRangeMm.min}–{set.diameterRangeMm.max} mm · {set.surfaces.join(', ')}</span></div>)}{fixtures.map((fixture) => <div className="bench-record" key={fixture.id}><strong>{fixture.name}</strong><span>Fixture · {fixture.type}</span></div>)}{measurements.map((measurement) => <div className="bench-record" key={measurement.id}><strong>{measurement.testType}</strong><span>{measurement.specimenId} · {measurement.date} · {measurement.valid ? 'valid' : `rejected: ${measurement.rejectionReason ?? 'no reason'}`}</span>{measurement.valid && <button onClick={() => setDialog({ reject: measurement.id })}>Reject</button>}</div>)}{calibrations.length + fixtures.length + measurements.length === 0 && <p className="empty-note">Add calibration coverage, fixtures, and measured readings.</p>}</section>
    <section className="panel-section"><div className="section-actions"><h3>Physical validation</h3><span className="button-group"><button onClick={() => setDialog('specimen')}>Add specimen</button><button onClick={() => setDialog('result')}>Record result</button><button onClick={() => setDialog('release')}>Release</button></span></div>{specimens.map((specimen) => <div className="bench-record" key={specimen.id}><strong>{specimen.description}</strong><span>{specimen.quantity ?? 'general specimen'}{specimen.expected ? ` · expected ${specimen.expected.value} ${specimen.expected.unit}` : ''}</span></div>)}{results.map((result) => <div className="bench-record" key={result.id}><strong>{result.accepted ? 'Accepted' : 'Rejected'} · {result.measuredValue} {result.unit}</strong><span>{project.specimens[result.specimenId]?.description ?? result.specimenId}{result.withinTolerance !== undefined ? ` · ${result.withinTolerance ? 'within' : 'outside'} tolerance` : ''}</span></div>)}{specimens.length + results.length === 0 && <p className="empty-note">Physical evidence is required before ManufacturingValidated.</p>}</section>
    {dialog === 'material' && <MaterialDialog onClose={close} />}{dialog === 'calibration' && <CalibrationDialog onClose={close} />}{dialog === 'fixture' && <FixtureDialog onClose={close} />}{dialog === 'measurement' && <MeasurementDialog onClose={close} />}{typeof dialog === 'object' && dialog && <RejectMeasurementDialog measurementId={dialog.reject} onClose={close} />}{dialog === 'specimen' && <SpecimenDialog onClose={close} />}{dialog === 'result' && <ResultDialog onClose={close} />}{dialog === 'release' && <ReleaseDialog onClose={close} />}
  </div>;
}
