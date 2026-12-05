import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STABILIZER_OPTIONS,
  dedupePoints,
  maxStrokeDeviationMm,
  stabilizeStroke,
  totalDirectionChangeRad
} from '../src/app/stroke/stabilizer';
import { catmullRomControls, fitSpline, resamplePolyline } from '../src/app/stroke/fitSpline';
import {
  binariseImage,
  outlineFromImage,
  outlineFromPoints,
  pointsFromSegment,
  simplifyClosedContour,
  simplifyPolyline,
  silhouettePointsFromImage,
  thresholdPoints,
  traceBoundaryLoops,
  traceSilhouette,
  type ImageDataLike
} from '../src/app/trace/contour';
import { parseCommandLine } from '../src/app/commandLine';
import { createDocument, dispatch, parseDocument, serializeDocument, type DocumentState } from '../src/document/store';
import { isComponentObject, type ComponentObject } from '../src/domain/components';
import type { SketchObject } from '../src/domain/objects';
import { underlayRecordFor, underlaySizeMm } from '../src/app/underlay';
import type { Vec2 } from '../src/math/vector';

const AT = '2026-12-05T00:00:00.000Z';

function line(x0: number, y0: number, x1: number, y1: number, count: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    out.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t });
  }
  return out;
}

function squareImage(size: number, from: number, to: number): ImageDataLike {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      const dark = x >= from && x < to && y >= from && y < to;
      const value = dark ? 20 : 240;
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
      data[index + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}

function fixture(): DocumentState {
  let state = createDocument('E27');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'sketch.add',
    projectId,
    sketchId: 'sk_1',
    featureId: 'feat_sk_1',
    name: 'Sketch',
    at: AT
  });
  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_stone',
    featureId: 'feat_stone',
    spec: { kind: 'stone', name: 'Amethyst', position: { x: 0, y: 0 }, widthMm: 8, heightMm: 6, depthMm: 4 },
    at: AT
  });
  return state;
}

function componentOf(state: DocumentState, id = 'cmp_stone'): ComponentObject {
  return state.project.objects[id] as ComponentObject;
}

describe('E27 stabiliser', () => {
  it('returns nothing for an empty trail', () => {
    expect(stabilizeStroke([])).toEqual([]);
  });

  it('keeps a single point', () => {
    expect(stabilizeStroke([{ x: 3, y: 4 }])).toEqual([{ x: 3, y: 4 }]);
  });

  it('starts and ends exactly where the hand did', () => {
    const raw = line(0, 0, 30, 4, 20);
    const smooth = stabilizeStroke(raw);
    expect(smooth[0]).toEqual(raw[0]);
    expect(smooth[smooth.length - 1]).toEqual(raw[raw.length - 1]);
  });

  it('never leaves the documented tolerance', () => {
    const raw = line(0, 0, 40, 0, 30).map((point, index) => ({
      x: point.x,
      y: point.y + (index % 2 === 0 ? 0.4 : -0.4)
    }));
    const smooth = stabilizeStroke(raw, { toleranceMm: 0.8 });
    expect(maxStrokeDeviationMm(raw, smooth)).toBeLessThanOrEqual(0.8 + 1e-9);
  });

  it('removes the jitter of a straight line', () => {
    const raw = line(0, 0, 40, 0, 40).map((point, index) => ({
      x: point.x,
      y: point.y + (index % 2 === 0 ? 0.5 : -0.5)
    }));
    const smooth = stabilizeStroke(raw);
    expect(totalDirectionChangeRad(smooth)).toBeLessThan(totalDirectionChangeRad(raw) * 0.5);
  });

  it('tracks a steady hand exactly', () => {
    const raw = line(0, 0, 40, 0, 40);
    const smooth = stabilizeStroke(raw);
    for (let i = 4; i < smooth.length - 4; i += 1) {
      expect(smooth[i].y).toBeCloseTo(0, 6);
    }
  });

  it('drops repeated points', () => {
    const raw: Vec2[] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 0 }
    ];
    expect(dedupePoints(raw)).toHaveLength(2);
  });

  it('ignores points that are not finite', () => {
    expect(stabilizeStroke([{ x: 0, y: 0 }, { x: Number.NaN, y: 1 }, { x: 2, y: 0 }])).toHaveLength(2);
  });

  it('is deterministic', () => {
    const raw = line(0, 0, 20, 6, 15);
    expect(stabilizeStroke(raw)).toEqual(stabilizeStroke(raw));
  });

  it('publishes its defaults', () => {
    expect(DEFAULT_STABILIZER_OPTIONS.toleranceMm).toBeGreaterThan(0);
    expect(DEFAULT_STABILIZER_OPTIONS.smoothing).toBeGreaterThan(0);
    expect(DEFAULT_STABILIZER_OPTIONS.smoothing).toBeLessThanOrEqual(1);
  });
});

