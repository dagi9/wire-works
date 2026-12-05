import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument, type DocumentState } from '../src/document/store';
import {
  DEFAULT_WRAP_CLEARANCE_MM,
  orderRelations,
  recomputeRelations,
  relationCycle,
  relationEntityKey,
  relationsWithoutEntity,
  resolveEntityRef,
  validateRelation,
  wouldCreateCycle,
  type Relation,
  type RelationSpec
} from '../src/domain/relations';
import { arcLengthMm, sampleCurve, type CurveSegment } from '../src/geometry/curves';
import { segmentEndpoints } from '../src/geometry/curveEdit';
import { closestPointOnPolygonMm, pointInPolygon } from '../src/geometry/polygon';
import type { Vec2 } from '../src/math/vector';
import { componentShapePoints } from '../src/domain/components';
import { parseCommandLine } from '../src/app/commandLine';
import { buildGoldenStoneWrap, GOLDEN_FRAME_SEGMENTS } from './golden/stone-wrap.fixture';

/**
 * E23 — design intent: relations and live parameters.
 *
 * The tests cover the relation model (T1), the recompute engine (T2), the
 * wrap implementation (T3), the parameter binding (T4), the commands (T5) and
 * the command line. The UI has its own file (e23-relations-ui.test.tsx).
 */

const AT = '2026-12-05T00:00:00.000Z';

const PROJECT = 'E23 relations';

interface Fixture {
  state: DocumentState;
  ids: {
    projectId: string;
    sketchId: string;
    wireId: string;
    stoneId: string;
    beadId: string;
  };
}

/** A project with one sketch, one wire path and one stone. */
function buildFixture(): Fixture {
  let state = createDocument(PROJECT);
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'parameter.add',
    projectId,
    parameterId: 'par_wire',
    name: 'wireDiameter',
    expression: '0.8',
    at: AT
  });
  state = dispatch(state, {
    type: 'sketch.add',
    projectId,
    sketchId: 'sk_frame',
    featureId: 'feat_frame',
    name: 'Frame',
    at: AT
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId: 'sk_frame',
    curveId: 'crv_wire',
    kind: 'line',
    segment: { type: 'line', start: { x: -6, y: 0 }, end: { x: 6, y: 0 } },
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
  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_bead',
    featureId: 'feat_bead',
    spec: { kind: 'bead', name: 'Amber', position: { x: 20, y: 0 }, outerDiameterMm: 4, holeDiameterMm: 1 },
    at: AT
  });
  return { state, ids: { projectId, sketchId: 'sk_frame', wireId: 'crv_wire', stoneId: 'cmp_stone', beadId: 'cmp_bead' } };
}

function addRelation(state: DocumentState, relation: RelationSpec & { id?: string }): DocumentState {
  const { id, ...rest } = relation;
  return dispatch(state, {
    type: 'relation.add',
    projectId: state.project.id,
    relationId: id,
    relation: rest as never,
    at: AT
  });
}

function sketchOf(state: DocumentState, sketchId = 'sk_frame') {
  const sketch = state.project.objects[sketchId];
  if (!sketch || sketch.type !== 'sketch') throw new Error(`missing sketch ${sketchId}`);
  return sketch;
}

function curveSegments(state: DocumentState, sketchId = 'sk_frame'): CurveSegment[] {
  const sketch = sketchOf(state, sketchId);
  return sketch.curveIds.map((id) => sketch.curves[id].segment);
}

