import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import React from 'react';
import { AUTOSAVE_KEY, AutosaveController } from '../src/document/autosave';
import { createDocument, dispatch, parseDocument, serializeDocument, type DocumentState } from '../src/document/store';
import { PROJECT_SCHEMA } from '../src/domain/project';
import type { GroupObject } from '../src/domain/objects';
import { collectClipboardCurves, findCurveOwner } from '../src/app/clipboard';
import { StrandDialog } from '../src/app/dialogs/ProjectDialogs';
import { useAppStore } from '../src/app/store';
import { cutListBySection } from '../src/jig/cutList';
import { generateJigV2 } from '../src/jig/jigGenerator';
import { dxfFromProject } from '../src/export/dxf';
import { stlAsciiFromProject } from '../src/export/interchange';
import { stepBytes } from '../src/export/step';
import { svgDocumentForProject } from '../src/export/svg';
import type { ShapeOutline } from '../src/features/weave/engine/geometry/outline';

const AT = '2026-12-15T00:00:00.000Z';

const LEGACY_CIRCLE: ShapeOutline = {
  segments: [{ kind: 'arc', center: { x: 0, y: 0 }, radiusMm: 20, startAngleRad: 0, sweepAngleRad: Math.PI * 2 }]
};

const RECTANGLE_40X30: ShapeOutline = {
  segments: [
    { kind: 'line', from: { x: -20, y: -15 }, to: { x: 20, y: -15 } },
    { kind: 'line', from: { x: 20, y: -15 }, to: { x: 20, y: 15 } },
    { kind: 'line', from: { x: 20, y: 15 }, to: { x: -20, y: 15 } },
    { kind: 'line', from: { x: -20, y: 15 }, to: { x: -20, y: -15 } }
  ]
};

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

function squareDocument(name = 'Compatibility project'): DocumentState {
  let state = createDocument(name);
  state = dispatch(state, {
    type: 'sketch.add',
    projectId: state.project.id,
    sketchId: 'sk_source',
    featureId: 'feat_sk_source',
    name: 'Square source',
    at: AT
  });
  const points = [
    { x: 0, y: 0 },
    { x: 30, y: 0 },
    { x: 30, y: 30 },
    { x: 0, y: 30 }
  ];
  points.forEach((point, index) => {
    const next = points[(index + 1) % points.length];
    state = dispatch(state, {
      type: 'curve.add',
      projectId: state.project.id,
      sketchId: 'sk_source',
      curveId: `crv_${index + 1}`,
      kind: 'line',
      closed: false,
      segment: { type: 'line', start: point, end: next },
      at: AT
    });
  });
  return state;
}

function convertedDocument(): DocumentState {
  const state = squareDocument();
  return dispatch(state, {
    type: 'weave.convert',
    projectId: state.project.id,
    sourceSketchId: 'sk_source',
    curveIds: ['crv_1', 'crv_2', 'crv_3', 'crv_4'],
    weaveId: 'wv_compat',
    featureId: 'feat_wv_compat',
    sketchId: 'wsk_master',
    name: 'Compatibility weave',
    warpCount: 3,
    weftCount: 3,
    wireDiameterMm: 0.8,
    pattern: 'plain',
    at: AT
  });
}

function install(state: DocumentState, selectedCurveIds: string[] = []): void {
  act(() => {
    useAppStore.setState({
      base: state.project,
      doc: state,
      future: [],
      selectedCurveIds,
      activeSketchId: undefined,
      status: 'Ready'
    });
  });
}

afterEach(() => {
  cleanup();
});

describe('M1 — legacy project and autosave compatibility', () => {
  it('loads a project without the newer relation and library records unchanged', () => {
    const legacy = createDocument('Legacy project');
    const serialized = JSON.parse(serializeDocument(legacy)) as Record<string, any>;
    delete serialized.project.relations;
    delete serialized.project.library;

    const loaded = parseDocument(JSON.stringify(serialized));
    expect(loaded.project.name).toBe('Legacy project');
    expect(loaded.project.schema).toBe(PROJECT_SCHEMA);
    expect(loaded.project.relations).toEqual({});
    expect(loaded.project.library).toEqual({});
    expect(loaded.commands).toEqual([]);
  });

  it('round-trips the existing autosave key and an old command log', () => {
    let state = createDocument('Autosaved project');
    state = dispatch(state, {
      type: 'project.setName',
      projectId: state.project.id,
      name: 'Autosaved project renamed',
      at: AT
    });
    const storage = new MemoryStorage();
    const controller = new AutosaveController(storage);
    controller.flush(state);

    expect(storage.getItem(AUTOSAVE_KEY)).toBeTruthy();
    const loaded = controller.load();
    expect(loaded?.project.name).toBe('Autosaved project renamed');
    expect(loaded?.commands).toEqual(state.commands);
  });
});

