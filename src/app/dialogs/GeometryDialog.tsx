import React, { useState } from 'react';
import { Dialog } from './Dialog';
import { Field, FormButtons, NumberInput, requiredNumber, useCommandForm, valueOf } from './formControls';
import type { DialogRequest, GeometryDialogKind } from './types';
import { useAppStore } from '../store';
import { degreesToRadians } from '../../domain/units';
import type { Command } from '../../document/commands';

const DEFINITIONS: Record<GeometryDialogKind, { title: string; fields: [string, string, string][] }> = {
  line: { title: 'New line', fields: [['x1', 'Start X (mm)', '0'], ['y1', 'Start Y (mm)', '0'], ['x2', 'End X (mm)', '30'], ['y2', 'End Y (mm)', '0']] },
  circle: { title: 'New circle', fields: [['cx', 'Centre X (mm)', '0'], ['cy', 'Centre Y (mm)', '0'], ['r', 'Radius (mm)', '9']] },
  arc: { title: 'New arc', fields: [['cx', 'Centre X (mm)', '0'], ['cy', 'Centre Y (mm)', '0'], ['r', 'Radius (mm)', '10'], ['startDeg', 'Start angle (°)', '0'], ['sweepDeg', 'Sweep (°)', '90']] },
  cubic: { title: 'New cubic Bézier', fields: [['x0', 'Anchor X (mm)', '0'], ['y0', 'Anchor Y (mm)', '0'], ['x1', 'Handle out X (mm)', '10'], ['y1', 'Handle out Y (mm)', '10'], ['x2', 'Handle in X (mm)', '20'], ['y2', 'Handle in Y (mm)', '10'], ['x3', 'End X (mm)', '30'], ['y3', 'End Y (mm)', '0']] },
  rect: { title: 'New rectangle', fields: [['cx', 'Centre X (mm)', '0'], ['cy', 'Centre Y (mm)', '0'], ['w', 'Width (mm)', '30'], ['h', 'Height (mm)', '18']] },
  ellipse: { title: 'New ellipse', fields: [['cx', 'Centre X (mm)', '0'], ['cy', 'Centre Y (mm)', '0'], ['rx', 'Radius X (mm)', '12'], ['ry', 'Radius Y (mm)', '8']] },
  polygon: { title: 'New polygon', fields: [['cx', 'Centre X (mm)', '0'], ['cy', 'Centre Y (mm)', '0'], ['r', 'Radius (mm)', '10'], ['sides', 'Sides', '6']] },
  star: { title: 'New star', fields: [['cx', 'Centre X (mm)', '0'], ['cy', 'Centre Y (mm)', '0'], ['r', 'Outer radius (mm)', '11'], ['rInner', 'Inner radius (mm)', '4.4'], ['points', 'Points', '5']] }
};

export function GeometryDialog({ onClose, request }: { onClose: () => void; request: Extract<DialogRequest, { kind: 'geometry' }> }) {
  const project = useAppStore((state) => state.doc.project);
  const activeSketchId = useAppStore((state) => state.activeSketchId);
  const sketches = project.objectIds.map((id) => project.objects[id]).filter((object) => object.type === 'sketch');
  const [sketchId, setSketchId] = useState(activeSketchId && project.objects[activeSketchId]?.type === 'sketch' ? activeSketchId : (sketches[0]?.id ?? ''));
  const definition = DEFINITIONS[request.geometry];
  const [fields, setFields] = useState<Record<string, string>>(() => Object.fromEntries(definition.fields.map(([key, , fallback]) => [key, valueOf(request.values, key, fallback)])));
  const { error, handleSubmit } = useCommandForm(onClose);
  if (sketches.length === 0) return <Dialog title={definition.title} onClose={onClose}><p>Create a sketch before adding geometry.</p><div className="dialog-actions"><button onClick={onClose}>Close</button></div></Dialog>;
  const number = (key: string) => requiredNumber(fields[key] ?? '', definition.fields.find(([field]) => field === key)?.[1] ?? key);
  return <Dialog title={definition.title} onClose={onClose} wide={request.geometry === 'cubic'}><form onSubmit={(event) => handleSubmit(event, (): Command => {
    const at = new Date().toISOString();
    if (['rect', 'ellipse', 'polygon', 'star'].includes(request.geometry)) {
      const base = { cx: number('cx'), cy: number('cy') };
      const params = request.geometry === 'rect' ? { ...base, w: number('w'), h: number('h') }
        : request.geometry === 'ellipse' ? { ...base, rx: number('rx'), ry: number('ry') }
          : request.geometry === 'polygon' ? { ...base, r: number('r'), sides: Math.round(number('sides')) }
            : { ...base, r: number('r'), rInner: number('rInner'), points: Math.round(number('points')) };
      return { type: 'shape.add', projectId: project.id, sketchId, shape: request.geometry as 'rect', params, at } as Command;
    }
    if (request.geometry === 'line') return { type: 'curve.add', projectId: project.id, sketchId, kind: 'line', segment: { type: 'line', start: { x: number('x1'), y: number('y1') }, end: { x: number('x2'), y: number('y2') } }, at };
    if (request.geometry === 'cubic') return { type: 'curve.add', projectId: project.id, sketchId, kind: 'cubic', segment: { type: 'cubic', p0: { x: number('x0'), y: number('y0') }, p1: { x: number('x1'), y: number('y1') }, p2: { x: number('x2'), y: number('y2') }, p3: { x: number('x3'), y: number('y3') } }, at };
    const segment = { type: 'arc' as const, center: { x: number('cx'), y: number('cy') }, radiusMm: number('r'), startAngleRad: request.geometry === 'arc' ? degreesToRadians(number('startDeg')) : 0, sweepAngleRad: request.geometry === 'arc' ? degreesToRadians(number('sweepDeg')) : Math.PI * 2 };
    return { type: 'curve.add', projectId: project.id, sketchId, kind: 'arc', closed: request.geometry === 'circle', segment, at };
  })}>
    <Field label="Sketch"><select aria-label="Sketch" value={sketchId} onChange={(event) => setSketchId(event.target.value)}>{sketches.map((sketch) => <option key={sketch.id} value={sketch.id}>{sketch.name}</option>)}</select></Field>
    <div className="form-grid">{definition.fields.map(([key, label]) => <NumberInput key={key} label={label} value={fields[key]} onChange={(value) => setFields({ ...fields, [key]: value })} min={['r', 'rx', 'ry', 'w', 'h', 'sides', 'points'].includes(key) ? 0.000001 : undefined} step={key === 'sides' || key === 'points' ? 1 : 'any'} />)}</div>
    {error && <p className="error" role="alert">{error}</p>}
    <FormButtons submitLabel={`Add ${request.geometry === 'cubic' ? 'curve' : request.geometry}`} onCancel={onClose} />
  </form></Dialog>;
}