function boundsOfSegments(segments: CurveSegment[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const segment of segments) {
    const curve = { id: 'b', kind: segment.type, closed: false, segment };
    for (const point of sampleCurve(curve, 48)) {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
  }
  return { minX, minY, maxX, maxY };
}

/** Smallest distance between a path and a closed outline (mm). */
function minDistanceToOutline(segment: CurveSegment, outline: Vec2[]): number {
  const curve = { id: 'd', kind: segment.type, closed: false, segment };
  let best = Infinity;
  for (const point of sampleCurve(curve, 48)) {
    best = Math.min(best, closestPointOnPolygonMm(outline, point).distanceMm);
  }
  return best;
}

/** A comparable key of a segment, independent of the direction it is written in. */
function segmentKey(segment: CurveSegment): string {
  if (segment.type === 'line') {
    const [start, end] = segmentEndpoints(segment);
    const a = `${start.x.toFixed(6)},${start.y.toFixed(6)}`;
    const b = `${end.x.toFixed(6)},${end.y.toFixed(6)}`;
    return `line:${a < b ? `${a}|${b}` : `${b}|${a}`}`;
  }
  if (segment.type === 'arc') {
    return `arc:${segment.center.x.toFixed(6)},${segment.center.y.toFixed(6)},r${segment.radiusMm.toFixed(6)}`;
  }
  return 'cubic';
}

describe('E23 relation model', () => {
  it('keeps a relation serialisable', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_1',
      type: 'wrapAround',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0.6,
      wireDiameterMm: 0.8
    });
    const json = JSON.stringify(withRelation.project.relations);
    const parsed = JSON.parse(json) as Record<string, Relation>;
    expect(parsed.rel_1.type).toBe('wrapAround');
    expect(parsed.rel_1.driver.id).toBe(ids.stoneId);
  });

  it('refuses a relation that drives itself', () => {
    const { state, ids } = buildFixture();
    expect(() =>
      validateRelation(
        {
          id: 'rel_x',
          type: 'concentricWith',
          driver: { kind: 'component', id: ids.stoneId },
          target: { kind: 'component', id: ids.stoneId }
        },
        state.project
      )
    ).toThrow(/cannot drive itself/);
  });

  it('refuses an unknown driver or target', () => {
    const { state, ids } = buildFixture();
    expect(() =>
      validateRelation(
        {
          id: 'rel_x',
          type: 'concentricWith',
          driver: { kind: 'component', id: 'cmp_nope' },
          target: { kind: 'component', id: ids.stoneId }
        },
        state.project
      )
    ).toThrow(/Unknown relation driver/);
    expect(() =>
      validateRelation(
        {
          id: 'rel_x',
          type: 'concentricWith',
          driver: { kind: 'component', id: ids.stoneId },
          target: { kind: 'component', id: 'cmp_nope' }
        },
        state.project
      )
    ).toThrow(/Unknown relation target/);
  });

  it('refuses a driver and a target of a different kind', () => {
    const { state, ids } = buildFixture();
    expect(() =>
      validateRelation(
        {
          id: 'rel_x',
          type: 'wrapAround',
          driver: { kind: 'component', id: ids.stoneId },
          target: { kind: 'component', id: ids.beadId },
          clearanceMm: 0.2,
          wireDiameterMm: 0.8
        },
        state.project
      )
    ).toThrow(/needs a curve as its target/);
  });

  it('refuses impossible numeric values', () => {
    const { state, ids } = buildFixture();
    expect(() =>
      validateRelation(
        {
          id: 'rel_x',
          type: 'wrapAround',
          driver: { kind: 'component', id: ids.stoneId },
          target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
          clearanceMm: -1,
          wireDiameterMm: 0.8
        },
        state.project
      )
    ).toThrow(/clearance/);
  });

  it('refuses a binding to a field the relation does not have', () => {
    const { state, ids } = buildFixture();
    expect(() =>
      validateRelation(
        {
          id: 'rel_x',
          type: 'tangentTo',
          driver: { kind: 'component', id: ids.stoneId },
          target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
          clearanceMm: 0,
          parameterRefs: { distanceMm: 'wireGap' }
        },
        state.project
      )
    ).toThrow(/Unknown bindable field/);
  });

  it('rejects a cyclic set of relations with a clear error', () => {
    const { state, ids } = buildFixture();
    const first = addRelation(state, {
      id: 'rel_a',
      type: 'concentricWith',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'component', id: ids.beadId }
    });
    expect(() =>
      addRelation(first, {
        id: 'rel_b',
        type: 'concentricWith',
        driver: { kind: 'component', id: ids.beadId },
        target: { kind: 'component', id: ids.stoneId }
      })
    ).toThrow(/cycle/i);
  });

  it('detects a cycle in a relation graph', () => {
    const relations: Relation[] = [
      {
        id: 'rel_a',
        type: 'concentricWith',
        driver: { kind: 'component', id: 'a' },
        target: { kind: 'component', id: 'b' }
      },
      {
        id: 'rel_b',
        type: 'concentricWith',
        driver: { kind: 'component', id: 'b' },
        target: { kind: 'component', id: 'a' }
      }
    ];
    expect(relationCycle(relations)).not.toBeNull();
    expect(wouldCreateCycle(relations, relations[0])).not.toBeNull();
    expect(relationCycle([relations[0]])).toBeNull();
  });

  it('refuses two relations that drive the same target', () => {
    const { state, ids } = buildFixture();
    const first = addRelation(state, {
      id: 'rel_a',
      type: 'tangentTo',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0
    });
    expect(() =>
      addRelation(first, {
        id: 'rel_b',
        type: 'wrapAround',
        driver: { kind: 'component', id: ids.stoneId },
        target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
        clearanceMm: 0.2,
        wireDiameterMm: 0.8
      })
    ).toThrow(/already drives/);
  });

  it('accepts a chain of relations', () => {
    const { state, ids } = buildFixture();
    let next = addRelation(state, {
      id: 'rel_a',
      type: 'concentricWith',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'component', id: ids.beadId }
    });
    next = addRelation(next, {
      id: 'rel_b',
      type: 'concentricWith',
      driver: { kind: 'component', id: ids.beadId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId }
    });
    expect(Object.keys(next.project.relations)).toHaveLength(2);
  });

  it('drops the relations of a removed entity', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_a',
      type: 'tangentTo',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0
    });
    const remaining = relationsWithoutEntity(withRelation.project, ids.stoneId);
    expect(Object.keys(remaining)).toHaveLength(0);
  });

  it('resolves a bare object id to a relation reference', () => {
    const { state, ids } = buildFixture();
    expect(resolveEntityRef(state.project, ids.stoneId)).toEqual({ kind: 'component', id: ids.stoneId });
    expect(resolveEntityRef(state.project, ids.wireId)).toEqual({
      kind: 'curve',
      id: ids.wireId,
      sketchId: ids.sketchId
    });
    expect(resolveEntityRef(state.project, 'cmp_nope')).toBeUndefined();
  });
});