describe('M1 — A5 command replay', () => {
  it('replays project.updateSettings and relation.update deterministically', () => {
    let state = createDocument('A5 settings');
    state = dispatch(state, {
      type: 'sketch.add',
      projectId: state.project.id,
      sketchId: 'sk_a5',
      featureId: 'feat_sk_a5',
      name: 'A5 sketch',
      at: AT
    });
    state = dispatch(state, {
      type: 'curve.add',
      projectId: state.project.id,
      sketchId: 'sk_a5',
      curveId: 'crv_a5_1',
      kind: 'line',
      closed: false,
      segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 20, y: 0 } },
      at: AT
    });
    state = dispatch(state, {
      type: 'curve.add',
      projectId: state.project.id,
      sketchId: 'sk_a5',
      curveId: 'crv_a5_2',
      kind: 'line',
      closed: false,
      segment: { type: 'line', start: { x: 0, y: 5 }, end: { x: 20, y: 5 } },
      at: AT
    });
    state = dispatch(state, {
      type: 'relation.add',
      projectId: state.project.id,
      relationId: 'rel_a5',
      relation: {
        type: 'offsetFrom',
        driver: { kind: 'curve', id: 'crv_a5_1', sketchId: 'sk_a5' },
        target: { kind: 'curve', id: 'crv_a5_2', sketchId: 'sk_a5' },
        distanceMm: 1
      },
      at: AT
    });
    state = dispatch(state, {
      type: 'relation.update',
      projectId: state.project.id,
      relationId: 'rel_a5',
      changes: { distanceMm: 2.5 },
      at: AT
    });
    state = dispatch(state, {
      type: 'project.updateSettings',
      projectId: state.project.id,
      name: 'A5 renamed project',
      tolerances: { modellingMm: 0.02, fabricationMm: 0.25, printScaleMmPer100Mm: 0.2 },
      at: AT
    });

    const loaded = parseDocument(serializeDocument(state));
    expect(loaded.project.name).toBe('A5 renamed project');
    expect(loaded.project.tolerances.modellingMm).toBe(0.02);
    expect(loaded.project.relations.rel_a5).toMatchObject({ distanceMm: 2.5 });
    expect(loaded.commands.map((entry) => entry.command.type)).toContain('relation.update');
    expect(loaded.commands.map((entry) => entry.command.type)).toContain('project.updateSettings');
    expect(loaded.project).toEqual(state.project);
  });
});