describe('E27 spline fit', () => {
  it('fits nothing from fewer than two points', () => {
    expect(fitSpline([])).toEqual([]);
    expect(fitSpline([{ x: 0, y: 0 }])).toEqual([]);
  });

  it('makes a chain that stays connected', () => {
    const segments = fitSpline(line(0, 0, 20, 0, 10));
    expect(segments.length).toBeGreaterThan(1);
    for (let i = 1; i < segments.length; i += 1) {
      const previous = segments[i - 1] as { p3: Vec2 };
      const current = segments[i] as { p0: Vec2 };
      expect(current.p0.x).toBeCloseTo(previous.p3.x, 9);
      expect(current.p0.y).toBeCloseTo(previous.p3.y, 9);
    }
  });

  it('keeps a straight line straight', () => {
    const segments = fitSpline(line(0, 0, 20, 0, 10));
    for (const segment of segments) {
      if (segment.type !== 'cubic') continue;
      expect(segment.p1.y).toBeCloseTo(0, 6);
      expect(segment.p2.y).toBeCloseTo(0, 6);
    }
  });

  it('passes through the anchors of the trail', () => {
    const segments = fitSpline(line(0, 0, 20, 5, 10));
    const first = segments[0] as { p0: Vec2 };
    const last = segments[segments.length - 1] as { p3: Vec2 };
    expect(first.p0.x).toBeCloseTo(0, 6);
    expect(last.p3.x).toBeCloseTo(20, 6);
    expect(last.p3.y).toBeCloseTo(5, 6);
  });

  it('resamples at the requested spacing', () => {
    const points = resamplePolyline(line(0, 0, 10, 0, 10), 2);
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points[points.length - 1].x).toBeCloseTo(10, 6);
    for (let i = 1; i < points.length; i += 1) {
      expect(points[i].x - points[i - 1].x).toBeLessThanOrEqual(2 + 1e-6);
    }
  });

  it('puts the control points of a straight span on the line', () => {
    const [c1, c2] = catmullRomControls({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 });
    expect(c1.y).toBeCloseTo(0, 6);
    expect(c2.y).toBeCloseTo(0, 6);
  });

  it('is deterministic', () => {
    const raw = line(0, 0, 20, 6, 15);
    expect(fitSpline(raw)).toEqual(fitSpline(raw));
  });
});