describe('E23 recompute engine', () => {
  it('is pure: the input project is not touched', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_a',
      type: 'concentricWith',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'component', id: ids.beadId }
    });
    const before = JSON.stringify(withRelation.project);
    recomputeRelations(withRelation.project);
    expect(JSON.stringify(withRelation.project)).toBe(before);
  });

  it('is idempotent', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_a',
      type: 'tangentTo',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0
    });
    const once = recomputeRelations(withRelation.project);
    const twice = recomputeRelations(once);
    expect(JSON.stringify(twice)).toBe(JSON.stringify(once));
  });

  it('is deterministic', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_a',
      type: 'tangentTo',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0
    });
    expect(JSON.stringify(recomputeRelations(withRelation.project))).toBe(
      JSON.stringify(recomputeRelations(withRelation.project))
    );
  });

  it('orders the relations topologically', () => {
    const relations: Relation[] = [
      {
        id: 'rel_b',
        type: 'concentricWith',
        driver: { kind: 'curve', id: 'crv_y', sketchId: 'sk' },
        target: { kind: 'component', id: 'cmp_z' }
      },
      {
        id: 'rel_a',
        type: 'concentricWith',
        driver: { kind: 'component', id: 'cmp_x' },
        target: { kind: 'curve', id: 'crv_y', sketchId: 'sk' }
      }
    ];
    const ordered = orderRelations(relations).map((relation) => relation.id);
    expect(ordered.indexOf('rel_a')).toBeLessThan(ordered.indexOf('rel_b'));
  });

  it('leaves unrelated geometry untouched', () => {
    const { state, ids } = buildFixture();
    let next = state;
    next = dispatch(next, {
      type: 'curve.add',
      projectId: ids.projectId,
      sketchId: ids.sketchId,
      curveId: 'crv_other',
      kind: 'line',
      segment: { type: 'line', start: { x: 100, y: 100 }, end: { x: 110, y: 100 } },
      at: AT
    });
    const withRelation = addRelation(next, {
      id: 'rel_a',
      type: 'concentricWith',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'component', id: ids.beadId }
    });
    const other = sketchOf(withRelation).curves.crv_other;
    expect(other.segment).toEqual({ type: 'line', start: { x: 100, y: 100 }, end: { x: 110, y: 100 } });
  });

  it('uses stable entity keys', () => {
    expect(relationEntityKey({ kind: 'component', id: 'cmp_a' })).toBe('component:cmp_a');
    expect(relationEntityKey({ kind: 'curve', id: 'crv_a', sketchId: 'sk_1' })).toBe('curve:sk_1:crv_a');
  });
});

