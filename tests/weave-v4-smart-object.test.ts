import { describe, expect, it } from 'vitest';
import { parseCommandLine } from '../src/app/commandLine';
import { projectWeaves, weaveGroupTransform } from '../src/app/weaveRendering';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import type { WeaveObject } from '../src/domain/objects';
import { stepBytes } from '../src/export/step';
import {
  coreWeaveProvider,
  registerWeaveProvider,
  resetWeaveProviders,
  type WeaveProvider
} from '../src/features/weave';
import {
  applyPlacementToPath,
  applyPlacementToPoint,
  applyPlacementToPoints,
  IDENTITY_PLACEMENT,
  invertPlacementToPoint,
  placementPivot,
  rotationMatrix,
  type WeavePlacement
} from '../src/features/weave/engine/geometry/placement';
import { pathSample, type Vec3 } from '../src/features/weave/engine/geometry/path3d';
import { movePath, pullPath } from '../src/features/weave/engine/geometry/strandEdit';
import { weaveCutList } from '../src/features/weave/engine/instructions';
import { emptyOverrides, solveRecipe, strandKeyMap } from '../src/features/weave/engine/recipe';

const AT = '2026-12-05T00:00:00.000Z';

const PLACED: WeavePlacement = {
  positionMm: { x: 12, y: -4, z: 3 },
  rotationDeg: { x: 0, y: 0, z: 90 }
};

function panelProject() {
  let state = createDocument('Smart object');
  state = dispatch(state, {
    type: 'weave.generate',
    projectId: state.project.id,
    version: 2,
    weaveId: 'wv_panel',
    featureId: 'feat_panel',
    name: 'Panel',
    widthMm: 40,
    heightMm: 30,
    warpCount: 4,
    weftCount: 3,
    wireDiameterMm: 0.8,
    baseWireMm: 1,
    weaveWireMm: 0.8,
    pattern: 'twill2',
    at: AT
  });
  return state;
}

function objectOf(state: ReturnType<typeof panelProject>, id = 'wv_panel'): WeaveObject {
  const weave = state.project.objects[id];
  if (!weave || weave.type !== 'weave') throw new Error('no weave');
  return weave;
}

