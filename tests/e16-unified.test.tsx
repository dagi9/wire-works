import { beforeEach, describe, expect, it } from 'vitest';
import { act } from '@testing-library/react';
import { createDocument } from '../src/document/store';
import { useAppStore } from '../src/app/store';
import { presetCamera, VIEW_PRESETS } from '../src/app/viewPresets';
import { makeStrandFromSelection } from '../src/app/makeStrand';
import { projectCurves } from '../src/app/sketchGeometry';
import type { SketchObject, StrandObject } from '../src/domain/objects';

const at = (n: number) => `2026-12-04T03:00:${String(n).padStart(2, '0')}.000Z`;

function freshStore() {
  const doc = createDocument('E16 test');
  act(() => {
    useAppStore.setState({
      base: doc.project,
      doc,
      future: [],
      selectedCurveIds: [],
      tool: 'select',
      activeSketchId: undefined,
      status: 'Ready'
    });
  });
  return doc.project.id;
}

describe('view presets', () => {
  it('offers sensible presets for a flat XY-plane model', () => {
    expect(VIEW_PRESETS.map((p) => p.id)).toEqual(['iso', 'front', 'left']);
    expect(presetCamera('front', 100).position).toEqual([0, 0, 100]);
    expect(presetCamera('iso', 100).up).toEqual([0, 1, 0]);
    const [x, y, z] = presetCamera('iso', 100).position;
    expect(Math.hypot(x, y, z)).toBeCloseTo(Math.hypot(62, -62, 66) * 1.0, 0);
  });
});

describe('makeStrandFromSelection', () => {
  beforeEach(() => freshStore());

  it('copies the selected curves into a new sketch and wraps them as a strand', () => {
    const projectId = useAppStore.getState().doc.project.id;
    const s = useAppStore.getState();
    s.dispatchCommand({ type: 'sketch.add', projectId, name: 'Source', at: at(0) } as never);
    const sketchId = useAppStore.getState().activeSketchId!;
    s.dispatchCommand({ type: 'curve.add', projectId, sketchId, kind: 'line', segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } }, at: at(1) } as never);
    s.dispatchCommand({ type: 'curve.add', projectId, sketchId, kind: 'arc', segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 8, startAngleRad: 0, sweepAngleRad: Math.PI / 2 }, at: at(2) } as never);

    const sketches = Object.values(useAppStore.getState().doc.project.objects).filter((o): o is SketchObject => o.type === 'sketch');
    const curves = projectCurves(sketches);
    const ok = makeStrandFromSelection((cmd) => useAppStore.getState().dispatchCommand(cmd as never), projectId, curves, 'Pair');
    expect(ok).toBe(true);

    const project = useAppStore.getState().doc.project;
    const newSketches = Object.values(project.objects).filter((o): o is SketchObject => o.type === 'sketch' && o.id !== sketchId);
    expect(newSketches).toHaveLength(1);
    expect(newSketches[0].curveIds).toHaveLength(2);
    expect(newSketches[0].curveIds).not.toContain(sketches[0].curveIds[0]);

    const strands = Object.values(project.objects).filter((o): o is StrandObject => o.type === 'strand');
    expect(strands).toHaveLength(1);
    expect(strands[0].sketchId).toBe(newSketches[0].id);
    expect(strands[0].name).toBe('Pair strand');

    // source sketch untouched
    const source = project.objects[sketchId] as SketchObject;
    expect(source.curveIds).toHaveLength(2);
  });

  it('returns false for an empty selection', () => {
    const projectId = useAppStore.getState().doc.project.id;
    expect(makeStrandFromSelection((cmd) => useAppStore.getState().dispatchCommand(cmd as never), projectId, [])).toBe(false);
  });
});
