import React, { useState } from 'react';
import type { RenderedCurve } from './sketchGeometry';
import type { RenderedComponent } from './componentRendering';
import {
  alignDeltas,
  alignGroupDeltas,
  distributeDeltas,
  distributeGroupDeltas,
  groupBBox,
  selectionBBox
} from './arrange';
import { mirrorHorizontal, mirrorVertical, rotateAbout, scaleAbout, translate, transformSegment } from '../geometry/affine';
import type { CurveSegment } from '../geometry/curves';
import { useAppStore } from './store';
import { collectClipboardGroup } from './clipboard';
import { isGroupObject } from '../domain/groups';
import type { GroupObject } from '../domain/objects';

const now = () => new Date().toISOString();
const num = (v: string, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export function ArrangePanel({ curves, components = [] }: { curves: RenderedCurve[]; components?: RenderedComponent[] }) {
  const selectedIds = useAppStore((s) => s.selectedCurveIds);
  const dispatchCommand = useAppStore((s) => s.dispatchCommand);
  const project = useAppStore((s) => s.doc.project);
  const projectId = useAppStore((s) => s.doc.project.id);
  const [dx, setDx] = useState('0');
  const [dy, setDy] = useState('0');
  const [rot, setRot] = useState('15');
  const [scale, setScale] = useState('1.5');
  const [arrayCount, setArrayCount] = useState('4');
  const [arrayDx, setArrayDx] = useState('15');
  const [arrayDy, setArrayDy] = useState('0');
  const [arrayStep, setArrayStep] = useState('30');
  const [offsetMm, setOffsetMm] = useState('2');
  const [filletMm, setFilletMm] = useState('3');

  // E24: a selected group is manipulated as one unit.
  const selectedGroups: GroupObject[] = selectedIds
    .map((id) => project.objects[id])
    .filter((object): object is GroupObject => !!object && isGroupObject(object));
  const groupBoxes = selectedGroups.map((group) => ({ groupId: group.id, box: groupBBox(project, group, curves, components) }));

  const selectedCurves = curves.filter((c) => selectedIds.includes(c.id));
  if (selectedCurves.length === 0 && selectedGroups.length === 0) return null;

  const box =
    selectedCurves.length > 0
      ? selectionBBox(selectedCurves)
      : groupBoxes
          .map((entry) => entry.box)
          .reduce(
            (acc, b) => ({
              minX: Math.min(acc.minX, b.minX),
              minY: Math.min(acc.minY, b.minY),
              maxX: Math.max(acc.maxX, b.maxX),
              maxY: Math.max(acc.maxY, b.maxY)
            }),
            { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
          );
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;

  const bySketch = new Map<string, RenderedCurve[]>();
  for (const c of selectedCurves) {
    const list = bySketch.get(c.sketchId) ?? [];
    list.push(c);
    bySketch.set(c.sketchId, list);
  }

  const dispatchTransform = (matrix: [number, number, number, number, number, number]) => {
    // E24: the members of a group move together — one command, one undo step.
    for (const group of selectedGroups) {
      dispatchCommand({ type: 'group.transform', projectId, groupId: group.id, matrix, at: now() } as never);
    }
    for (const [sketchId, list] of bySketch) {
      dispatchCommand({ type: 'curve.transform', projectId, sketchId, curveIds: list.map((c) => c.id), matrix, at: now() } as never);
    }
  };
  const translateShared = (deltas: { id: string; dx: number; dy: number }[]) => {
    const deltaById = new Map(deltas.map((d) => [d.id, d]));
    for (const [sketchId, list] of bySketch) {
      const segments: { curveId: string; segment: CurveSegment }[] = [];
      for (const c of list) {
        const d = deltaById.get(c.id);
        if (!d) continue;
        segments.push({ curveId: c.id, segment: transformSegment(c.segment, translate(d.dx, d.dy)) });
      }
      if (segments.length) dispatchCommand({ type: 'curve.setSegments', projectId, sketchId, segments, at: now() } as never);
    }
  };
  /** E24: align and distribute move whole groups. */
  const alignGroups = (mode: Parameters<typeof alignGroupDeltas>[1]) => {
    for (const delta of alignGroupDeltas(groupBoxes, mode)) {
      dispatchCommand({
        type: 'group.transform',
        projectId,
        groupId: delta.groupId,
        matrix: [1, 0, 0, 1, delta.dx, delta.dy],
        at: now()
      } as never);
    }
  };
  const distributeGroups = (axis: 'h' | 'v') => {
    for (const delta of distributeGroupDeltas(groupBoxes, axis)) {
      dispatchCommand({
        type: 'group.transform',
        projectId,
        groupId: delta.groupId,
        matrix: [1, 0, 0, 1, delta.dx, delta.dy],
        at: now()
      } as never);
    }
  };
  /** E24: an array of a group copies the whole section. */
  const arrayGroups = (mode: 'linear' | 'radial') => {
    for (const group of selectedGroups) {
      const payload = collectClipboardGroup(project, group.id);
      if (!payload) continue;
      const sketchId = payload.sketchId ?? project.objectIds.find((id) => project.objects[id]?.type === 'sketch');
      if (!sketchId) continue;
      const count = Math.max(1, Math.floor(num(arrayCount, 1)));
      for (let k = 1; k <= count; k += 1) {
        const offsetX = mode === 'linear' ? num(arrayDx) * k : 0;
        const offsetY = mode === 'linear' ? num(arrayDy) * k : 0;
        dispatchCommand({
          type: 'group.paste',
          projectId,
          sketchId,
          name: group.name,
          members: payload.members,
          offsetX,
          offsetY,
          idSeed: `grp_array_${group.id}_${k}`,
          at: now()
        } as never);
      }
    }
  };

  const sel2 = selectedCurves.length === 2;
  const twoLines = sel2 && selectedCurves.every((c) => c.kind === 'line');

  const m = (x: { a: number; b: number; c: number; d: number; tx: number; ty: number }): [number, number, number, number, number, number] => [x.a, x.b, x.c, x.d, x.tx, x.ty];

  return (
    <div className="panel-section arrange-panel">
      <h3>Arrange ({selectedCurves.length})</h3>

      <div className="row" title="Move selection">
        <input className="num-inline" type="number" step="0.5" value={dx} onChange={(e) => setDx(e.target.value)} aria-label="move dx" />
        <input className="num-inline" type="number" step="0.5" value={dy} onChange={(e) => setDy(e.target.value)} aria-label="move dy" />
        <button onClick={() => dispatchTransform([1, 0, 0, 1, num(dx), num(dy)])}>Move</button>
        <button onClick={() => dispatchTransform(m(rotateAbout(cx, cy, (num(rot) * Math.PI) / 180)))}>Rotate</button>
        <input className="num-inline" type="number" step="1" value={rot} onChange={(e) => setRot(e.target.value)} aria-label="rotate deg" style={{ width: 44 }} />
        <button onClick={() => dispatchTransform(m(scaleAbout(cx, cy, Math.max(0.01, num(scale, 1)))))}>Scale</button>
        <input className="num-inline" type="number" step="0.05" value={scale} onChange={(e) => setScale(e.target.value)} aria-label="scale factor" style={{ width: 44 }} />
      </div>

      <div className="row">
        <button title="Mirror across vertical axis through selection centre" onClick={() => dispatchTransform(m(mirrorVertical(cx)))}>Flip H</button>
        <button title="Mirror across horizontal axis through selection centre" onClick={() => dispatchTransform(m(mirrorHorizontal(cy)))}>Flip V</button>
      </div>

      <div className="row">
        <button title="Align left edges" onClick={() => { translateShared(alignDeltas(selectedCurves, 'left')); alignGroups('left'); }}>⇤ L</button>
        <button title="Align centres horizontally" onClick={() => { translateShared(alignDeltas(selectedCurves, 'hcenter')); alignGroups('hcenter'); }}>↔ C</button>
        <button title="Align right edges" onClick={() => { translateShared(alignDeltas(selectedCurves, 'right')); alignGroups('right'); }}>R ⇥</button>
        <button title="Align top edges" onClick={() => { translateShared(alignDeltas(selectedCurves, 'top')); alignGroups('top'); }}>⊤ T</button>
        <button title="Align centres vertically" onClick={() => { translateShared(alignDeltas(selectedCurves, 'vcenter')); alignGroups('vcenter'); }}>⇕ M</button>
        <button title="Align bottom edges" onClick={() => { translateShared(alignDeltas(selectedCurves, 'bottom')); alignGroups('bottom'); }}>B ⊥</button>
        <button title="Distribute horizontally" onClick={() => { translateShared(distributeDeltas(selectedCurves, 'h')); distributeGroups('h'); }}>Dist H</button>
        <button title="Distribute vertically" onClick={() => { translateShared(distributeDeltas(selectedCurves, 'v')); distributeGroups('v'); }}>Dist V</button>
      </div>

      <div className="row" title="Linear array">
        <input className="num-inline" type="number" min={1} max={256} value={arrayCount} onChange={(e) => setArrayCount(e.target.value)} aria-label="array count" />
        <input className="num-inline" type="number" step="1" value={arrayDx} onChange={(e) => setArrayDx(e.target.value)} aria-label="array dx mm" />
        <input className="num-inline" type="number" step="1" value={arrayDy} onChange={(e) => setArrayDy(e.target.value)} aria-label="array dy mm" />
        <button onClick={() => { bySketch.forEach((list, sketchId) => dispatchCommand({ type: 'curve.array', projectId, sketchId, curveIds: list.map((c) => c.id), mode: 'linear', count: Math.max(1, Math.floor(num(arrayCount, 1))), dx: num(arrayDx), dy: num(arrayDy), centerX: 0, centerY: 0, angleStepDeg: 0, at: now() } as never)); arrayGroups('linear'); }}>Array →</button>
      </div>
      <div className="row" title="Radial array about the selection centre">
        <input className="num-inline" type="number" step="1" value={arrayStep} onChange={(e) => setArrayStep(e.target.value)} aria-label="angle step degrees" style={{ width: 56 }} />
        <span style={{ color: 'var(--muted)' }}>°/copy</span>
        <button onClick={() => { bySketch.forEach((list, sketchId) => dispatchCommand({ type: 'curve.array', projectId, sketchId, curveIds: list.map((c) => c.id), mode: 'radial', count: Math.max(1, Math.floor(num(arrayCount, 1))), dx: 0, dy: 0, centerX: cx, centerY: cy, angleStepDeg: num(arrayStep, 30), at: now() } as never)); arrayGroups('radial'); }}>Radial ✳</button>
      </div>

      <div className="row">
        <input className="num-inline" type="number" step="0.1" value={offsetMm} onChange={(e) => setOffsetMm(e.target.value)} aria-label="offset mm" style={{ width: 56 }} />
        <button title="Offset selected curve (lines and arcs)" onClick={() => {
          for (const [sketchId, list] of bySketch) {
            for (const c of list) {
              if (c.kind === 'cubic') continue;
              dispatchCommand({ type: 'curve.offset', projectId, sketchId, curveId: c.id, distanceMm: num(offsetMm, 1), at: now() } as never);
            }
          }
        }}>Offset</button>
        <input className="num-inline" type="number" step="0.5" value={filletMm} onChange={(e) => setFilletMm(e.target.value)} aria-label="fillet radius mm" style={{ width: 56 }} />
        <button disabled={!twoLines} title="Round the shared corner of two selected lines" onClick={() => {
          if (selectedCurves.length !== 2) return;
          const sketchId = selectedCurves[0].sketchId;
          dispatchCommand({ type: 'curve.fillet', projectId, sketchId, curveIds: [selectedCurves[0].id, selectedCurves[1].id], radiusMm: Math.max(0.01, num(filletMm, 1)), at: now() } as never);
        }}>Fillet</button>
        <button disabled={!sel2} title="Split both curves at their intersection points" onClick={() => {
          if (selectedCurves.length !== 2) return;
          const sketchId = selectedCurves[0].sketchId;
          dispatchCommand({ type: 'curve.splitAtIntersections', projectId, sketchId, curveIds: [selectedCurves[0].id, selectedCurves[1].id], at: now() } as never);
        }}>Split ∩</button>
      </div>
    </div>
  );
}
