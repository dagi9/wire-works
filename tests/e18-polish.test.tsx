import { beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { createDocument, dispatch, serializeDocument, parseDocument } from '../src/document/store';
import { useAppStore } from '../src/app/store';
import { SketchView } from '../src/app/SketchView';
import { DEFAULT_VIEW } from '../src/app/canvas/viewTransform';
import { projectCurves, cubicSampleCount, renderSketch } from '../src/app/sketchGeometry';
import { collectClipboardCurves } from '../src/app/clipboard';
import type { SketchObject, SketchCurveRecord } from '../src/domain/objects';
import type { CubicSegment } from '../src/geometry/curves';
import type { Project } from '../src/domain/project';

const SIZE = { width: 800, height: 600 };
const at = (n: number) => `2026-12-04T06:00:${String(n).padStart(2, '0')}.000Z`;
let cmdSeq = 0;

describe('curves.paste / curve.setVisible commands', () => {
  let doc = createDocument('E18 commands');
  let sketchId = '';
  const run = (cmd: Record<string, unknown>) => {
    doc = dispatch(doc, { projectId: doc.project.id, at: at(cmdSeq++), ...cmd } as never);
    return doc.project;
  };
  const sketch = () => doc.project.objects[sketchId] as SketchObject;

  beforeEach(() => {
    doc = createDocument('E18 commands');
    cmdSeq = 0;
    run({ type: 'sketch.add', name: 'S' });
    sketchId = doc.project.objectIds[0];
    const lineId = (() => {
      run({ type: 'curve.add', sketchId, kind: 'line', segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } } });
      return sketch().curveIds[0];
    })();
    run({ type: 'curve.setWireDiameter', sketchId, curveId: lineId, diameterMm: 0.6 });
    run({ type: 'curve.add', sketchId, kind: 'cubic', segment: { type: 'cubic', p0: { x: 0, y: 10 }, p1: { x: 3, y: 20 }, p2: { x: 7, y: 20 }, p3: { x: 10, y: 10 } } });
  });

  it('pastes copies translated by the offset, carrying kind, closure and wire diameter', () => {
    const src = collectClipboardCurves(doc.project, sketch().curveIds);
    expect(src).toHaveLength(2);
    expect(src[0].wireDiameterMm).toBe(0.6);
    run({ type: 'curves.paste', sketchId, curves: src, offsetX: 2, offsetY: 2, idSeed: 'paste_test' });
    expect(sketch().curveIds).toHaveLength(4);
    const pasted = sketch().curves['paste_test_0'];
    expect(pasted.wireDiameterMm).toBe(0.6);
    if (pasted.segment.type === 'line') {
      expect(pasted.segment.start).toEqual({ x: 2, y: 2 });
      expect(pasted.segment.end).toEqual({ x: 12, y: 2 });
    } else {
      throw new Error('expected line');
    }
    const pastedCubic = sketch().curves['paste_test_1'];
    if (pastedCubic.segment.type === 'cubic') {
      expect(pastedCubic.segment.p0).toEqual({ x: 2, y: 12 });
      expect(pastedCubic.segment.p3).toEqual({ x: 12, y: 12 });
    } else {
      throw new Error('expected cubic');
    }
  });

  it('rejects an empty paste payload', () => {
    expect(() => run({ type: 'curves.paste', sketchId, curves: [], offsetX: 0, offsetY: 0 })).toThrow();
  });

  it('round-trips through serialize/parse replay', () => {
    const src = collectClipboardCurves(doc.project, sketch().curveIds);
    run({ type: 'curves.paste', sketchId, curves: src, offsetX: 2, offsetY: 4, idSeed: 'paste_rt' });
    const roundTrip = parseDocument(serializeDocument(doc));
    expect(roundTrip.project).toEqual(doc.project);
  });

  it('setVisible hides and re-shows a curve', () => {
    const target = sketch().curveIds[0];
    run({ type: 'curve.setVisible', sketchId, curveId: target, visible: false });
    expect(sketch().curves[target].visible).toBe(false);
    run({ type: 'curve.setVisible', sketchId, curveId: target, visible: true });
    expect(sketch().curves[target].visible).toBeUndefined();
    expect(() => run({ type: 'curve.setVisible', sketchId, curveId: 'nope', visible: false })).toThrow();
  });

  it('hidden curves are excluded from projectCurves but included on demand', () => {
    const target = sketch().curveIds[0];
    const sk = () => doc.project.objects[sketchId] as SketchObject;
    expect(projectCurves([sk()])).toHaveLength(2);
    run({ type: 'curve.setVisible', sketchId, curveId: target, visible: false });
    expect(projectCurves([sk()])).toHaveLength(1);
    expect(projectCurves([sk()], { includeHidden: true })).toHaveLength(2);
  });
});