describe('E23 wrapAround', () => {
  it('builds a frame at wire radius plus clearance around the stone', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_wrap',
      type: 'wrapAround',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0.6,
      wireDiameterMm: 0.8,
      cornerRadiusMm: 2
    });
    const bounds = boundsOfSegments(curveSegments(withRelation));
    // The stone is 8 x 6 mm; the wire centreline sits 0.4 + 0.6 = 1 mm outside.
    expect(bounds.maxX - bounds.minX).toBeCloseTo(10, 6);
    expect(bounds.maxY - bounds.minY).toBeCloseTo(8, 6);
  });

  it('builds editable straights and arcs, not a sampled polyline', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_wrap',
      type: 'wrapAround',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0.6,
      wireDiameterMm: 0.8,
      cornerRadiusMm: 2
    });
    const segments = curveSegments(withRelation);
    expect(segments.filter((segment) => segment.type === 'line')).toHaveLength(4);
    expect(segments.filter((segment) => segment.type === 'arc')).toHaveLength(4);
    for (const segment of segments) {
      if (segment.type === 'arc') expect(segment.radiusMm).toBeCloseTo(2, 6);
    }
  });

  it('closes the frame: the last bend meets the first straight', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_wrap',
      type: 'wrapAround',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0.6,
      wireDiameterMm: 0.8,
      cornerRadiusMm: 2
    });
    const segments = curveSegments(withRelation);
    const [, last] = segmentEndpoints(segments[segments.length - 1]);
    const [first] = segmentEndpoints(segments[0]);
    expect(last.x).toBeCloseTo(first.x, 6);
    expect(last.y).toBeCloseTo(first.y, 6);
  });

  it('re-derives the frame when the stone grows', () => {
    const { state, ids } = buildFixture();
    let next = addRelation(state, {
      id: 'rel_wrap',
      type: 'wrapAround',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0.6,
      wireDiameterMm: 0.8,
      cornerRadiusMm: 2
    });
    next = dispatch(next, {
      type: 'component.update',
      projectId: ids.projectId,
      componentId: ids.stoneId,
      changes: { kind: 'stone', widthMm: 10, heightMm: 8 },
      at: AT
    });
    const bounds = boundsOfSegments(curveSegments(next));
    expect(bounds.maxX - bounds.minX).toBeCloseTo(12, 6);
    expect(bounds.maxY - bounds.minY).toBeCloseTo(10, 6);
  });

  it('wraps a bead in a circle of the right radius', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_wrap',
      type: 'wrapAround',
      driver: { kind: 'component', id: ids.beadId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0.6,
      wireDiameterMm: 0.8
    });
    const segments = curveSegments(withRelation);
    expect(segments).toHaveLength(1);
    expect(segments[0].type).toBe('arc');
    if (segments[0].type === 'arc') {
      expect(segments[0].radiusMm).toBeCloseTo(2 + 0.4 + 0.6, 6);
      expect(segments[0].center.x).toBeCloseTo(20, 6);
    }
  });

  it('reproduces the golden G04 frame around the golden stone', () => {
    const golden = buildGoldenStoneWrap();
    const projectId = golden.state.project.id;
    const withRelation = dispatch(golden.state, {
      type: 'relation.add',
      projectId,
      relationId: 'rel_g04',
      relation: {
        type: 'wrapAround',
        driver: { kind: 'component', id: golden.ids.stoneId },
        target: { kind: 'curve', id: golden.ids.curveIds[0], sketchId: golden.ids.sketchId },
        clearanceMm: 0.6,
        wireDiameterMm: 0.8,
        cornerRadiusMm: 2
      },
      at: AT
    });
    const relation = withRelation.project.relations.rel_g04;
    const generated = 'generatedCurveIds' in relation ? relation.generatedCurveIds ?? [] : [];
    expect(generated).toHaveLength(GOLDEN_FRAME_SEGMENTS.length);
    const sketch = withRelation.project.objects[golden.ids.sketchId];
    if (!sketch || sketch.type !== 'sketch') throw new Error('missing golden sketch');
    const derived = generated.map((id) => sketch.curves[id].segment);
    // The derived frame is the same closed loop; it may start at another corner.
    expect(derived.map(segmentKey).sort()).toEqual(GOLDEN_FRAME_SEGMENTS.map(segmentKey).sort());
  });

  it('keeps the default clearance documented', () => {
    expect(DEFAULT_WRAP_CLEARANCE_MM).toBeGreaterThan(0);
  });
});

