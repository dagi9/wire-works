import { describe, expect, it } from 'vitest';
import { parseCommandLine, withProject } from '../src/app/commandLine';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { projectCurves, renderSketch } from '../src/app/sketchGeometry';
import type { SketchObject } from '../src/domain/objects';

describe('sketch commands', () => {
  it('creates a sketch feature and curve, then replays exactly after save', () => {
    let state = createDocument('Sketch replay');
    const projectId = state.project.id;
    state = dispatch(state, { type: 'sketch.add', projectId, name: 'Earring outline', at: '2026-12-03T00:00:00.000Z' });
    const sketchId = state.project.objectIds[0];
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId,
      kind: 'arc',
      closed: true,
      segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 12, startAngleRad: 0, sweepAngleRad: 2 * Math.PI },
      at: '2026-12-03T00:00:01.000Z'
    });
    state = dispatch(state, {
      type: 'curve.add',
      projectId,
      sketchId,
      kind: 'line',
      segment: { type: 'line', start: { x: -5, y: 0 }, end: { x: 5, y: 0 } },
      at: '2026-12-03T00:00:02.000Z'
    });

    const sketch = state.project.objects[sketchId] as SketchObject;
    expect(sketch.type).toBe('sketch');
    expect(sketch.curveIds).toHaveLength(2);
    expect(Object.keys(state.project.features)).toHaveLength(1);

    const reopened = parseDocument(serializeDocument(state));
    expect(reopened.project).toEqual(state.project);
    const rendered = projectCurves([sketch]);
    expect(rendered.find((c) => c.closed)?.lengthMm).toBeCloseTo(2 * Math.PI * 12, 5);
    expect(renderSketch(sketch).map((c) => c.kind)).toEqual(['arc', 'line']);
  });

  it('rejects invalid arc geometry', () => {
    let state = createDocument('Bad arc');
    const projectId = state.project.id;
    state = dispatch(state, { type: 'sketch.add', projectId, name: 'Bad', at: '2026-12-03T00:00:00.000Z' });
    const sketchId = state.project.objectIds[0];
    expect(() =>
      dispatch(state, {
        type: 'curve.add',
        projectId,
        sketchId,
        kind: 'arc',
        segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: 0, startAngleRad: 0, sweepAngleRad: 1 },
        at: '2026-12-03T00:00:01.000Z'
      })
    ).toThrow(/positive finite/);
  });

  it('parses sketch drawing commands and resolves the active sketch', () => {
    const sketch = parseCommandLine('sketch Earring', '2026-12-03T00:00:00.000Z');
    expect(sketch.ok && sketch.command.type).toBe('sketch.add');

    const circle = parseCommandLine('circle 0 0 12', '2026-12-03T00:00:01.000Z');
    expect(circle.ok && (circle.command as any).sketchId).toBe('@active');
    const resolved = withProject(circle, 'prj_1', 'sk_active');
    expect(resolved.ok && (resolved.command as any).sketchId).toBe('sk_active');
    expect(resolved.ok && (resolved.command as any).segment.radiusMm).toBe(12);

    const explicit = withProject(parseCommandLine('line sk_abc -1 0 1 0', '2026-12-03T00:00:02.000Z'), 'prj_1', 'sk_active');
    expect(explicit.ok && (explicit.command as any).sketchId).toBe('sk_abc');

    const noActive = withProject(parseCommandLine('line 0 0 1 1', '2026-12-03T00:00:03.000Z'), 'prj_1');
    expect(noActive.ok).toBe(false);
  });
});