describe('E27 contour trace', () => {
  it('drops points below the noise threshold', () => {
    const points = thresholdPoints(
      [
        { x: 0, y: 0 },
        { x: 0.05, y: 0 },
        { x: 5, y: 0 }
      ],
      0.2
    );
    expect(points).toHaveLength(2);
  });

  it('simplifies a straight line to its ends', () => {
    const simplified = simplifyPolyline(line(0, 0, 10, 0, 10), 0.1);
    expect(simplified).toHaveLength(2);
  });

  it('keeps the corners of a square', () => {
    const square: Vec2[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 }
    ];
    const simplified = simplifyClosedContour(square, 0.1);
    expect(simplified.length).toBeGreaterThanOrEqual(4);
  });

  it('builds a closed outline', () => {
    const square: Vec2[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 }
    ];
    const curves = outlineFromPoints(square, { thresholdMm: 0, toleranceMm: 0.1 });
    expect(curves.length).toBeGreaterThanOrEqual(3);
    const first = curves[0].segment as { start: Vec2; end: Vec2 };
    const last = curves[curves.length - 1].segment as { start: Vec2; end: Vec2 };
    expect(last.end.x).toBeCloseTo(first.start.x, 6);
    expect(last.end.y).toBeCloseTo(first.start.y, 6);
  });

  it('refuses a silhouette with too few points', () => {
    expect(() => outlineFromPoints([{ x: 0, y: 0 }, { x: 1, y: 0 }], { thresholdMm: 0 })).toThrow();
  });

  it('samples a cubic into points', () => {
    const points = pointsFromSegment({ type: 'cubic', p0: { x: 0, y: 0 }, p1: { x: 1, y: 1 }, p2: { x: 2, y: 1 }, p3: { x: 3, y: 0 } }, 8);
    expect(points).toHaveLength(9);
    expect(points[0]).toEqual({ x: 0, y: 0 });
  });

  it('binarises a bitmap', () => {
    const mask = binariseImage(squareImage(20, 5, 15), 128);
    expect(mask[0][0]).toBe(false);
    expect(mask[10][10]).toBe(true);
  });

  it('follows the silhouette of a square', () => {
    const mask = binariseImage(squareImage(20, 5, 15), 128);
    const loop = traceSilhouette(mask);
    expect(loop.length).toBeGreaterThanOrEqual(4);
    const xs = loop.map((point) => point.x);
    expect(Math.min(...xs)).toBe(5);
    expect(Math.max(...xs)).toBe(15);
  });

  it('finds one loop per blob', () => {
    const mask = binariseImage(squareImage(20, 5, 15), 128);
    expect(traceBoundaryLoops(mask)).toHaveLength(1);
  });

  it('traces a picture into an outline', () => {
    const curves = outlineFromImage(squareImage(20, 5, 15), { threshold: 128, mmPerPx: 0.5, toleranceMm: 0.1 });
    expect(curves.length).toBeGreaterThanOrEqual(3);
  });

  it('places the silhouette of a picture on the canvas', () => {
    const points = silhouettePointsFromImage(squareImage(20, 5, 15), {
      threshold: 128,
      mmPerPx: 0.5,
      originMm: { x: 10, y: 20 }
    });
    expect(points.length).toBeGreaterThanOrEqual(4);
    expect(Math.min(...points.map((point) => point.x))).toBeCloseTo(12.5, 6);
  });
});

describe('E27 underlay command', () => {
  it('places a reference image on a sketch', () => {
    const state = fixture();
    const next = dispatch(state, {
      type: 'sketch.setUnderlay',
      projectId: state.project.id,
      sketchId: 'sk_1',
      underlay: underlayRecordFor('data:image/png;base64,AAAA', 1000, 800),
      at: AT
    });
    const sketch = next.project.objects['sk_1'] as SketchObject;
    expect(sketch.underlay?.dataUrl).toBe('data:image/png;base64,AAAA');
    expect(sketch.underlay?.mmPerPx).toBe(0.1);
  });

  it('takes the reference image away again', () => {
    let state = fixture();
    state = dispatch(state, {
      type: 'sketch.setUnderlay',
      projectId: state.project.id,
      sketchId: 'sk_1',
      underlay: underlayRecordFor('data:image/png;base64,AAAA', 1000, 800),
      at: AT
    });
    const next = dispatch(state, {
      type: 'sketch.setUnderlay',
      projectId: state.project.id,
      sketchId: 'sk_1',
      underlay: null,
      at: AT
    });
    expect((next.project.objects['sk_1'] as SketchObject).underlay).toBeUndefined();
  });

  it('refuses a scale of zero', () => {
    const state = fixture();
    expect(() =>
      dispatch(state, {
        type: 'sketch.setUnderlay',
        projectId: state.project.id,
        sketchId: 'sk_1',
        underlay: { dataUrl: 'data:image/png;base64,AAAA', mmPerPx: 0, opacity: 0.5, locked: false },
        at: AT
      })
    ).toThrow(/scale/i);
  });

  it('refuses an opacity above one', () => {
    const state = fixture();
    expect(() =>
      dispatch(state, {
        type: 'sketch.setUnderlay',
        projectId: state.project.id,
        sketchId: 'sk_1',
        underlay: { dataUrl: 'data:image/png;base64,AAAA', mmPerPx: 0.1, opacity: 2, locked: false },
        at: AT
      })
    ).toThrow(/opacity/i);
  });

  it('refuses an empty picture', () => {
    const state = fixture();
    expect(() =>
      dispatch(state, {
        type: 'sketch.setUnderlay',
        projectId: state.project.id,
        sketchId: 'sk_1',
        underlay: { dataUrl: '  ', mmPerPx: 0.1, opacity: 0.5, locked: false },
        at: AT
      })
    ).toThrow(/data URL/i);
  });

  it('knows the size of the picture on the canvas', () => {
    const record = underlayRecordFor('data:image/png;base64,AAAA', 1000, 800);
    expect(underlaySizeMm(record)).toEqual({ widthMm: 100, heightMm: 80 });
  });
});