describe('E23 tangentTo', () => {
  it('moves the wire out of the stone until it touches the outline', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_tangent',
      type: 'tangentTo',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0
    });
    const segment = curveSegments(withRelation)[0];
    const outline = componentShapePoints(state.project.objects.cmp_stone as never).points;
    expect(minDistanceToOutline(segment, outline)).toBeCloseTo(0, 4);
  });

  it('keeps the wire outside the stone', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_tangent',
      type: 'tangentTo',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0
    });
    const segment = curveSegments(withRelation)[0];
    const outline = componentShapePoints(state.project.objects.cmp_stone as never).points;
    const curve = { id: 'x', kind: segment.type, closed: false, segment };
    for (const point of sampleCurve(curve, 48)) {
      expect(pointInPolygon(outline, point)).toBe(false);
    }
  });

  it('follows the stone when the stone grows', () => {
    const { state, ids } = buildFixture();
    let next = addRelation(state, {
      id: 'rel_tangent',
      type: 'tangentTo',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0
    });
    const before = curveSegments(next)[0];
    next = dispatch(next, {
      type: 'component.update',
      projectId: ids.projectId,
      componentId: ids.stoneId,
      changes: { kind: 'stone', heightMm: 10 },
      at: AT
    });
    const after = curveSegments(next)[0];
    expect(after).not.toEqual(before);
  });
});

