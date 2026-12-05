import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument, type DocumentState } from '../src/document/store';
import {
  groupBBox,
  alignGroupDeltas,
  distributeGroupDeltas
} from '../src/app/arrange';
import { applyClickWithGroups, applyMarqueeWithGroups, selectAllWithGroups } from '../src/app/canvas/selection';
import { collectClipboardGroup } from '../src/app/clipboard';
import { cutListBySection, cutListTotalLengthMm } from '../src/jig/cutList';
import { parseCommandLine } from '../src/app/commandLine';
import {
  groupComponentIds,
  groupCurveIds,
  groupMemberRefs,
  groupMemberRemovals,
  groupsOfEntity,
  groupsWithoutMember,
  isEntityHidden,
  isEntityLocked,
  isGroupObject,
  namedWireSections,
  topLevelGroupOf,
  validateGroup
} from '../src/domain/groups';
import type { GroupObject } from '../src/domain/objects';
import { segmentEndpoints } from '../src/geometry/curveEdit';
import type { RenderedCurve } from '../src/app/sketchGeometry';

/**
 * E24 — groups and named wire sections.
 *
 * The tests cover the model (T1), the commands (T2), the group-aware
 * selection (T3), the manipulation helpers (T4), the clipboard (T5), the cut
 * list (T6) and the command line. The UI has its own file.
 */

const AT = '2026-12-05T00:00:00.000Z';

interface Fixture {
  state: DocumentState;
  ids: {
    projectId: string;
    sketchId: string;
    wireId: string;
    wire2Id: string;
    stoneId: string;
  };
}

/** A project with one sketch, two wire paths and one stone. */
function buildFixture(): Fixture {
  let state = createDocument('E24 groups');
  const projectId = state.project.id;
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
    type: 'curve.add',
    projectId,
    sketchId: 'sk_frame',
    curveId: 'crv_wire2',
    kind: 'line',
    segment: { type: 'line', start: { x: -6, y: 4 }, end: { x: 6, y: 4 } },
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
  return {
    state,
    ids: { projectId, sketchId: 'sk_frame', wireId: 'crv_wire', wire2Id: 'crv_wire2', stoneId: 'cmp_stone' }
  };
}

function addGroup(state: DocumentState, name: string, memberIds: string[] = [], id?: string): DocumentState {
  return dispatch(state, {
    type: 'group.add',
    projectId: state.project.id,
    groupId: id,
    name,
    memberIds,
    at: AT
  });
}

function groupOf(state: DocumentState, id: string): GroupObject {
  const group = state.project.objects[id];
  if (!group || !isGroupObject(group)) throw new Error(`missing group ${id}`);
  return group;
}

function renderedCurves(state: DocumentState): RenderedCurve[] {
  const sketch = state.project.objects.sk_frame;
  if (!sketch || sketch.type !== 'sketch') throw new Error('missing sketch');
  return sketch.curveIds.map((id) => {
    const record = sketch.curves[id];
    const segment = record.segment;
    const [start, end] = segmentEndpoints(segment);
    const points =
      segment.type === 'line'
        ? [start, end]
        : segment.type === 'arc'
          ? [
              { x: segment.center.x - segment.radiusMm, y: segment.center.y },
              { x: segment.center.x + segment.radiusMm, y: segment.center.y }
            ]
          : [start, end];
    return {
      id,
      sketchId: sketch.id,
      kind: record.kind,
      closed: record.closed,
      segment,
      points,
      wireDiameterMm: record.wireDiameterMm
    } as RenderedCurve;
  });
}