describe('weave — the placement of the panel', () => {
  it('leaves the points alone without a placement', () => {
    const point = { x: 3, y: 4, z: 5 };
    expect(applyPlacementToPoint(point, IDENTITY_PLACEMENT, { x: 0, y: 0, z: 0 })).toEqual(point);
  });

  it('moves the panel as one object', () => {
    const pivot = { x: 20, y: 15, z: 0 };
    const moved = applyPlacementToPoint(
      { x: 20, y: 15, z: 0 },
      { positionMm: { x: 12, y: -4, z: 3 }, rotationDeg: { x: 0, y: 0, z: 0 } },
      pivot
    );
    expect(moved.x).toBeCloseTo(12, 9);
    expect(moved.y).toBeCloseTo(-4, 9);
    expect(moved.z).toBeCloseTo(3, 9);
  });

  it('turns the panel around its own centre', () => {
    const pivot = { x: 20, y: 15, z: 0 };
    const turned = applyPlacementToPoint(
      { x: 21, y: 15, z: 0 },
      { positionMm: { x: 20, y: 15, z: 0 }, rotationDeg: { x: 0, y: 0, z: 90 } },
      pivot
    );
    // A quarter turn around Z: the point that was east of the centre is north of it.
    expect(turned.x).toBeCloseTo(20, 9);
    expect(turned.y).toBeCloseTo(16, 9);
    // The centre itself does not move.
    const centre = applyPlacementToPoint(
      pivot,
      { positionMm: { x: 20, y: 15, z: 0 }, rotationDeg: { x: 0, y: 0, z: 90 } },
      pivot
    );
    expect(centre.x).toBeCloseTo(20, 9);
    expect(centre.y).toBeCloseTo(15, 9);
  });

  it('keeps the distances of the panel when it is turned', () => {
    const points: Vec3[] = [
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 4, z: -2 },
      { x: -6, y: 9, z: 3 }
    ];
    const pivot = placementPivot(points);
    const turned = applyPlacementToPoints(points, PLACED, pivot);
    const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    expect(distance(turned[0], turned[1])).toBeCloseTo(distance(points[0], points[1]), 9);
    expect(distance(turned[1], turned[2])).toBeCloseTo(distance(points[1], points[2]), 9);
  });

  it('turns the arcs of a path into arcs', () => {
    const path = {
      elements: [
        {
          kind: 'arc' as const,
          center: { x: 0, y: 0, z: 0 },
          normal: { x: 0, y: 0, z: 1 },
          basisU: { x: 1, y: 0, z: 0 },
          radiusMm: 5,
          startAngleRad: 0,
          sweepAngleRad: Math.PI / 2
        }
      ],
      lengthMm: (5 * Math.PI) / 2
    };
    const turned = applyPlacementToPath(
      path,
      { positionMm: { x: 0, y: 0, z: 0 }, rotationDeg: { x: 90, y: 0, z: 0 } },
      { x: 0, y: 0, z: 0 }
    );
    const arc = turned.elements[0];
    expect(arc.kind).toBe('arc');
    if (arc.kind !== 'arc') return;
    expect(arc.radiusMm).toBe(5);
    expect(arc.sweepAngleRad).toBeCloseTo(Math.PI / 2, 9);
    // The plane of the arc turns with the panel: the normal leaves the Z axis.
    expect(Math.abs(arc.normal.y)).toBeCloseTo(1, 9);
    expect(turned.lengthMm).toBeCloseTo(path.lengthMm, 9);
  });

  it('turns the same way as the 3D viewport', () => {
    // The viewport uses the Euler order XYZ of three.js: a quarter turn around
    // Z maps the X axis onto the Y axis.
    const matrix = rotationMatrix({ x: 0, y: 0, z: 90 });
    const turned = applyPlacementToPoint(
      { x: 1, y: 0, z: 0 },
      { positionMm: { x: 0, y: 0, z: 0 }, rotationDeg: { x: 0, y: 0, z: 90 } },
      { x: 0, y: 0, z: 0 }
    );
    expect(turned.x).toBeCloseTo(matrix[0][0], 9);
    expect(turned.y).toBeCloseTo(matrix[1][0], 9);
  });

  it('can turn a world point back into the space of the panel', () => {
    const pivot = { x: 20, y: 15, z: 0 };
    const local = { x: 24, y: 11, z: 2 };
    const world = applyPlacementToPoint(local, PLACED, pivot);
    const back = invertPlacementToPoint(world, PLACED, pivot);
    expect(back.x).toBeCloseTo(local.x, 9);
    expect(back.y).toBeCloseTo(local.y, 9);
    expect(back.z).toBeCloseTo(local.z, 9);
  });
});

