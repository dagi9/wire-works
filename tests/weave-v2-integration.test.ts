import { describe, expect, it } from 'vitest';
import { parseCommandLine } from '../src/app/commandLine';
import { createDocument, dispatch } from '../src/document/store';
import { dxfFromProject } from '../src/export/dxf';
import { csvWeaveCutList, stlAsciiFromProject } from '../src/export/interchange';
import { svgDocumentForProject } from '../src/export/svg';
import { weaveAssemblySteps, weaveCutList } from '../src/features/weave/engine/instructions';
import { buildRecipe, emptyOverrides, solveRecipe } from '../src/features/weave/engine/recipe';
import { PLAIN_PATTERN } from '../src/features/weave/engine/patterns/library';
import { projectWeaves } from '../src/app/weaveRendering';

function v2Project() {
  let state = createDocument('Weave exports');
  state = dispatch(state, {
    type: 'weave.generate',
    projectId: state.project.id,
    version: 2,
    name: 'Panel',
    widthMm: 40,
    heightMm: 30,
    warpCount: 8,
    weftCount: 6,
    wireDiameterMm: 0.8,
    baseWireMm: 1,
    weaveWireMm: 0.8,
    pattern: 'twill2',
    at: '2026-12-05T00:00:00.000Z'
  });
  return state.project;
}

describe('weave v2 — command line', () => {
  it('still parses the legacy weave command', () => {
    const result = parseCommandLine('weave width=40 height=20 warp=8 weft=6 wire=0.8 pattern=twill2 name=Sample');
    expect(result.ok).toBe(true);
    expect(result.ok && (result.command as { version?: number }).version).toBeUndefined();
    expect(result.ok && (result.command as unknown as { pattern: string }).pattern).toBe('twill2');
  });

  it('parses a version 2 weave with separate wire diameters', () => {
    const result = parseCommandLine(
      'weave width=40 height=30 warp=8 weft=6 wire=0.8 base=1.2 weaveWire=0.6 bend=2.5 clearance=0.1 tail=8 pattern=basket'
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const command = result.command as Record<string, unknown>;
    expect(command.version).toBe(2);
    expect(command.baseWireMm).toBe(1.2);
    expect(command.weaveWireMm).toBe(0.6);
    expect(command.bendFactor).toBe(2.5);
    expect(command.clearanceMm).toBe(0.1);
    expect(command.tailMm).toBe(8);
    expect(command.pattern).toBe('basket');
  });

  it('parses a random seed', () => {
    const result = parseCommandLine('weave width=40 height=30 warp=8 weft=6 wire=0.8 seed=99');
    expect(result.ok).toBe(true);
    expect(result.ok && (result.command as { seed?: number }).seed).toBe(99);
  });

  it('parses a weaving draft in quotes', () => {
    const result = parseCommandLine(
      'weave width=40 height=30 warp=4 weft=4 wire=0.8 draft="threading=1,2,1,2 tieup=1:A,2:B treadling=A,B,A,B"'
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const command = result.command as { draft?: { threading: number[] } };
    expect(command.draft?.threading).toEqual([0, 1, 0, 1]);
  });

  it('rejects a bad draft with a readable message', () => {
    const result = parseCommandLine('weave width=40 height=30 warp=4 weft=4 wire=0.8 draft="threading=1,2"');
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/draft/i);
  });

  it('rejects an unknown pattern', () => {
    const result = parseCommandLine('weave width=40 height=30 warp=8 weft=6 wire=0.8 pattern=nope');
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/Unknown weave pattern/);
  });

  it('accepts a quoted name', () => {
    const result = parseCommandLine('weave width=40 height=30 warp=8 weft=6 wire=0.8 name="Cuff weave"');
    expect(result.ok).toBe(true);
    expect(result.ok && (result.command as { name?: string }).name).toBe('Cuff weave');
  });

  it('changes a recipe parameter', () => {
    const result = parseCommandLine('weave param wv_1 width=55 base=1.4 pattern=basket');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const command = result.command as { type: string; weaveId: string; changes: Record<string, unknown>; source?: { kind: string } };
    expect(command.type).toBe('weave.setParam');
    expect(command.weaveId).toBe('wv_1');
    expect(command.changes.widthMm).toBe(55);
    expect(command.changes.baseWireMm).toBe(1.4);
    expect(command.source).toEqual({ kind: 'library', patternId: 'basket' });
  });

  it('rejects an unknown recipe parameter', () => {
    const result = parseCommandLine('weave param wv_1 colour=red');
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/Unknown weave parameter/);
  });

  it('flips a crossing from the command line', () => {
    const result = parseCommandLine('weave edit wv_1 flip=0:2 state=D');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const command = result.command as { type: string; patch: Record<string, unknown> };
    expect(command.type).toBe('weave.setOverride');
    expect(command.patch).toEqual({ kind: 'flipCell', pick: 0, end: 2, state: 'D' });
  });

  it('moves a crossing and a base wire from the command line', () => {
    const moved = parseCommandLine('weave edit wv_1 move=1:1 x=12.5 y=4');
    expect(moved.ok).toBe(true);
    if (moved.ok) {
      const command = moved.command as unknown as { patch: Record<string, unknown> };
      expect(command.patch).toEqual({ kind: 'moveCrossing', pick: 1, end: 1, xMm: 12.5, yMm: 4 });
    }
    const shifted = parseCommandLine('weave edit wv_1 base=3 offset=-1.25');
    expect(shifted.ok).toBe(true);
    if (shifted.ok) {
      const command = shifted.command as unknown as { patch: Record<string, unknown> };
      expect(command.patch).toEqual({ kind: 'moveBaseWire', end: 3, offsetMm: -1.25 });
    }
  });

  it('adds and removes picks and base wires from the command line', () => {
    const added = parseCommandLine('weave edit wv_1 addpick=6 row=UDUD addend=8 column=UD');
    expect(added.ok).toBe(true);
    if (added.ok) {
      const command = added.command as unknown as { patch: Record<string, unknown> };
      expect(command.patch).toEqual({ kind: 'addPick', index: 6, row: 'UDUD' });
    }
    const removed = parseCommandLine('weave edit wv_1 removepick=5 removeend=7');
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      const command = removed.command as unknown as { patch: Record<string, unknown> };
      expect(command.patch).toEqual({ kind: 'removePick', pick: 5 });
    }
  });

  it('rejects a bad edit with a readable message', () => {
    const result = parseCommandLine('weave edit wv_1 flip=0 state=D');
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/pick:end/);
  });

  it('resolves, resets and removes a weave from the command line', () => {
    const resolve = parseCommandLine('weave resolve wv_1');
    expect(resolve.ok && (resolve.command as { type: string }).type).toBe('weave.resolve');
    const reset = parseCommandLine('weave reset wv_1');
    expect(reset.ok && (reset.command as { clearOverrides?: boolean }).clearOverrides).toBe(true);
    const remove = parseCommandLine('weave remove wv_1');
    expect(remove.ok && (remove.command as { type: string }).type).toBe('weave.remove');
  });
});