describe('E23 concentricWith, symmetricTo, offsetFrom and lengthEquals', () => {
  it('moves the target onto the centre of the driver', () => {
    const { state, ids } = buildFixture();
    const withRelation = addRelation(state, {
      id: 'rel_concentric',
      type: 'concentricWith',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'component', id: ids.beadId }
    });
    const bead = withRelation.project.objects.cmp_bead as { position: { x: number; y: number } };
    expect(bead.position.x).toBeCloseTo(0, 6);
    expect(bead.position.y).toBeCloseTo(0, 6);
  });

  it('mirrors a path across the y axis', () => {
    const { state, ids } = buildFixture();
    let next = dispatch(state, {
      type: 'curve.add',
      projectId: ids.projectId,
      sketchId: ids.sketchId,
      curveId: 'crv_pair',
      kind: 'line',
      segment: { type: 'line', start: { x: 2, y: -4 }, end: { x: 2, y: 4 } },
      at: AT
    });
    next = addRelation(next, {
      id: 'rel_symmetric',
      type: 'symmetricTo',
      driver: { kind: 'curve', id: 'crv_pair', sketchId: ids.sketchId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      axis: 'x'
    });
    const segment = sketchOf(next).curves.crv_wire.segment;
    expect(segment.type).toBe('line');
    if (segment.type === 'line') {
      expect(segment.start.x).toBeCloseTo(-2, 6);
      expect(segment.end.x).toBeCloseTo(-2, 6);
    }
  });

  it('refuses a relation that drives its own driver', () => {
    const { state, ids } = buildFixture();
    expect(() =>
      addRelation(state, {
        id: 'rel_offset',
        type: 'offsetFrom',
        driver: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
        target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
        distanceMm: 1
      })
    ).toThrow(/cannot drive itself/);
  });

  it('offsets a second path from the first one', () => {
    const { state, ids } = buildFixture();
    let next = dispatch(state, {
      type: 'curve.add',
      projectId: ids.projectId,
      sketchId: ids.sketchId,
      curveId: 'crv_second',
      kind: 'line',
      segment: { type: 'line', start: { x: -6, y: 3 }, end: { x: 6, y: 3 } },
      at: AT
    });
    next = addRelation(next, {
      id: 'rel_offset',
      type: 'offsetFrom',
      driver: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      target: { kind: 'curve', id: 'crv_second', sketchId: ids.sketchId },
      distanceMm: 1
    });
    const segment = sketchOf(next).curves.crv_second.segment;
    expect(segment.type).toBe('line');
    if (segment.type === 'line') expect(segment.start.y).toBeCloseTo(1, 6);
  });

  it('gives two paths the same length', () => {
    const { state, ids } = buildFixture();
    let next = dispatch(state, {
      type: 'curve.add',
      projectId: ids.projectId,
      sketchId: ids.sketchId,
      curveId: 'crv_short',
      kind: 'line',
      segment: { type: 'line', start: { x: 0, y: 10 }, end: { x: 4, y: 10 } },
      at: AT
    });
    next = addRelation(next, {
      id: 'rel_length',
      type: 'lengthEquals',
      driver: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      target: { kind: 'curve', id: 'crv_short', sketchId: ids.sketchId }
    });
    const segment = sketchOf(next).curves.crv_short.segment;
    expect(arcLengthMm({ id: 'x', kind: segment.type, closed: false, segment })).toBeCloseTo(12, 6);
  });
});