describe('weave — the panel in the document', () => {
  it('stores the placement without touching the geometry', () => {
    let state = panelProject();
    const before = objectOf(state).strands!.map((strand) => strand.lengthMm);
    state = dispatch(state, {
      type: 'weave.setPlacement',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      positionMm: { x: 5, y: 6, z: 7 },
      rotationDeg: { x: 0, y: 0, z: 30 },
      at: AT
    });
    const weave = objectOf(state);
    expect(weave.placement?.positionMm.x).toBe(5);
    expect(weave.placement?.rotationDeg.z).toBe(30);
    // The wires are the same wires: a placement is a layout, not a change.
    expect(weave.strands!.map((strand) => strand.lengthMm)).toEqual(before);
  });

  it('keeps the placement when a parameter changes', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setPlacement',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      positionMm: { z: 4 },
      at: AT
    });
    state = dispatch(state, {
      type: 'weave.setParam',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      changes: { widthMm: 50 },
      at: AT
    });
    expect(objectOf(state).placement?.positionMm.z).toBe(4);
  });

  it('puts the panel back where it was solved', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setPlacement',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      positionMm: { x: 5 },
      at: AT
    });
    expect(objectOf(state).placement).toBeTruthy();
    state = dispatch(state, {
      type: 'weave.setPlacement',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      reset: true,
      at: AT
    });
    expect(objectOf(state).placement).toBeUndefined();
  });

  it('rejects a placement that is not a number', () => {
    const state = panelProject();
    expect(() =>
      dispatch(state, {
        type: 'weave.setPlacement',
        projectId: state.project.id,
        weaveId: 'wv_panel',
        positionMm: { x: Number.NaN },
        at: AT
      })
    ).toThrow(/finite/);
  });

  it('replays a placed panel byte for byte', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setPlacement',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      positionMm: { x: 5, y: 2, z: 1 },
      rotationDeg: { z: 15 },
      at: AT
    });
    const json = serializeDocument(state);
    expect(JSON.stringify(parseDocument(json).project)).toBe(JSON.stringify(state.project));
  });

  it('keeps its place even when another provider rebuilds it', () => {
    // The weaving goes through the provider contract, so the fork can take the
    // algorithm over. The placement is a fact of the document, not of the
    // engine: the panel keeps where it stands through the fork's rebuild.
    const fork: WeaveProvider = {
      id: 'weave-fork-test',
      label: 'The fork',
      techniques: ['weave', 'cord', 'whip'],
      generate(request) {
        return {
          name: 'From the fork',
          object: {
            type: 'weave',
            id: request.weaveId,
            name: 'From the fork',
            widthMm: request.params?.widthMm ?? 0,
            heightMm: request.params?.heightMm ?? 0,
            warpCount: request.params?.endCount ?? 0,
            weftCount: request.params?.pickCount ?? 0,
            wireDiameterMm: request.params?.weaveWireMm ?? 0.8,
            pattern: 'plain',
            crossingIds: [],
            crossings: {},
            confidence: 'Preview'
          }
        };
      },
      rebuild(request) {
        // The fork rebuilds the panel from the recipe and knows nothing about
        // where the panel stands — it drops the placement on purpose.
        const { placement: _dropped, ...rest } = request.object;
        return { object: rest, name: request.object.name };
      }
    };
    registerWeaveProvider(fork);
    try {
      let state = panelProject();
      state = dispatch(state, {
        type: 'weave.setPlacement',
        projectId: state.project.id,
        weaveId: 'wv_panel',
        positionMm: { x: 42, y: 0, z: 3 },
        at: AT
      });
      state = dispatch(state, {
        type: 'weave.setParam',
        projectId: state.project.id,
        weaveId: 'wv_panel',
        changes: { widthMm: 50 },
        at: AT
      });
      expect(objectOf(state).placement?.positionMm.x).toBe(42);
      expect(objectOf(state).placement?.positionMm.z).toBe(3);
    } finally {
      resetWeaveProviders();
      registerWeaveProvider(coreWeaveProvider);
    }
  });

  it('shows the panel in the viewport at its placement', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setPlacement',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      positionMm: { x: 100, y: 0, z: 0 },
      at: AT
    });
    const [weave] = projectWeaves([objectOf(state)]);
    const xs = weave.strands.flatMap((strand) => strand.points.map((point) => point.x));
    // The panel moved to the right; its own space is unchanged.
    expect(Math.max(...xs)).toBeGreaterThan(90);
    expect(Math.min(...xs)).toBeGreaterThan(60);
    expect(weave.pivot.x).toBeCloseTo(20, 6);
  });

  it('draws the panel exactly where the renderer says it is', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setPlacement',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      positionMm: { x: 35, y: -8, z: 4 },
      rotationDeg: { z: 25 },
      at: AT
    });
    const [weave] = projectWeaves([objectOf(state)]);
    const transform = weaveGroupTransform(weave, false);
    const strand = weave.strands[0];
    // The group draws the local points around the pivot and stands where the
    // maker put the panel: that must be the world point of the renderer.
    for (let i = 0; i < strand.localPoints.length; i++) {
      const local = strand.localPoints[i];
      const world = strand.points[i];
      const turned = applyPlacementToPoint(
        { x: local.x - transform.offset.x, y: local.y - transform.offset.y, z: local.z - transform.offset.z },
        { positionMm: { x: transform.position[0], y: transform.position[1], z: transform.position[2] }, rotationDeg: { x: 0, y: 0, z: 25 } },
        { x: 0, y: 0, z: 0 }
      );
      expect(turned.x).toBeCloseTo(world.x, 6);
      expect(turned.y).toBeCloseTo(world.y, 6);
      expect(turned.z).toBeCloseTo(world.z, 6);
    }
    // Inside the contents of the panel the group stands still.
    const inside = weaveGroupTransform(weave, true);
    expect(inside.position).toEqual([0, 0, 0]);
    expect(inside.rotation).toEqual([0, 0, 0]);
    expect(inside.offset).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('exports the panel where it stands', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setPlacement',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      positionMm: { x: 50, y: 0, z: 0 },
      at: AT
    });
    const step = stepBytes(state.project);
    expect(step).toContain('B_SPLINE_CURVE_WITH_KNOTS');
    // The panel was moved 50 mm to the right, so the export carries that offset.
    const coordinates = [...step.matchAll(/CARTESIAN_POINT\('',\((-?[0-9.]+),(-?[0-9.]+),(-?[0-9.]+)\)\)/g)].map(
      (match) => Number(match[1])
    );
    expect(coordinates.length).toBeGreaterThan(10);
    expect(Math.max(...coordinates)).toBeGreaterThan(50);
    // Every real in the file is a valid STEP number.
    expect(step).not.toMatch(/CARTESIAN_POINT\('',\([0-9.]+\.\)/);
  });
});