describe('E24 group model', () => {
  it('recognises a group object', () => {
    const { state } = buildFixture();
    const withGroup = addGroup(state, 'stone frame');
    const group = Object.values(withGroup.project.objects).find(isGroupObject);
    expect(group).toBeTruthy();
    expect(isGroupObject({ type: 'sketch' })).toBe(false);
  });

  it('creates a feature record for the group', () => {
    const { state } = buildFixture();
    const withGroup = addGroup(state, 'stone frame');
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const feature = Object.values(withGroup.project.features).find((f) => f.objectId === group.id);
    expect(feature?.kind).toBe('group');
    expect(feature?.name).toBe('stone frame');
  });

  it('resolves the members of a group', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId, ids.stoneId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const refs = groupMemberRefs(withGroup.project, group);
    expect(refs).toHaveLength(2);
    expect(refs.filter((ref) => ref.kind === 'curve')).toHaveLength(1);
    expect(refs.filter((ref) => ref.kind === 'object')).toHaveLength(1);
    expect(groupCurveIds(withGroup.project, group)).toEqual([ids.wireId]);
    expect(groupComponentIds(withGroup.project, group)).toEqual([ids.stoneId]);
  });

  it('lists the named wire sections of the piece', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    expect(namedWireSections(withGroup.project)).toHaveLength(1);
  });

  it('finds the top-level group of an entity', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    expect(topLevelGroupOf(withGroup.project, ids.wireId)?.id).toBe(group.id);
    expect(topLevelGroupOf(withGroup.project, ids.stoneId)).toBeUndefined();
  });

  it('walks a nested group to the outermost one', () => {
    const { state, ids } = buildFixture();
    let next = addGroup(state, 'inner', [ids.wireId], 'grp_inner');
    next = dispatch(next, {
      type: 'group.add',
      projectId: next.project.id,
      groupId: 'grp_outer',
      name: 'outer',
      at: AT
    });
    next = dispatch(next, {
      type: 'group.addMembers',
      projectId: next.project.id,
      groupId: 'grp_outer',
      memberIds: ['grp_inner'],
      at: AT
    });
    expect(topLevelGroupOf(next.project, ids.wireId)?.id).toBe('grp_outer');
    expect(groupsOfEntity(next.project, ids.wireId).map((group) => group.id)).toContain('grp_inner');
  });

  it('reports a locked and a hidden entity', () => {
    const { state, ids } = buildFixture();
    let next = addGroup(state, 'stone frame', [ids.wireId]);
    const group = Object.values(next.project.objects).find(isGroupObject)!;
    expect(isEntityLocked(next.project, ids.wireId)).toBe(false);
    next = dispatch(next, {
      type: 'group.setLocked',
      projectId: next.project.id,
      groupId: group.id,
      locked: true,
      at: AT
    });
    expect(isEntityLocked(next.project, ids.wireId)).toBe(true);
    next = dispatch(next, {
      type: 'group.setVisible',
      projectId: next.project.id,
      groupId: group.id,
      visible: false,
      at: AT
    });
    expect(isEntityHidden(next.project, ids.wireId)).toBe(true);
  });

  it('refuses a group without a name', () => {
    const { state } = buildFixture();
    const group: GroupObject = {
      type: 'group',
      id: 'grp_x',
      name: '   ',
      memberIds: [],
      childGroupIds: [],
      confidence: 'Preview'
    };
    expect(() => validateGroup(group, state.project)).toThrow(/name/);
  });

  it('refuses a group that holds the same member twice', () => {
    const { state, ids } = buildFixture();
    const group: GroupObject = {
      type: 'group',
      id: 'grp_x',
      name: 'frame',
      memberIds: [ids.wireId, ids.wireId],
      childGroupIds: [],
      confidence: 'Preview'
    };
    expect(() => validateGroup(group, state.project)).toThrow(/twice/);
  });

  it('refuses a group that contains itself', () => {
    const { state } = buildFixture();
    const group: GroupObject = {
      type: 'group',
      id: 'grp_x',
      name: 'frame',
      memberIds: ['grp_x'],
      childGroupIds: [],
      confidence: 'Preview'
    };
    expect(() => validateGroup(group, state.project)).toThrow(/itself/);
  });

  it('drops a removed member from the groups', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    const remaining = groupsWithoutMember(withGroup.project, ids.wireId);
    expect(Object.values(remaining)[0].memberIds).toHaveLength(0);
  });

  it('lists what has to leave the document when a section is removed', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId, ids.stoneId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const removals = groupMemberRemovals(withGroup.project, group);
    expect(removals.curveRemovals).toEqual([{ sketchId: ids.sketchId, curveId: ids.wireId }]);
    expect(removals.componentIds).toEqual([ids.stoneId]);
  });
});