describe('E27 stroke command', () => {
  it('adds the whole gesture in one command', () => {
    const state = fixture();
    const segments = fitSpline(line(0, 0, 20, 0, 10));
    const next = dispatch(state, {
      type: 'stroke.add',
      projectId: state.project.id,
      sketchId: 'sk_1',
      curves: segments.map((segment) => ({ kind: segment.type, segment })),
      at: AT
    });
    const sketch = next.project.objects['sk_1'] as SketchObject;
    expect(sketch.curveIds).toHaveLength(segments.length);
    expect(next.commands).toHaveLength(state.commands.length + 1);
  });

  it('refuses an empty gesture', () => {
    const state = fixture();
    expect(() =>
      dispatch(state, {
        type: 'stroke.add',
        projectId: state.project.id,
        sketchId: 'sk_1',
        curves: [],
        at: AT
      })
    ).toThrow(/at least one segment/i);
  });

  it('refuses an unknown sketch', () => {
    const state = fixture();
    expect(() =>
      dispatch(state, {
        type: 'stroke.add',
        projectId: state.project.id,
        sketchId: 'sk_missing',
        curves: [{ kind: 'line', segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 1, y: 0 } } }],
        at: AT
      })
    ).toThrow(/Unknown sketch/i);
  });

  it('seeds the ids of the chain deterministically', () => {
    const state = fixture();
    const next = dispatch(state, {
      type: 'stroke.add',
      projectId: state.project.id,
      sketchId: 'sk_1',
      curves: [{ kind: 'line', segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 1, y: 0 } } }],
      at: AT
    });
    const sketch = next.project.objects['sk_1'] as SketchObject;
    expect(sketch.curveIds[0]).toMatch(/^stroke_/);
  });
});

describe('E27 trace command', () => {
  it('traces a drawn curve into the outline of a component', () => {
    let state = fixture();
    state = dispatch(state, {
      type: 'curve.add',
      projectId: state.project.id,
      sketchId: 'sk_1',
      curveId: 'crv_square',
      kind: 'cubic',
      segment: {
        type: 'cubic',
        p0: { x: -4, y: -3 },
        p1: { x: 4, y: -3 },
        p2: { x: 4, y: 3 },
        p3: { x: -4, y: 3 }
      },
      at: AT
    });
    const next = dispatch(state, {
      type: 'component.trace',
      projectId: state.project.id,
      componentId: 'cmp_stone',
      sketchId: 'sk_1',
      source: { kind: 'curve', curveId: 'crv_square' },
      thresholdMm: 0,
      toleranceMm: 0.2,
      at: AT
    });
    const component = componentOf(next);
    expect(component.outline).toBeTruthy();
    expect(component.outline!.curves.length).toBeGreaterThanOrEqual(3);
  });

  it('traces contour points into the outline of a component', () => {
    const state = fixture();
    const next = dispatch(state, {
      type: 'component.trace',
      projectId: state.project.id,
      componentId: 'cmp_stone',
      source: {
        kind: 'points',
        points: [
          { x: -4, y: -3 },
          { x: 4, y: -3 },
          { x: 4, y: 3 },
          { x: -4, y: 3 }
        ]
      },
      thresholdMm: 0,
      toleranceMm: 0.2,
      at: AT
    });
    const component = componentOf(next);
    expect(component.outline?.curves.length).toBeGreaterThanOrEqual(3);
  });

  it('refuses an unknown component', () => {
    const state = fixture();
    expect(() =>
      dispatch(state, {
        type: 'component.trace',
        projectId: state.project.id,
        componentId: 'cmp_missing',
        source: { kind: 'points', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] },
        at: AT
      })
    ).toThrow(/Unknown component/i);
  });

  it('keeps the traced outline editable curve data', () => {
    const state = fixture();
    const next = dispatch(state, {
      type: 'component.trace',
      projectId: state.project.id,
      componentId: 'cmp_stone',
      source: {
        kind: 'points',
        points: [
          { x: -4, y: -3 },
          { x: 4, y: -3 },
          { x: 4, y: 3 },
          { x: -4, y: 3 }
        ]
      },
      thresholdMm: 0,
      toleranceMm: 0.2,
      at: AT
    });
    const component = componentOf(next);
    for (const curve of component.outline!.curves) {
      expect(curve.segment.type).toBe('line');
    }
  });
});