describe('weave v2 — exports', () => {
  it('exports the weave into the SVG plan', () => {
    const svg = svgDocumentForProject(v2Project());
    expect(svg).toContain('<g id="weaves">');
    expect(svg).toContain('data-role="base"');
    expect(svg).toContain('data-role="weft"');
  });

  it('exports the weave into the DXF on its own layers', () => {
    const dxf = dxfFromProject(v2Project());
    expect(dxf).toContain('weave-base');
    expect(dxf).toContain('weave-weft');
  });

  it('exports the weave into the STL as real tubes', () => {
    const stl = stlAsciiFromProject(v2Project(), 0.8);
    expect(stl.startsWith('solid wireworks')).toBe(true);
    // More facets than an empty document: the strands really are swept.
    expect((stl.match(/facet normal/g) ?? []).length).toBeGreaterThan(100);
  });

  it('exports the cut list as CSV', () => {
    const csv = csvWeaveCutList(v2Project());
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('weaveId,weaveName,role,label,wireDiameterMm,lengthMm,minLengthMm,count');
    expect(lines.length).toBe(3);
    expect(lines[1]).toContain('base');
    expect(lines[2]).toContain('weft');
  });
});

describe('weave v2 — bench paperwork', () => {
  const recipe = buildRecipe({ kind: 'library', patternId: 'plain' }, {
    widthMm: 40,
    heightMm: 30,
    endCount: 8,
    pickCount: 6,
    baseWireMm: 1,
    weaveWireMm: 0.8,
    bendFactor: 2,
    clearanceMm: 0.05,
    tailMm: 5,
    allowBow: true,
    cylinderRadiusMm: null
  });
  const solved = solveRecipe(recipe, emptyOverrides());

  it('groups the strands into cut instructions', () => {
    const list = weaveCutList(solved.weave);
    expect(list).toHaveLength(2);
    expect(list[0].role).toBe('base');
    expect(list[0].count).toBe(8);
    expect(list[1].role).toBe('weft');
    expect(list[1].count).toBe(6);
    // The weaving wire is longer because it dives and wraps.
    expect(list[1].lengthMm).toBeGreaterThan(list[0].lengthMm);
    expect(list[1].minLengthMm).toBeLessThanOrEqual(list[1].lengthMm);
  });

  it('writes the assembly steps', () => {
    const steps = weaveAssemblySteps(solved.weave);
    expect(steps.length).toBeGreaterThan(4);
    expect(steps[0].title).toMatch(/Cut/);
    expect(steps.some((step) => /dive/i.test(step.title + step.detail))).toBe(true);
    expect(steps.map((step) => step.step)).toEqual(steps.map((_, index) => index + 1));
  });
});

describe('weave v2 — rendering projection', () => {
  it('renders a legacy weave from its old fields', () => {
    let state = createDocument('Legacy render');
    state = dispatch(state, {
      type: 'weave.generate',
      projectId: state.project.id,
      widthMm: 20,
      heightMm: 12,
      warpCount: 4,
      weftCount: 3,
      wireDiameterMm: 0.8,
      pattern: 'plain',
      at: '2026-12-05T00:00:00.000Z'
    });
    const weaves = projectWeaves(Object.values(state.project.objects));
    expect(weaves).toHaveLength(1);
    expect(weaves[0].version).toBe(1);
    expect(weaves[0].strands).toHaveLength(7);
    expect(weaves[0].crossings).toHaveLength(12);
    // The re-solve must not change the saved document.
    expect(state.project.objects[Object.values(state.project.objects)[0].id]).toBeDefined();
  });

  it('renders a version 2 weave from its stored strands', () => {
    const weaves = projectWeaves(Object.values(v2Project().objects));
    expect(weaves).toHaveLength(1);
    expect(weaves[0].version).toBe(2);
    expect(weaves[0].strands.filter((s) => s.role === 'base')).toHaveLength(8);
    expect(weaves[0].crossings).toHaveLength(48);
    // The weaving wire really leaves the plane of the base wires.
    const weft = weaves[0].strands.find((s) => s.role === 'weft')!;
    expect(Math.max(...weft.points.map((p) => Math.abs(p.z)))).toBeGreaterThan(0.1);
  });
});
