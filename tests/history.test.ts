import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, rebuildDocument, serializeDocument, parseDocument } from '../src/document/store';

describe('undo/redo style rebuild', () => {
  it('rebuilds document state from a base and command subset', () => {
    let state = createDocument('History test');
    const base = state.project;
    const id = base.id;
    state = dispatch(state, { type: 'project.setName', projectId: id, name: 'A', at: '2026-12-03T00:00:00.000Z' });
    state = dispatch(state, { type: 'parameter.add', projectId: id, parameterId: 'par_x', name: 'x', expression: '1', at: '2026-12-03T00:00:01.000Z' });

    const undone = rebuildDocument(base, state.commands.slice(0, 1));
    expect(undone.project.name).toBe('A');
    expect(undone.project.parameters).toEqual({});

    const redone = rebuildDocument(base, state.commands);
    expect(redone.project.name).toBe('A');
    expect(redone.project.parameters.par_x?.expression).toBe('1');

    const reparsed = parseDocument(serializeDocument(redone));
    expect(reparsed.project).toEqual(redone.project);
  });
});