describe('weave — the wires of the contents', () => {
  it('moves a whole wire without changing its length', () => {
    let state = panelProject();
    const before = objectOf(state).strands!.find((strand) => strand.role === 'base')!.lengthMm;
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      patch: { kind: 'moveStrand', strandKey: 'base:0', dxMm: 0, dyMm: 0, dzMm: 3 },
      at: AT
    });
    const strand = objectOf(state).strands!.find((entry) => entry.role === 'base' && entry.index === 0)!;
    expect(strand.lengthMm).toBeCloseTo(before, 6);
    expect(strand.handShaped).toBe(true);
    const zs = pathSample(strand.path, 8).map((point) => point.z);
    expect(Math.max(...zs)).toBeCloseTo(3, 6);
  });

  it('pulls one spot of a wire and makes it longer', () => {
    let state = panelProject();
    const before = objectOf(state).strands!.find((strand) => strand.role === 'weft')!.lengthMm;
    const beforePoints = pathSample(
      objectOf(state).strands!.find((strand) => strand.role === 'weft' && strand.index === 1)!.path,
      40
    );
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      patch: { kind: 'pullStrand', strandKey: 'weft:1', t: 0.5, dxMm: 0, dyMm: 0, dzMm: 4, falloffMm: 6 },
      at: AT
    });
    const strand = objectOf(state).strands!.find((entry) => entry.role === 'weft' && entry.index === 1)!;
    expect(strand.lengthMm).toBeGreaterThan(before);
    const points = pathSample(strand.path, 40);
    const zs = points.map((point) => point.z);
    // The wire is lifted in the middle of its span and lies as it was at the ends.
    expect(Math.max(...zs)).toBeGreaterThan(beforePoints[20].z + 3);
    expect(Math.abs(zs[0] - beforePoints[0].z)).toBeLessThan(0.2);
  });

  it('keeps the hand shape when a parameter changes', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      patch: { kind: 'moveStrand', strandKey: 'base:1', dxMm: 0, dyMm: 0, dzMm: 2 },
      at: AT
    });
    state = dispatch(state, {
      type: 'weave.setParam',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      changes: { widthMm: 45 },
      at: AT
    });
    const strand = objectOf(state).strands!.find((entry) => entry.role === 'base' && entry.index === 1)!;
    const zs = pathSample(strand.path, 8).map((point) => point.z);
    expect(Math.max(...zs)).toBeCloseTo(2, 6);
  });

  it('goes back to the parametric panel when the hand edits are reset', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      patch: { kind: 'moveStrand', strandKey: 'base:0', dxMm: 0, dyMm: 0, dzMm: 2 },
      at: AT
    });
    expect(objectOf(state).overrides?.strandEdits).toHaveLength(1);
    state = dispatch(state, {
      type: 'weave.resolve',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      clearOverrides: true,
      at: AT
    });
    expect(objectOf(state).overrides?.strandEdits).toBeUndefined();
    const strand = objectOf(state).strands!.find((entry) => entry.role === 'base' && entry.index === 0)!;
    expect(strand.handShaped).toBeUndefined();
  });

  it('keeps an edit on its own wire when a base wire is removed', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      patch: { kind: 'moveStrand', strandKey: 'base:2', dxMm: 0, dyMm: 0, dzMm: 2.5 },
      at: AT
    });
    // The first base wire is removed by hand: the wires behind it move up.
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      patch: { kind: 'removeEnd', end: 0 },
      at: AT
    });
    const weave = objectOf(state);
    const keyMap = strandKeyMap(weave.recipe!, weave.overrides ?? {});
    const ref = keyMap.get('base:2');
    expect(ref?.index).toBe(1);
    const strand = weave.strands!.find((entry) => entry.role === 'base' && entry.index === ref!.index)!;
    const zs = pathSample(strand.path, 8).map((point) => point.z);
    expect(Math.max(...zs)).toBeCloseTo(2.5, 6);
  });

  it('drops the edit of a wire that was removed', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      patch: { kind: 'moveStrand', strandKey: 'base:1', dxMm: 0, dyMm: 0, dzMm: 2 },
      at: AT
    });
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      patch: { kind: 'removeEnd', end: 1 },
      at: AT
    });
    const weave = objectOf(state);
    expect(weave.diagnostics?.some((entry) => entry.code === 'hand-edit-dropped')).toBe(true);
    expect(weave.strands!.every((strand) => strand.handShaped !== true)).toBe(true);
  });

  it('says that a hand-shaped wire is no longer guaranteed by the solver', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      patch: { kind: 'moveStrand', strandKey: 'base:0', dxMm: 0, dyMm: 0, dzMm: 1 },
      at: AT
    });
    const note = objectOf(state).diagnostics?.find((entry) => entry.code === 'hand-shaped-strand');
    expect(note?.severity).toBe('info');
    expect(note?.message).toMatch(/bend/i);
  });

  it('counts the hand-shaped wire in the cut list', () => {
    let state = panelProject();
    const before = weaveCutList(solveRecipe(objectOf(state).recipe!, emptyOverrides()).weave);
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      patch: { kind: 'pullStrand', strandKey: 'weft:0', t: 0.5, dxMm: 0, dyMm: 0, dzMm: 5, falloffMm: 6 },
      at: AT
    });
    const after = weaveCutList(solveRecipe(objectOf(state).recipe!, objectOf(state).overrides ?? emptyOverrides()).weave);
    const weavingBefore = before.find((entry) => entry.role === 'weft');
    const weavingAfter = after.find((entry) => entry.role === 'weft');
    expect(weavingAfter).toBeTruthy();
    // The pulled wire is longer, so the maker has to cut more wire.
    expect(weavingAfter!.lengthMm).toBeGreaterThan(weavingBefore!.lengthMm);
  });

  it('replays a panel with hand-made wires byte for byte', () => {
    let state = panelProject();
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId: 'wv_panel',
      patch: { kind: 'pullStrand', strandKey: 'weft:2', t: 0.25, dxMm: 0, dyMm: 1, dzMm: -2, falloffMm: 4 },
      at: AT
    });
    const json = serializeDocument(state);
    expect(JSON.stringify(parseDocument(json).project)).toBe(JSON.stringify(state.project));
  });
});

