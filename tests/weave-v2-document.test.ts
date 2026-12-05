import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import type { WeaveObject } from '../src/domain/objects';
import { compileDraft } from '../src/features/weave/engine/draft/compile';
import { parseDraft } from '../src/features/weave/engine/draft/parse';
import { cellAt } from '../src/features/weave/engine/matrix/types';

const AT = '2026-12-05T00:00:00.000Z';

function firstWeave(project: { objects: Record<string, unknown> }): WeaveObject {
  const weave = Object.values(project.objects).find((o): o is WeaveObject => (o as WeaveObject).type === 'weave');
  if (!weave) throw new Error('no weave in project');
  return weave;
}

describe('weave v2 — document integration', () => {
  it('keeps the legacy weave.generate output byte identical', () => {
    let state = createDocument('Legacy weave');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      name: 'Plain 4x3',
      widthMm: 20,
      heightMm: 12,
      warpCount: 4,
      weftCount: 3,
      wireDiameterMm: 0.5,
      pattern: 'plain',
      at: AT
    });
    const weave = firstWeave(state.project);
    expect(weave.version).toBeUndefined();
    expect(weave.recipe).toBeUndefined();
    expect(weave.strands).toBeUndefined();
    expect(weave.crossingIds).toHaveLength(12);
    expect(weave.crossings[weave.crossingIds[0]].over).toBe('warp');
    // The legacy object keeps exactly the legacy keys, in the legacy order.
    expect(Object.keys(weave)).toEqual([
      'type',
      'id',
      'name',
      'widthMm',
      'heightMm',
      'warpCount',
      'weftCount',
      'wireDiameterMm',
      'pattern',
      'crossingIds',
      'crossings',
      'confidence'
    ]);
  });

  it('replays a legacy document byte for byte', () => {
    let state = createDocument('Legacy replay');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      widthMm: 20,
      heightMm: 12,
      warpCount: 4,
      weftCount: 3,
      wireDiameterMm: 0.5,
      pattern: 'twill2',
      at: AT
    });
    const json = serializeDocument(state);
    expect(() => parseDocument(json)).not.toThrow();
    expect(JSON.stringify(parseDocument(json).project)).toBe(JSON.stringify(state.project));
  });

  it('creates a version 2 weave with a recipe, strands and diagnostics', () => {
    let state = createDocument('V2 weave');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      name: 'Twill panel',
      widthMm: 40,
      heightMm: 30,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: 0.8,
      baseWireMm: 1,
      weaveWireMm: 0.8,
      pattern: 'twill2',
      at: AT
    });
    const weave = firstWeave(state.project);
    expect(weave.version).toBe(2);
    expect(weave.recipe?.source).toEqual({ kind: 'library', patternId: 'twill2' });
    expect(weave.recipe?.matrix.rows[0]).toHaveLength(8);
    expect(weave.strands?.length).toBe(14);
    expect(weave.strands?.filter((s) => s.role === 'base')).toHaveLength(8);
    expect(weave.strands?.filter((s) => s.role === 'weft')).toHaveLength(6);
    expect(weave.diagnostics).toBeDefined();
    expect(weave.crossingIds).toHaveLength(48);
  });

  it('replays a version 2 document byte for byte', () => {
    let state = createDocument('V2 replay');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 40,
      heightMm: 30,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'basket',
      at: AT
    });
    const json = serializeDocument(state);
    const parsed = parseDocument(json);
    expect(JSON.stringify(parsed.project)).toBe(JSON.stringify(state.project));
  });

  it('stores the interlacement of a hand written draft', () => {
    let state = createDocument('Draft weave');
    const draft = parseDraft('threading=1,2,1,2 tieup=1:A,2:B treadling=A,B,A,B');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 20,
      heightMm: 20,
      warpCount: 4,
      weftCount: 4,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      draft,
      at: AT
    });
    const weave = firstWeave(state.project);
    expect(weave.recipe?.matrix.rows).toEqual(compileDraft(draft).rows);
  });

  it('stores the seed of a random pattern so it can be replayed', () => {
    let state = createDocument('Random weave');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 30,
      heightMm: 30,
      warpCount: 6,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      seed: 4711,
      at: AT
    });
    const weave = firstWeave(state.project);
    expect(weave.recipe?.source).toEqual({ kind: 'random', seed: 4711 });
    const rows = weave.recipe!.matrix.rows;
    expect(rows.length).toBe(6);
    // The same seed must give the same weave again.
    let other = createDocument('Random weave again');
    other = dispatch(other, {
      type: 'weave.generate',
      projectId: other.project.id,
      version: 2,
      widthMm: 30,
      heightMm: 30,
      warpCount: 6,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      seed: 4711,
      at: AT
    });
    expect(firstWeave(other.project).recipe?.matrix.rows).toEqual(rows);
  });

  it('re-solves when a parameter changes', () => {
    let state = createDocument('Param change');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 40,
      heightMm: 30,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: AT
    });
    const weaveId = firstWeave(state.project).id;
    const before = firstWeave(state.project);
    state = dispatch(state, {
      type: 'weave.setParam',
      projectId: state.project.id,
      weaveId,
      changes: { widthMm: 60, weaveWireMm: 0.6 },
      at: AT
    });
    const after = firstWeave(state.project);
    expect(after.recipe?.params.widthMm).toBe(60);
    expect(after.recipe?.params.weaveWireMm).toBe(0.6);
    expect(after.strands?.length).toBe(before.strands?.length);
    expect(after.strands?.find((s) => s.role === 'weft')?.lengthMm).not.toBe(
      before.strands?.find((s) => s.role === 'weft')?.lengthMm
    );
  });

  it('changes the pattern through setParam', () => {
    let state = createDocument('Pattern change');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 40,
      heightMm: 30,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: AT
    });
    const weaveId = firstWeave(state.project).id;
    const beforeRows = firstWeave(state.project).recipe!.matrix.rows;
    state = dispatch(state, {
      type: 'weave.setParam',
      projectId: state.project.id,
      weaveId,
      changes: {},
      source: { kind: 'library', patternId: 'twill2' },
      at: AT
    });
    const weave = firstWeave(state.project);
    expect(weave.recipe?.source).toEqual({ kind: 'library', patternId: 'twill2' });
    expect(weave.recipe?.matrix.rows).not.toEqual(beforeRows);
    expect(weave.recipe?.matrix.rows[0]).toBe('UUDDUUDD');
  });

  it('flips a crossing with an override and keeps the recipe intact', () => {
    let state = createDocument('Flip');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 40,
      heightMm: 30,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: AT
    });
    const weaveId = firstWeave(state.project).id;
    const before = firstWeave(state.project);
    const original = cellAt(before.recipe!.matrix, 0, 0);
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId,
      patch: { kind: 'flipCell', pick: 0, end: 0, state: original === 'U' ? 'D' : 'U' },
      at: AT
    });
    const after = firstWeave(state.project);
    // The recipe keeps the original interlacement...
    expect(cellAt(after.recipe!.matrix, 0, 0)).toBe(original);
    // ...while the override layer carries the edit.
    expect(after.overrides?.cells?.['0:0']).toBe(original === 'U' ? 'D' : 'U');
    // The solved weave follows the edit.
    const crossing = after.crossings[after.crossingIds[0]];
    expect(crossing.over).toBe(original === 'U' ? 'weft' : 'warp');
  });

  it('resets the hand-made edits and goes back to the recipe', () => {
    let state = createDocument('Reset');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 40,
      heightMm: 30,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: AT
    });
    const weaveId = firstWeave(state.project).id;
    const original = cellAt(firstWeave(state.project).recipe!.matrix, 0, 0);
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId,
      patch: { kind: 'flipCell', pick: 0, end: 0, state: original === 'U' ? 'D' : 'U' },
      at: AT
    });
    expect(firstWeave(state.project).overrides?.cells?.['0:0']).toBe(original === 'U' ? 'D' : 'U');
    state = dispatch(state, {
      type: 'weave.resolve',
      projectId: state.project.id,
      weaveId,
      clearOverrides: true,
      at: AT
    });
    const after = firstWeave(state.project);
    expect(after.overrides?.cells).toBeUndefined();
    expect(cellAt(after.recipe!.matrix, 0, 0)).toBe(original);
    const crossing = after.crossings[after.crossingIds[0]];
    expect(crossing.over).toBe(original === 'U' ? 'warp' : 'weft');
  });

  it('removes a weave and its feature', () => {
    let state = createDocument('Remove');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 40,
      heightMm: 30,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: AT
    });
    const weaveId = firstWeave(state.project).id;
    state = dispatch(state, {
      type: 'weave.remove',
      projectId: state.project.id,
      weaveId,
      at: AT
    });
    expect(state.project.objects[weaveId]).toBeUndefined();
    expect(Object.values(state.project.features).some((f) => f.objectId === weaveId)).toBe(false);
    expect(() => parseDocument(serializeDocument(state))).not.toThrow();
  });

  it('removes a row and a column with overrides', () => {
    let state = createDocument('Remove row');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 40,
      heightMm: 30,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: AT
    });
    const weaveId = firstWeave(state.project).id;
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId,
      patch: { kind: 'removePick', pick: 0 },
      at: AT
    });
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId,
      patch: { kind: 'removeEnd', end: 0 },
      at: AT
    });
    const weave = firstWeave(state.project);
    expect(weave.strands?.filter((s) => s.role === 'base')).toHaveLength(7);
    expect(weave.strands?.filter((s) => s.role === 'weft')).toHaveLength(5);
    expect(weave.crossingIds).toHaveLength(35);
  });

  it('adds a row with an override', () => {
    let state = createDocument('Add row');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 40,
      heightMm: 30,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: AT
    });
    const weaveId = firstWeave(state.project).id;
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId,
      patch: { kind: 'addPick', index: 0, row: 'UDUDUDUD' },
      at: AT
    });
    const weave = firstWeave(state.project);
    expect(weave.strands?.filter((s) => s.role === 'weft')).toHaveLength(7);
    expect(weave.crossingIds).toHaveLength(56);
  });

  it('keeps a hand drawn addition in the weave', () => {
    let state = createDocument('Addition');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 40,
      heightMm: 30,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: AT
    });
    const weaveId = firstWeave(state.project).id;
    state = dispatch(state, {
      type: 'weave.setOverride',
      projectId: state.project.id,
      weaveId,
      patch: {
        kind: 'addPath',
        addition: {
          id: 'hand_1',
          role: 'weft',
          wireDiameterMm: 0.8,
          path: {
            lengthMm: 10,
            elements: [
              {
                kind: 'line',
                from: { x: 0, y: 0, z: 0 },
                to: { x: 10, y: 0, z: 0 }
              }
            ]
          }
        }
      },
      at: AT
    });
    const weave = firstWeave(state.project);
    expect(weave.overrides?.additions?.map((a) => a.id)).toEqual(['hand_1']);
  });

  it('rejects an impossible parameter set', () => {
    let state = createDocument('Bad param');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      widthMm: 40,
      heightMm: 30,
      warpCount: 8,
      weftCount: 6,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: AT
    });
    const weaveId = firstWeave(state.project).id;
    expect(() =>
      dispatch(state, {
        type: 'weave.setParam',
        projectId: state.project.id,
        weaveId,
        changes: { weaveWireMm: 0 },
        at: AT
      })
    ).toThrow(/diameter/i);
  });

  it('rejects an unknown pattern', () => {
    const state = createDocument('Bad pattern');
    expect(() =>
      dispatch(state, {
        type: 'weave.generate',
        projectId: state.project.id,
        version: 2,
        widthMm: 40,
        heightMm: 30,
        warpCount: 8,
        weftCount: 6,
        wireDiameterMm: 0.8,
        pattern: 'nope' as never,
        at: AT
      })
    ).toThrow(/Unknown weave pattern/);
  });
});