describe('M1 — A1/A4 embedded weave compatibility', () => {
  it('replays the four accepted weave commands and round-trips their optional fields', () => {
    let state = convertedDocument();
    state = dispatch(state, {
      type: 'weave.setSketchWarp',
      projectId: state.project.id,
      weaveId: 'wv_compat',
      warp: [{ id: 'warp_1', enabled: true, kind: 'arc', horizontal: 0.2, vertical: 0 }],
      at: AT
    });
    state = dispatch(state, {
      type: 'weave.createBaseSketch',
      projectId: state.project.id,
      weaveId: 'wv_compat',
      baseKey: 'base:0',
      sketchId: 'wsk_base_0',
      at: AT
    });
    state = dispatch(state, {
      type: 'weave.resetBaseSketch',
      projectId: state.project.id,
      weaveId: 'wv_compat',
      baseKey: 'base:0',
      at: AT
    });

    const weaveTypes = state.commands
      .map((entry) => entry.command.type)
      .filter((type) => type.startsWith('weave.'));
    expect(weaveTypes).toEqual([
      'weave.convert',
      'weave.setSketchWarp',
      'weave.createBaseSketch',
      'weave.resetBaseSketch'
    ]);

    const loaded = parseDocument(serializeDocument(state));
    const weave = loaded.project.objects.wv_compat;
    expect(weave).toMatchObject({
      type: 'weave',
      sketchContents: {
        version: 1,
        master: { sketchId: 'wsk_master', warp: [{ id: 'warp_1', kind: 'arc', horizontal: 0.2 }] },
        baseWires: {}
      },
      recipe: { params: { shapeSemanticsVersion: 2 } }
    });
    expect(loaded.project.objects.wsk_master).toMatchObject({
      type: 'sketch',
      weaveOwner: { weaveId: 'wv_compat', target: 'master' }
    });
    expect(loaded.project).toEqual(state.project);
  });

  it('deletes the master and captured base sketches when the weave is deleted', () => {
    let state = convertedDocument();
    state = dispatch(state, {
      type: 'weave.createBaseSketch',
      projectId: state.project.id,
      weaveId: 'wv_compat',
      baseKey: 'base:0',
      sketchId: 'wsk_base_owned',
      at: AT
    });

    expect(state.project.objects.wsk_master).toMatchObject({ weaveOwner: { target: 'master' } });
    expect(state.project.objects.wsk_base_owned).toMatchObject({ weaveOwner: { target: 'base', baseKey: 'base:0' } });

    state = dispatch(state, {
      type: 'weave.remove',
      projectId: state.project.id,
      weaveId: 'wv_compat',
      at: AT
    });

    expect(state.project.objects.wv_compat).toBeUndefined();
    expect(state.project.objects.wsk_master).toBeUndefined();
    expect(state.project.objects.wsk_base_owned).toBeUndefined();
  });

  it('excludes embedded source sketches from clipboard, cut list, jig, exports and the object tree', () => {
    const state = convertedDocument();
    const project = state.project;
    const embeddedCurveIds = project.objects.wsk_master.type === 'sketch'
      ? project.objects.wsk_master.curveIds
      : [];

    expect(project.objectIds).not.toContain('wsk_master');
    expect(project.objectIds).toContain('wv_compat');
    expect(collectClipboardCurves(project, embeddedCurveIds)).toEqual([]);
    expect(findCurveOwner(project, embeddedCurveIds[0])).toBeNull();

    const embeddedGroup: GroupObject = {
      type: 'group',
      id: 'grp_embedded_only',
      name: 'Embedded only',
      memberIds: embeddedCurveIds,
      childGroupIds: [],
      confidence: 'Preview'
    };
    const projectWithEmbeddedReference = {
      ...project,
      objectIds: [...project.objectIds, embeddedGroup.id],
      objects: { ...project.objects, [embeddedGroup.id]: embeddedGroup }
    };

    expect(cutListBySection(projectWithEmbeddedReference)).toEqual([]);
    const jig = generateJigV2(projectWithEmbeddedReference, 'jig_compat');
    expect(jig.pegs.some((peg) => embeddedCurveIds.includes(peg.sourceCurveId ?? ''))).toBe(false);

    const svg = svgDocumentForProject(projectWithEmbeddedReference);
    const dxf = dxfFromProject(projectWithEmbeddedReference);
    const step = stepBytes(projectWithEmbeddedReference);
    const stl = stlAsciiFromProject(projectWithEmbeddedReference, 0.8);
    for (const output of [svg, dxf, step, stl]) {
      expect(output).not.toContain('master sketch');
      expect(output).not.toContain('wsk_master');
    }

    install(state, embeddedCurveIds);
    render(<StrandDialog onClose={() => undefined} selection />);
    const before = useAppStore.getState().doc.commands.length;
    fireEvent.click(screen.getByRole('button', { name: 'Make strand' }));
    expect(useAppStore.getState().doc.commands).toHaveLength(before);
  });
});