describe('weave — the pure geometry of a hand edit', () => {
  it('slides a whole path', () => {
    const path = {
      elements: [
        {
          kind: 'line' as const,
          from: { x: 0, y: 0, z: 0 },
          to: { x: 10, y: 0, z: 0 }
        }
      ],
      lengthMm: 10
    };
    const moved = movePath(path, { x: 1, y: 2, z: 3 });
    const line = moved.elements[0];
    expect(line.kind).toBe('line');
    if (line.kind !== 'line') return;
    expect(line.from).toEqual({ x: 1, y: 2, z: 3 });
    expect(line.to).toEqual({ x: 11, y: 2, z: 3 });
    expect(moved.lengthMm).toBe(10);
  });

  it('pulls a spot of a path and lets the rest follow', () => {
    const path = {
      elements: [
        {
          kind: 'line' as const,
          from: { x: 0, y: 0, z: 0 },
          to: { x: 20, y: 0, z: 0 }
        }
      ],
      lengthMm: 20
    };
    const pulled = pullPath(path, {
      kind: 'pullStrand',
      strandKey: 'base:0',
      t: 0.5,
      dxMm: 0,
      dyMm: 0,
      dzMm: 5,
      falloffMm: 4
    });
    const points = pathSample(pulled, 41);
    expect(Math.max(...points.map((point) => point.z))).toBeGreaterThan(4.7);
    expect(Math.max(...points.map((point) => point.z))).toBeLessThanOrEqual(5);
    expect(points[0].z).toBeCloseTo(0, 6);
    expect(points[40].z).toBeCloseTo(0, 6);
    // The wire is longer now: it has to go up and come down again.
    expect(pulled.lengthMm).toBeGreaterThan(20);
  });
});