describe('E24 group commands', () => {
  it('creates a group with a deterministic id', () => {
    const { state } = buildFixture();
    const withGroup = addGroup(state, 'stone frame');
    const ids = Object.keys(withGroup.project.objects).filter((id) => isGroupObject(withGroup.project.objects[id]));
    expect(ids).toHaveLength(1);
    expect(ids[0]).toMatch(/^grp_/);
  });

  it('adds the members in the same command', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId, ids.wire2Id]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    expect(group.memberIds).toEqual([ids.wireId, ids.wire2Id]);
  });

  it('adds members in one atomic command', () => {
    const { state, ids } = buildFixture();
    let next = addGroup(state, 'stone frame');
    const group = Object.values(next.project.objects).find(isGroupObject)!;
    const before = next.commands.length;
    next = dispatch(next, {
      type: 'group.addMembers',
      projectId: next.project.id,
      groupId: group.id,
      memberIds: [ids.wireId, ids.wire2Id],
      at: AT
    });
    expect(next.commands.length).toBe(before + 1);
    expect(groupOf(next, group.id).memberIds).toEqual([ids.wireId, ids.wire2Id]);
  });

  it('refuses a member that is already in the group', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    expect(() =>
      dispatch(withGroup, {
        type: 'group.addMembers',
        projectId: withGroup.project.id,
        groupId: group.id,
        memberIds: [ids.wireId],
        at: AT
      })
    ).toThrow(/Already a member/);
  });

  it('refuses an unknown member', () => {
    const { state } = buildFixture();
    const withGroup = addGroup(state, 'stone frame');
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    expect(() =>
      dispatch(withGroup, {
        type: 'group.addMembers',
        projectId: withGroup.project.id,
        groupId: group.id,
        memberIds: ['cmp_nope'],
        at: AT
      })
    ).toThrow(/Unknown group member/);
  });

  it('removes members', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId, ids.wire2Id]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const next = dispatch(withGroup, {
      type: 'group.removeMembers',
      projectId: withGroup.project.id,
      groupId: group.id,
      memberIds: [ids.wireId],
      at: AT
    });
    expect(groupOf(next, group.id).memberIds).toEqual([ids.wire2Id]);
  });

  it('renames the group and its feature', () => {
    const { state } = buildFixture();
    const withGroup = addGroup(state, 'stone frame');
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const next = dispatch(withGroup, {
      type: 'group.rename',
      projectId: withGroup.project.id,
      groupId: group.id,
      name: 'bail',
      at: AT
    });
    expect(groupOf(next, group.id).name).toBe('bail');
    const feature = Object.values(next.project.features).find((f) => f.objectId === group.id);
    expect(feature?.name).toBe('bail');
  });

  it('locks and hides the group', () => {
    const { state } = buildFixture();
    const withGroup = addGroup(state, 'stone frame');
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    let next = dispatch(withGroup, {
      type: 'group.setLocked',
      projectId: withGroup.project.id,
      groupId: group.id,
      locked: true,
      at: AT
    });
    expect(groupOf(next, group.id).locked).toBe(true);
    next = dispatch(next, {
      type: 'group.setVisible',
      projectId: next.project.id,
      groupId: group.id,
      visible: false,
      at: AT
    });
    expect(groupOf(next, group.id).visible).toBe(false);
  });

  it('deletes the group but keeps the members', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const next = dispatch(withGroup, {
      type: 'group.delete',
      projectId: withGroup.project.id,
      groupId: group.id,
      at: AT
    });
    expect(next.project.objects[group.id]).toBeUndefined();
    expect(next.project.objectIds).not.toContain(group.id);
    const sketch = next.project.objects[ids.sketchId];
    if (!sketch || sketch.type !== 'sketch') throw new Error('missing sketch');
    expect(sketch.curves[ids.wireId]).toBeTruthy();
  });

  it('drops a removed curve from the groups', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const next = dispatch(withGroup, {
      type: 'curve.remove',
      projectId: withGroup.project.id,
      sketchId: ids.sketchId,
      curveId: ids.wireId,
      at: AT
    });
    expect(groupOf(next, group.id).memberIds).toHaveLength(0);
  });

  it('drops a removed component from the groups', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.stoneId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const next = dispatch(withGroup, {
      type: 'component.remove',
      projectId: withGroup.project.id,
      componentId: ids.stoneId,
      at: AT
    });
    expect(groupOf(next, group.id).memberIds).toHaveLength(0);
  });

  it('moves every member of a group in one command', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId, ids.stoneId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const before = withGroup.commands.length;
    const next = dispatch(withGroup, {
      type: 'group.transform',
      projectId: withGroup.project.id,
      groupId: group.id,
      matrix: [1, 0, 0, 1, 3, -2],
      at: AT
    });
    expect(next.commands.length).toBe(before + 1);
    const sketch = next.project.objects[ids.sketchId];
    if (!sketch || sketch.type !== 'sketch') throw new Error('missing sketch');
    const [start] = segmentEndpoints(sketch.curves[ids.wireId].segment);
    expect(start.x).toBeCloseTo(-3, 6);
    expect(start.y).toBeCloseTo(-2, 6);
    const stone = next.project.objects[ids.stoneId] as { position: { x: number; y: number } };
    expect(stone.position.x).toBeCloseTo(3, 6);
    expect(stone.position.y).toBeCloseTo(-2, 6);
  });

  it('refuses a singular group transform', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    expect(() =>
      dispatch(withGroup, {
        type: 'group.transform',
        projectId: withGroup.project.id,
        groupId: group.id,
        matrix: [0, 0, 0, 0, 0, 0],
        at: AT
      })
    ).toThrow(/singular/);
  });

  it('pastes a whole group in one command', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId, ids.stoneId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const payload = collectClipboardGroup(withGroup.project, group.id);
    expect(payload).toBeTruthy();
    const before = withGroup.commands.length;
    const next = dispatch(withGroup, {
      type: 'group.paste',
      projectId: withGroup.project.id,
      sketchId: ids.sketchId,
      name: payload!.name,
      members: payload!.members,
      offsetX: 2,
      offsetY: 2,
      at: AT
    });
    expect(next.commands.length).toBe(before + 1);
    const pasted = Object.values(next.project.objects).filter(isGroupObject).find((g) => g.id !== group.id);
    expect(pasted).toBeTruthy();
    expect(pasted!.name).toBe('stone frame');
    expect(pasted!.memberIds).toHaveLength(2);
    const sketch = next.project.objects[ids.sketchId];
    if (!sketch || sketch.type !== 'sketch') throw new Error('missing sketch');
    const pastedCurveId = pasted!.memberIds.find((id) => sketch.curves[id]);
    expect(pastedCurveId).toBeTruthy();
    const [start] = segmentEndpoints(sketch.curves[pastedCurveId!].segment);
    expect(start.x).toBeCloseTo(-4, 6);
  });
});

