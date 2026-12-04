import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import type { WeaveObject } from '../src/domain/objects';

describe('E6 weave generator core', () => {
  it('creates ordered plain-weave crossings and replays deterministically', () => {
    let state = createDocument('Weave');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'weave.generate',
      projectId,
      name: 'Plain 4x3',
      widthMm: 20,
      heightMm: 12,
      warpCount: 4,
      weftCount: 3,
      wireDiameterMm: 0.5,
      pattern: 'plain',
      at: '2026-12-03T00:00:00.000Z'
    });
    const weave = Object.values(state.project.objects).find((o): o is WeaveObject => o.type === 'weave')!;
    expect(weave.crossingIds).toHaveLength(12);
    const firstRow = weave.crossingIds.map((id) => weave.crossings[id]).filter((c) => c.weftIndex === 0);
    expect(firstRow.map((c) => c.over)).toEqual(['warp', 'weft', 'warp', 'weft']);
    expect(firstRow.map((c) => c.warpIndex)).toEqual([0, 1, 2, 3]);
    expect(parseDocument(serializeDocument(state)).project).toEqual(state.project);
  });

  it('rejects collisions tighter than one wire diameter', () => {
    const state = createDocument('Weave collision');
    expect(() =>
      dispatch(state, {
        type: 'weave.generate',
        projectId: state.project.id,
        widthMm: 2,
        heightMm: 2,
        warpCount: 4,
        weftCount: 4,
        wireDiameterMm: 1,
        pattern: 'plain',
        at: '2026-12-03T00:00:00.000Z'
      })
    ).toThrow(/collision/i);
  });

  it('supports twill2 over/under offset', () => {
    let state = createDocument('Twill');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      widthMm: 30,
      heightMm: 30,
      warpCount: 4,
      weftCount: 4,
      wireDiameterMm: 0.5,
      pattern: 'twill2',
      at: '2026-12-03T00:00:00.000Z'
    });
    const weave = Object.values(state.project.objects).find((o): o is WeaveObject => o.type === 'weave')!;
    const over = weave.crossingIds.map((id) => weave.crossings[id].over);
    expect(over).toContain('warp');
    expect(over).toContain('weft');
  });
});