describe('weave — the command line', () => {
  it('moves and turns the panel as one object', () => {
    const parsed = parseCommandLine('weave place wv_panel x=10 y=-5 z=2 rx=0 ry=0 rz=45');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const command = parsed.command as unknown as Record<string, unknown>;
    expect(command.type).toBe('weave.setPlacement');
    expect(command.positionMm).toEqual({ x: 10, y: -5, z: 2 });
    expect(command.rotationDeg).toEqual({ x: 0, y: 0, z: 45 });
  });

  it('puts the panel back with a bare weave place', () => {
    const parsed = parseCommandLine('weave place wv_panel');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect((parsed.command as unknown as Record<string, unknown>).reset).toBe(true);
  });

  it('moves one wire of the panel', () => {
    const parsed = parseCommandLine('weave edit wv_panel strand=base:2 move=0,0,2.5');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const command = parsed.command as unknown as Record<string, unknown>;
    expect(command.type).toBe('weave.setOverride');
    expect(command.patch).toEqual({ kind: 'moveStrand', strandKey: 'base:2', dxMm: 0, dyMm: 0, dzMm: 2.5 });
  });

  it('pulls one spot of a wire', () => {
    const parsed = parseCommandLine('weave edit wv_panel strand=weft:1 pull=0.5,0,0,3,6');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const command = parsed.command as unknown as Record<string, unknown>;
    expect(command.patch).toEqual({
      kind: 'pullStrand',
      strandKey: 'weft:1',
      t: 0.5,
      dxMm: 0,
      dyMm: 0,
      dzMm: 3,
      falloffMm: 6
    });
  });

  it('refuses a wire key it does not understand', () => {
    const parsed = parseCommandLine('weave edit wv_panel strand=nonsense move=0,0,1');
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toMatch(/strand/);
  });

  it('refuses a move without three numbers', () => {
    const parsed = parseCommandLine('weave edit wv_panel strand=base:0 move=1,2');
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toMatch(/dx,dy,dz/);
  });
});