describe('E24 group-aware selection', () => {
  it('selects the top-level group on a click', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    expect(applyClickWithGroups([], ids.wireId, false, withGroup.project)).toEqual([group.id]);
  });

  it('toggles the group with shift', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    expect(applyClickWithGroups([group.id], ids.wireId, true, withGroup.project)).toEqual([]);
  });

  it('does not select a locked group', () => {
    const { state, ids } = buildFixture();
    let withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    withGroup = dispatch(withGroup, {
      type: 'group.setLocked',
      projectId: withGroup.project.id,
      groupId: group.id,
      locked: true,
      at: AT
    });
    expect(applyClickWithGroups([], ids.wireId, false, withGroup.project)).toEqual([]);
  });

  it('expands a marquee to the groups', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const curves = renderedCurves(withGroup);
    const rect = { minX: -7, minY: -1, maxX: 7, maxY: 1 };
    expect(applyMarqueeWithGroups([], curves, [], rect, false, withGroup.project)).toContain(group.id);
  });

  it('selects all as groups', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const curves = renderedCurves(withGroup);
    const selection = selectAllWithGroups(curves, [], withGroup.project);
    expect(selection).toContain(group.id);
    expect(selection).not.toContain(ids.wireId);
  });
});

describe('E24 group manipulation and cut list', () => {
  it('measures the box of a group', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId, ids.wire2Id]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const box = groupBBox(withGroup.project, group, renderedCurves(withGroup), []);
    expect(box.minX).toBeCloseTo(-6, 6);
    expect(box.maxY).toBeCloseTo(4, 6);
  });

  it('aligns two groups', () => {
    const groups = [
      { groupId: 'a', box: { minX: 0, minY: 0, maxX: 2, maxY: 2 } },
      { groupId: 'b', box: { minX: 5, minY: 0, maxX: 7, maxY: 2 } }
    ];
    const deltas = alignGroupDeltas(groups, 'left');
    expect(deltas.find((d) => d.groupId === 'b')?.dx).toBeCloseTo(-5, 6);
  });

  it('distributes three groups', () => {
    const groups = [
      { groupId: 'a', box: { minX: 0, minY: 0, maxX: 2, maxY: 2 } },
      { groupId: 'b', box: { minX: 5, minY: 0, maxX: 7, maxY: 2 } },
      { groupId: 'c', box: { minX: 20, minY: 0, maxX: 22, maxY: 2 } }
    ];
    const deltas = distributeGroupDeltas(groups, 'h');
    const middle = deltas.find((d) => d.groupId === 'b');
    expect(middle?.dx).toBeCloseTo(5, 6);
  });

  it('lists the cut list by named section', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId, ids.wire2Id]);
    const entries = cutListBySection(withGroup.project);
    expect(entries).toHaveLength(1);
    expect(entries[0].name).toBe('stone frame');
    expect(entries[0].centrelineLengthMm).toBeCloseTo(24, 6);
    expect(cutListTotalLengthMm(entries)).toBeCloseTo(24, 6);
  });

  it('keeps the parts of a section in the cut list', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId, ids.stoneId]);
    const entries = cutListBySection(withGroup.project);
    expect(entries[0].componentNames).toEqual(['Amethyst']);
  });
});