describe('E27 replay', () => {
  it('replays the underlay and the stroke to the same document', () => {
    let state = fixture();
    state = dispatch(state, {
      type: 'sketch.setUnderlay',
      projectId: state.project.id,
      sketchId: 'sk_1',
      underlay: underlayRecordFor('data:image/png;base64,AAAA', 1000, 800),
      at: AT
    });
    state = dispatch(state, {
      type: 'stroke.add',
      projectId: state.project.id,
      sketchId: 'sk_1',
      curves: [{ kind: 'line', segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 5, y: 0 } } }],
      at: AT
    });
    state = dispatch(state, {
      type: 'component.trace',
      projectId: state.project.id,
      componentId: 'cmp_stone',
      source: {
        kind: 'points',
        points: [
          { x: -4, y: -3 },
          { x: 4, y: -3 },
          { x: 4, y: 3 }
        ]
      },
      thresholdMm: 0,
      toleranceMm: 0.2,
      at: AT
    });
    const replayed = parseDocument(serializeDocument(state));
    expect(JSON.stringify(replayed.project)).toBe(JSON.stringify(state.project));
  });
});

describe('E27 command line', () => {
  function parsedCommand(text: string): any {
    const parsed = parseCommandLine(text);
    if (!parsed.ok) throw new Error(`Expected "${text}" to parse: ${parsed.error}`);
    return parsed.command as any;
  }

  it('places a reference image', () => {
    const command = parsedCommand('underlay data:image/png;base64,AAAA mmPerPx=0.2 opacity=0.4 locked=true');
    expect(command.type).toBe('sketch.setUnderlay');
    expect(command.underlay.mmPerPx).toBe(0.2);
    expect(command.underlay.opacity).toBe(0.4);
    expect(command.underlay.locked).toBe(true);
  });

  it('takes a reference image away', () => {
    expect(parsedCommand('underlay remove').underlay).toBeNull();
  });

  it('refuses a picture that is not a URL', () => {
    expect(parseCommandLine('underlay nonsense').ok).toBe(false);
  });

  it('draws a freehand path', () => {
    const command = parsedCommand('stroke 0 0 10 2 20 0');
    expect(command.type).toBe('stroke.add');
    expect(command.curves.length).toBeGreaterThanOrEqual(1);
  });

  it('refuses a stroke with one coordinate', () => {
    expect(parseCommandLine('stroke 0 0 10').ok).toBe(false);
  });

  it('traces a drawn curve into a component', () => {
    const command = parsedCommand('trace cmp_stone curve crv_1 tolerance=0.5');
    expect(command.type).toBe('component.trace');
    expect(command.source).toEqual({ kind: 'curve', curveId: 'crv_1' });
    expect(command.toleranceMm).toBe(0.5);
  });

  it('traces contour points into a component', () => {
    const command = parsedCommand('trace cmp_stone points 0 0 10 0 10 10 0 10');
    expect(command.source.kind).toBe('points');
    expect(command.source.points).toHaveLength(4);
  });

  it('refuses a trace without a source', () => {
    expect(parseCommandLine('trace cmp_stone').ok).toBe(false);
  });
});