describe('E23 parameter binding', () => {
  it('drives a component field from a parameter', () => {
    const { state, ids } = buildFixture();
    let next = dispatch(state, {
      type: 'parameter.add',
      projectId: ids.projectId,
      parameterId: 'par_width',
      name: 'stoneWidth',
      expression: '8',
      at: AT
    });
    next = dispatch(next, {
      type: 'component.update',
      projectId: ids.projectId,
      componentId: ids.stoneId,
      changes: { kind: 'stone', parameterRefs: { widthMm: 'stoneWidth' } },
      at: AT
    });
    const stone = next.project.objects.cmp_stone as { widthMm: number; parameterRefs?: Record<string, string> };
    expect(stone.parameterRefs).toEqual({ widthMm: 'stoneWidth' });
    expect(stone.widthMm).toBe(8);
  });

  it('updates the bound field and the dependent geometry in one dispatch', () => {
    const { state, ids } = buildFixture();
    let next = dispatch(state, {
      type: 'parameter.add',
      projectId: ids.projectId,
      parameterId: 'par_width',
      name: 'stoneWidth',
      expression: '8',
      at: AT
    });
    next = dispatch(next, {
      type: 'component.update',
      projectId: ids.projectId,
      componentId: ids.stoneId,
      changes: { kind: 'stone', parameterRefs: { widthMm: 'stoneWidth' } },
      at: AT
    });
    next = addRelation(next, {
      id: 'rel_wrap',
      type: 'wrapAround',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0.6,
      wireDiameterMm: 0.8,
      cornerRadiusMm: 2
    });
    expect(boundsOfSegments(curveSegments(next)).maxX - boundsOfSegments(curveSegments(next)).minX).toBeCloseTo(10, 6);

    next = dispatch(next, {
      type: 'parameter.set',
      projectId: ids.projectId,
      name: 'stoneWidth',
      expression: '12',
      at: AT
    });
    const stone = next.project.objects.cmp_stone as { widthMm: number };
    expect(stone.widthMm).toBe(12);
    const bounds = boundsOfSegments(curveSegments(next));
    expect(bounds.maxX - bounds.minX).toBeCloseTo(14, 6);
  });

  it('re-derives the wrap when a bound parameter changes', () => {
    const { state, ids } = buildFixture();
    let next = dispatch(state, {
      type: 'parameter.add',
      projectId: ids.projectId,
      parameterId: 'par_width',
      name: 'stoneWidth',
      expression: '8',
      at: AT
    });
    next = dispatch(next, {
      type: 'component.update',
      projectId: ids.projectId,
      componentId: ids.stoneId,
      changes: { kind: 'stone', parameterRefs: { widthMm: 'stoneWidth' } },
      at: AT
    });
    next = addRelation(next, {
      id: 'rel_wrap',
      type: 'wrapAround',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0.6,
      wireDiameterMm: 0.8,
      cornerRadiusMm: 2
    });
    const before = boundsOfSegments(curveSegments(next));
    expect(before.maxX - before.minX).toBeCloseTo(10, 6);

    const changed = dispatch(next, {
      type: 'parameter.set',
      projectId: ids.projectId,
      name: 'stoneWidth',
      expression: '12',
      at: AT
    });
    const after = boundsOfSegments(curveSegments(changed));
    expect(after.maxX - after.minX).toBeCloseTo(14, 6);
  });

  it('binds a relation field to a parameter', () => {
    const { state, ids } = buildFixture();
    let next = dispatch(state, {
      type: 'parameter.add',
      projectId: ids.projectId,
      parameterId: 'par_gap',
      name: 'wrapGap',
      expression: '0.6',
      at: AT
    });
    next = addRelation(next, {
      id: 'rel_wrap',
      type: 'wrapAround',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0.6,
      wireDiameterMm: 0.8,
      cornerRadiusMm: 2,
      parameterRefs: { clearanceMm: 'wrapGap' }
    });
    const relation = next.project.relations.rel_wrap as { clearanceMm: number };
    expect(relation.clearanceMm).toBeCloseTo(0.6, 6);

    next = dispatch(next, {
      type: 'parameter.set',
      projectId: ids.projectId,
      name: 'wrapGap',
      expression: '1.6',
      at: AT
    });
    const updated = next.project.relations.rel_wrap as { clearanceMm: number };
    expect(updated.clearanceMm).toBeCloseTo(1.6, 6);
    const bounds = boundsOfSegments(curveSegments(next));
    // 0.4 mm wire radius + 1.6 mm gap on each side of an 8 mm stone.
    expect(bounds.maxX - bounds.minX).toBeCloseTo(12, 6);
  });

  it('rejects a parameter expression that is not a number', () => {
    const { state, ids } = buildFixture();
    expect(() =>
      dispatch(state, {
        type: 'parameter.set',
        projectId: ids.projectId,
        name: 'wireDiameter',
        expression: 'not-a-number',
        at: AT
      })
    ).toThrow(/failed/i);
  });

  it('rejects a bound parameter that would make a stone impossible', () => {
    const { state, ids } = buildFixture();
    let next = dispatch(state, {
      type: 'parameter.add',
      projectId: ids.projectId,
      parameterId: 'par_width',
      name: 'stoneWidth',
      expression: '8',
      at: AT
    });
    next = dispatch(next, {
      type: 'component.update',
      projectId: ids.projectId,
      componentId: ids.stoneId,
      changes: { kind: 'stone', parameterRefs: { widthMm: 'stoneWidth' } },
      at: AT
    });
    expect(() =>
      dispatch(next, {
        type: 'parameter.set',
        projectId: ids.projectId,
        name: 'stoneWidth',
        expression: '-4',
        at: AT
      })
    ).toThrow(/positive/);
  });

  it('changes a parameter and keeps the document replayable', () => {
    const { state, ids } = buildFixture();
    const next = dispatch(state, {
      type: 'parameter.set',
      projectId: ids.projectId,
      name: 'wireDiameter',
      expression: '0.9',
      at: AT
    });
    expect(next.project.parameters.par_wire.expression).toBe('0.9');
    const reopened = parseDocument(serializeDocument(next));
    expect(reopened.project.parameters.par_wire.expression).toBe('0.9');
  });
});

