import { describe, expect, it } from 'vitest';
import { createDocument, dispatch, parseDocument, serializeDocument } from '../src/document/store';
import { DEFAULT_TOLERANCES } from '../src/domain/tolerance';
import { PROJECT_SCHEMA } from '../src/domain/project';

describe('command-based document baseline', () => {
  it('creates a versioned mm/degree project with stable ids', () => {
    const state = createDocument('E0 baseline');
    expect(state.project.schema).toBe(PROJECT_SCHEMA);
    expect(state.project.units).toEqual({ length: 'mm', angle: 'degree' });
    expect(state.project.id).toMatch(/^prj_/);
    expect(state.project.tolerances).toEqual(DEFAULT_TOLERANCES);
  });

  it('dispatches serialisable commands and rejects duplicate parameter names', () => {
    let state = createDocument('E0 baseline');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'parameter.add',
      projectId,
      parameterId: 'par_fingerSize',
      name: 'fingerSize',
      expression: '17.5',
      at: '2026-12-03T00:00:00.000Z'
    });
    expect(Object.keys(state.project.parameters)).toEqual(['par_fingerSize']);
    expect(() =>
      dispatch(state, {
        type: 'parameter.add',
        projectId,
        name: 'fingerSize',
        expression: '18',
        at: '2026-12-03T00:00:01.000Z'
      })
    ).toThrow(/Parameter name already exists/);
  });

  it('serializes, parses and deterministically replays commands', () => {
    let state = createDocument('E0 baseline');
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'project.setName',
      projectId,
      name: 'Earring proof',
      at: '2026-12-03T00:00:00.000Z'
    });
    state = dispatch(state, {
      type: 'parameter.add',
      projectId,
      parameterId: 'par_wireDiameter',
      name: 'wireDiameter',
      expression: '0.8',
      at: '2026-12-03T00:00:01.000Z'
    });

    const json = serializeDocument(state);
    const restored = parseDocument(json);
    expect(restored.project.name).toBe('Earring proof');
    expect(restored.project.parameters.par_wireDiameter?.expression).toBe('0.8');
    expect(restored.commands.map((c) => c.seq)).toEqual([1, 2]);
    expect(restored.project.modifiedAt).toBe('2026-12-03T00:00:01.000Z');
  });

  it('rejects unsupported schemas', () => {
    const state = createDocument();
    const bad = JSON.parse(serializeDocument(state));
    bad.project.schema = 'wireworks.project/9.9';
    expect(() => parseDocument(JSON.stringify(bad))).toThrow(/Unsupported project schema/);
  });
});