describe('M1 — legacy weave replay after the fill-mode change', () => {
  it('replays a legacy weave.convert envelope without layout as the pre-M5 outline', () => {
    let state = squareDocument();
    state = dispatch(state, {
      type: 'weave.convert',
      projectId: state.project.id,
      sourceSketchId: 'sk_source',
      curveIds: ['crv_1', 'crv_2', 'crv_3', 'crv_4'],
      weaveId: 'wv_legacy_convert',
      featureId: 'feat_legacy_convert',
      sketchId: 'wsk_legacy_convert',
      name: 'Legacy converted',
      warpCount: 3,
      weftCount: 3,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: '2026-12-16T00:00:00.000Z'
    });
    const weave = state.project.objects.wv_legacy_convert;
    expect(weave.type).toBe('weave');
    if (weave.type !== 'weave') return;
    // Pre-M5 convert kept v2 semantics but had no layout key and solved the
    // outline, not a fill.
    expect(weave.recipe?.params.shapeSemanticsVersion).toBe(2);
    expect(weave.recipe?.params.layout).toBeUndefined();
    expect(weave.recipe?.params.endCount).toBe(3);
    expect(weave.recipe?.params.pickCount).toBe(3);
    expect((weave.strands ?? []).filter((strand) => strand.role === 'base')).toHaveLength(3);
    expect((weave.strands ?? []).filter((strand) => strand.role === 'weft')).toHaveLength(3);
    expect(Object.keys(weave.crossings ?? {})).toHaveLength(9);

    const loaded = parseDocument(serializeDocument(state));
    expect(loaded.project).toEqual(state.project);
    expect(loaded.commands).toEqual(state.commands);
  });

  it('replays a legacy shape generate envelope without layout as the pre-M5 outline v1', () => {
    let state = createDocument('Legacy shape replay');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      technique: 'shape',
      weaveId: 'wv_legacy_shape',
      featureId: 'feat_legacy_shape',
      name: 'Legacy shape',
      widthMm: 40,
      heightMm: 30,
      warpCount: 3,
      weftCount: 12,
      wireDiameterMm: 1,
      baseWireMm: 1,
      weaveWireMm: 0.8,
      nestStepMm: 2,
      pattern: 'twill2',
      outline: LEGACY_CIRCLE,
      at: '2026-12-16T00:00:00.000Z'
    });
    const weave = state.project.objects.wv_legacy_shape;
    expect(weave.type).toBe('weave');
    if (weave.type !== 'weave') return;
    // The pre-M5 generate shape had neither a layout key nor v2 semantics.
    expect(weave.recipe?.params.layout).toBeUndefined();
    expect(weave.recipe?.params.shapeSemanticsVersion).toBeUndefined();
    expect(weave.warpCount).toBe(3);
    expect(weave.weftCount).toBe(12);
    expect(weave.recipe?.params.endCount).toBe(3);
    expect(weave.recipe?.params.pickCount).toBe(12);
    expect(weave.strands).toHaveLength(15);
    expect(Object.keys(weave.crossings ?? {})).toHaveLength(36);

    const loaded = parseDocument(serializeDocument(state));
    expect(loaded.project).toEqual(state.project);
    expect(loaded.commands).toEqual(state.commands);
  });

  it('replays a new-format fill command with explicit layout and derived counts', () => {
    let state = createDocument('New format fill replay');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      version: 2,
      technique: 'shape',
      weaveId: 'wv_new_fill',
      featureId: 'feat_new_fill',
      name: 'New fill',
      widthMm: 40,
      heightMm: 30,
      warpCount: 5_000_000,
      weftCount: 20,
      wireDiameterMm: 1.2,
      baseWireMm: 1.2,
      weaveWireMm: 1.2,
      nestStepMm: 2,
      pattern: 'twill2',
      layout: 'fill',
      shapeMode: 'threading',
      outline: RECTANGLE_40X30,
      at: '2026-12-16T00:00:00.000Z'
    });
    const weave = state.project.objects.wv_new_fill;
    expect(weave.type).toBe('weave');
    if (weave.type !== 'weave') return;
    expect(weave.recipe?.params.layout).toBe('fill');
    expect(weave.recipe?.params.shapeSemanticsVersion).toBe(2);
    expect(weave.recipe?.params.endCount).toBe(15);
    expect(weave.recipe?.params.pickCount).toBe(20);
    expect(weave.warpCount).toBe(15);
    expect(weave.weftCount).toBe(20);
    expect(weave.strands).toHaveLength(35);

    const loaded = parseDocument(serializeDocument(state));
    expect(loaded.project).toEqual(state.project);
    expect(loaded.commands).toEqual(state.commands);
  });
});