describe('adaptive cubic sampling', () => {
  const flat: CubicSegment = { type: 'cubic', p0: { x: 0, y: 0 }, p1: { x: 3, y: 0 }, p2: { x: 7, y: 0 }, p3: { x: 10, y: 0 } };
  const wiggly: CubicSegment = { type: 'cubic', p0: { x: 0, y: 0 }, p1: { x: 3, y: 30 }, p2: { x: 7, y: -30 }, p3: { x: 10, y: 0 } };

  it('near-straight cubics get few samples', () => {
    expect(cubicSampleCount(flat)).toBeLessThanOrEqual(4);
  });

  it('wiggly cubics get more samples but respect the budget cap', () => {
    const n = cubicSampleCount(wiggly);
    expect(n).toBeGreaterThan(8);
    expect(n).toBeLessThanOrEqual(257);
  });

  it('an adversarial cubic never exceeds the per-curve point budget', () => {
    const adversarial: CubicSegment = { type: 'cubic', p0: { x: 0, y: 0 }, p1: { x: 0, y: 4000 }, p2: { x: 1000, y: -4000 }, p3: { x: 1000, y: 0 } };
    expect(cubicSampleCount(adversarial)).toBeLessThanOrEqual(257);
    const record: SketchCurveRecord = { id: 'c1', kind: 'cubic', closed: false, segment: adversarial };
    const sketch: SketchObject = { type: 'sketch', id: 's1', name: 'S', curveIds: ['c1'], curves: { c1: record }, confidence: 'Preview' };
    const rendered = renderSketch(sketch);
    expect(rendered[0].points.length).toBeLessThanOrEqual(258);
  });
});

describe('store clipboard flow', () => {
  beforeEach(() => {
    cleanup();
    const doc = createDocument('E18 clipboard');
    act(() => {
      useAppStore.setState({
        base: doc.project,
        doc,
        future: [],
        selectedCurveIds: [],
        tool: 'select',
        view: { ...DEFAULT_VIEW },
        canvasSize: { ...SIZE },
        activeSketchId: undefined,
        guides: [],
        guidePlacement: null,
        snapEnabled: true,
        clipboard: null,
        clipboardPasteCount: 0,
        status: 'Ready'
      });
    });
    const projectId = useAppStore.getState().doc.project.id;
    useAppStore.getState().dispatchCommand({ type: 'sketch.add', projectId, name: 'S', at: at(0) } as never);
    const sketchId = useAppStore.getState().activeSketchId!;
    useAppStore.getState().dispatchCommand({
      type: 'curve.add',
      projectId,
      sketchId,
      kind: 'line',
      segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
      at: at(1)
    } as never);
    const lineId = useAppStore.getState().doc.project.objects[sketchId] as SketchObject;
    useAppStore.setState({ selectedCurveIds: [lineId.curveIds[0]] });
  });

  it('copy → paste creates an offset copy and selects it', () => {
    const before = (useAppStore.getState().doc.project.objects[useAppStore.getState().activeSketchId!] as SketchObject).curveIds.length;
    act(() => void useAppStore.getState().copySelection());
    expect(useAppStore.getState().clipboard).toHaveLength(1);
    act(() => useAppStore.getState().pasteClipboard());
    const sketch = useAppStore.getState().doc.project.objects[useAppStore.getState().activeSketchId!] as SketchObject;
    expect(sketch.curveIds).toHaveLength(before + 1);
    expect(useAppStore.getState().selectedCurveIds).toHaveLength(1);
    expect(sketch.curveIds).toContain(useAppStore.getState().selectedCurveIds[0]);
    // paste again: offset steps to +4 mm
    const pasted1 = sketch.curves[useAppStore.getState().selectedCurveIds[0]];
    if (pasted1.segment.type === 'line') expect(pasted1.segment.start.x).toBeCloseTo(2, 6);
    act(() => useAppStore.getState().pasteClipboard());
    const seg = (useAppStore.getState().doc.project.objects[useAppStore.getState().activeSketchId!] as SketchObject).curves[useAppStore.getState().selectedCurveIds[0]].segment;
    if (seg.type === 'line') expect(seg.start.x).toBeCloseTo(4, 6);
  });

  it('cut removes the original curves and keeps them on the clipboard', () => {
    act(() => useAppStore.getState().cutSelection());
    const sketch = useAppStore.getState().doc.project.objects[useAppStore.getState().activeSketchId!] as SketchObject;
    expect(sketch.curveIds).toHaveLength(0);
    expect(useAppStore.getState().clipboard).toHaveLength(1);
    act(() => useAppStore.getState().pasteClipboard());
    const sketch2 = useAppStore.getState().doc.project.objects[useAppStore.getState().activeSketchId!] as SketchObject;
    expect(sketch2.curveIds).toHaveLength(1);
  });

  it('duplicate offsets by 2 mm without touching the clipboard', () => {
    act(() => useAppStore.getState().duplicateSelection());
    expect(useAppStore.getState().clipboard).toBeNull();
    const sketch = useAppStore.getState().doc.project.objects[useAppStore.getState().activeSketchId!] as SketchObject;
    expect(sketch.curveIds).toHaveLength(2);
    const pasted = sketch.curves[useAppStore.getState().selectedCurveIds[0]];
    if (pasted.segment.type === 'line') expect(pasted.segment.start.x).toBeCloseTo(2, 6);
  });

  it('keyboard: Ctrl+C then Ctrl+V pastes through the window handler', () => {
    const Harness = () => {
      const project = useAppStore((s) => s.doc.project);
      const sketches = project.objectIds
        .map((id) => project.objects[id])
        .filter((o): o is SketchObject => !!o && o.type === 'sketch');
      return <SketchView curves={projectCurves(sketches)} canvasSize={SIZE} />;
    };
    render(<Harness />);
    fireEvent.keyDown(window, { key: 'c', ctrlKey: true });
    expect(useAppStore.getState().clipboard).toHaveLength(1);
    fireEvent.keyDown(window, { key: 'v', ctrlKey: true });
    const sketch = useAppStore.getState().doc.project.objects[useAppStore.getState().activeSketchId!] as SketchObject;
    expect(sketch.curveIds).toHaveLength(2);
  });
});