describe('E24 clipboard, replay and command line', () => {
  it('collects a group for the clipboard', () => {
    const { state, ids } = buildFixture();
    const withGroup = addGroup(state, 'stone frame', [ids.wireId, ids.stoneId]);
    const group = Object.values(withGroup.project.objects).find(isGroupObject)!;
    const payload = collectClipboardGroup(withGroup.project, group.id);
    expect(payload?.name).toBe('stone frame');
    expect(payload?.members).toHaveLength(2);
    expect(payload?.sketchId).toBe(ids.sketchId);
  });

  it('replays to exactly the same project', () => {
    const { state, ids } = buildFixture();
    let next = addGroup(state, 'stone frame', [ids.wireId, ids.stoneId]);
    const group = Object.values(next.project.objects).find(isGroupObject)!;
    next = dispatch(next, {
      type: 'group.setLocked',
      projectId: next.project.id,
      groupId: group.id,
      locked: true,
      at: AT
    });
    const reopened = parseDocument(serializeDocument(next));
    expect(JSON.stringify(reopened.project)).toBe(JSON.stringify(next.project));
  });

  it('parses the group verbs of the command line', () => {
    expect(parseCommandLine('group add "stone frame" crv_wire').ok).toBe(true);
    expect(parseCommandLine('group rename grp_1 bail').ok).toBe(true);
    expect(parseCommandLine('group lock grp_1').ok).toBe(true);
    expect(parseCommandLine('group unlock grp_1').ok).toBe(true);
    expect(parseCommandLine('group hide grp_1').ok).toBe(true);
    expect(parseCommandLine('group show grp_1').ok).toBe(true);
    expect(parseCommandLine('group join grp_1 crv_wire').ok).toBe(true);
    expect(parseCommandLine('group leave grp_1 crv_wire').ok).toBe(true);
    expect(parseCommandLine('group delete grp_1').ok).toBe(true);
  });

  it('rejects an unknown group verb', () => {
    const parsed = parseCommandLine('group explode grp_1');
    expect(parsed.ok).toBe(false);
  });
});