describe('E23 commands', () => {
  it('seeds a deterministic relation id', () => {
    const { state, ids } = buildFixture();
    const next = dispatch(state, {
      type: 'relation.add',
      projectId: ids.projectId,
      relation: {
        type: 'concentricWith',
        driver: { kind: 'component', id: ids.stoneId },
        target: { kind: 'component', id: ids.beadId }
      },
      at: AT
    });
    const relationIds = Object.keys(next.project.relations);
    expect(relationIds).toHaveLength(1);
    expect(relationIds[0]).toMatch(/^rel_/);
  });

  it('removes a relation and leaves the derived geometry alone', () => {
    const { state, ids } = buildFixture();
    let next = addRelation(state, {
      id: 'rel_a',
      type: 'concentricWith',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'component', id: ids.beadId }
    });
    const beadBefore = (next.project.objects.cmp_bead as { position: { x: number } }).position.x;
    next = dispatch(next, {
      type: 'relation.remove',
      projectId: ids.projectId,
      relationId: 'rel_a',
      at: AT
    });
    expect(Object.keys(next.project.relations)).toHaveLength(0);
    expect((next.project.objects.cmp_bead as { position: { x: number } }).position.x).toBe(beadBefore);
  });

  it('removes a relation with the component it drives', () => {
    const { state, ids } = buildFixture();
    let next = addRelation(state, {
      id: 'rel_a',
      type: 'concentricWith',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'component', id: ids.beadId }
    });
    next = dispatch(next, {
      type: 'component.remove',
      projectId: ids.projectId,
      componentId: ids.stoneId,
      at: AT
    });
    expect(Object.keys(next.project.relations)).toHaveLength(0);
  });

  it('replays to exactly the same project', () => {
    const { state, ids } = buildFixture();
    let next = addRelation(state, {
      id: 'rel_wrap',
      type: 'wrapAround',
      driver: { kind: 'component', id: ids.stoneId },
      target: { kind: 'curve', id: ids.wireId, sketchId: ids.sketchId },
      clearanceMm: 0.6,
      wireDiameterMm: 0.8,
      cornerRadiusMm: 2
    });
    next = dispatch(next, {
      type: 'parameter.set',
      projectId: ids.projectId,
      name: 'wireDiameter',
      expression: '0.9',
      at: AT
    });
    const reopened = parseDocument(serializeDocument(next));
    expect(JSON.stringify(reopened.project)).toBe(JSON.stringify(next.project));
  });

  it('replays a document saved before the relations record existed', () => {
    const { state } = buildFixture();
    const serialized = JSON.parse(serializeDocument(state)) as Record<string, unknown>;
    const project = serialized.project as Record<string, unknown>;
    delete project.relations;
    serialized.project = project;
    const reopened = parseDocument(JSON.stringify(serialized));
    expect(reopened.project.relations).toEqual({});
  });

  it('parses the relation verbs of the command line', () => {
    expect(parseCommandLine('relation wrap cmp_stone crv_wire wire=0.8').ok).toBe(true);
    expect(parseCommandLine('relation tangent cmp_stone crv_wire').ok).toBe(true);
    expect(parseCommandLine('relation concentric cmp_stone cmp_bead').ok).toBe(true);
    expect(parseCommandLine('relation symmetric crv_a crv_b').ok).toBe(true);
    expect(parseCommandLine('relation offset crv_a crv_b 1.5').ok).toBe(true);
    expect(parseCommandLine('relation length crv_a crv_b').ok).toBe(true);
    expect(parseCommandLine('relation remove rel_1').ok).toBe(true);
    expect(parseCommandLine('param set wireDiameter = 0.9').ok).toBe(true);
    expect(parseCommandLine('param remove wireDiameter').ok).toBe(true);
  });

  it('asks for the wire diameter when a wrap has none', () => {
    const parsed = parseCommandLine('relation wrap cmp_stone crv_wire');
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toContain('wire=');
  });

  it('rejects an unknown relation verb', () => {
    const parsed = parseCommandLine('relation explode cmp_stone crv_wire');
    expect(parsed.ok).toBe(false);
  });
});
