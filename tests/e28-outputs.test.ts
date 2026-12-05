import { describe, expect, it } from 'vitest';
import { svgJigSheet, projectJigs } from '../src/export/svg';
import { cutListHtml, cutListMarkdown, cutListRows, cutListStock } from '../src/export/cutList';
import { assemblyChecklistHtml, assemblyChecklistMarkdown, assemblySteps, checklistTools } from '../src/export/assemblyChecklist';
import { createExportManifest } from '../src/export/manifest';
import { cutListBySection } from '../src/jig/cutList';
import { createDocument, dispatch, type DocumentState } from '../src/document/store';
import type { SketchObject } from '../src/domain/objects';
import type { Project } from '../src/domain/project';

const AT = '2026-12-05T00:00:00.000Z';

/**
 * A piece with a named section, a wire path and a stone, and a smart jig v2
 * derived from it — the maker's bench state.
 */
function fixture(): DocumentState {
  let state = createDocument('E28');
  const projectId = state.project.id;
  state = dispatch(state, {
    type: 'sketch.add',
    projectId,
    sketchId: 'sk_1',
    featureId: 'feat_sk_1',
    name: 'Earring',
    at: AT
  });
  state = dispatch(state, {
    type: 'curve.add',
    projectId,
    sketchId: 'sk_1',
    curveId: 'crv_1',
    kind: 'line',
    segment: { type: 'line', start: { x: 0, y: 0 }, end: { x: 30, y: 0 } },
    at: AT
  });
  state = dispatch(state, {
    type: 'group.add',
    projectId,
    groupId: 'grp_1',
    featureId: 'feat_grp_1',
    name: 'Earring hook',
    at: AT
  });
  state = dispatch(state, {
    type: 'group.addMembers',
    projectId,
    groupId: 'grp_1',
    memberIds: ['crv_1'],
    at: AT
  });
  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_hook_1',
    spec: {
      kind: 'finding',
      name: 'Ear wire 20 g',
      position: { x: 0, y: 0 },
      findingType: 'earring-hook',
      wireDiameterMm: 0.81,
      lengthMm: 20,
      holeDiameterMm: 1.2
    },
    at: AT
  });
  state = dispatch(state, {
    type: 'component.add',
    projectId,
    componentId: 'cmp_hook_2',
    spec: {
      kind: 'finding',
      name: 'Ear wire 20 g',
      position: { x: 25, y: 0 },
      findingType: 'earring-hook',
      wireDiameterMm: 0.81,
      lengthMm: 20,
      holeDiameterMm: 1.2
    },
    at: AT
  });
  state = dispatch(state, {
    type: 'jig.generate',
    projectId,
    jigId: 'jig_1',
    featureId: 'feat_jig_1',
    sketchId: 'sk_1',
    name: 'Earring jig',
    mode: 'v2',
    wireDiameterMm: 0.8,
    at: AT
  });
  return state;
}

function projectOf(state: DocumentState): Project {
  return state.project;
}

function jigOf(project: Project) {
  const jig = project.jigs['jig_1'];
  if (!jig) throw new Error('The fixture has no jig');
  return jig;
}

describe('E28 — the 1:1 jig sheet', () => {
  it('prints the board at its real size', () => {
    const project = projectOf(fixture());
    const jig = jigOf(project);
    const svg = svgJigSheet(project);
    const board = svg.match(/<g id="board">[\s\S]*?<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/);
    expect(board).toBeTruthy();
    // The board outline is the board, in millimetres.
    expect(Number(board![3])).toBeCloseTo(jig.widthMm, 3);
    expect(Number(board![4])).toBeCloseTo(jig.heightMm, 3);
  });

  it('keeps one user unit at one millimetre', () => {
    const project = projectOf(fixture());
    const svg = svgJigSheet(project);
    const width = svg.match(/width="([\d.]+)mm"/);
    const viewBox = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    expect(width).toBeTruthy();
    expect(viewBox).toBeTruthy();
    // The sheet prints at 1:1: the physical width is the width of the viewBox.
    expect(Number(width![1])).toBeCloseTo(Number(viewBox![1]), 3);
    expect(Number(viewBox![2])).toBeCloseTo(Number(svg.match(/height="([\d.]+)mm"/)![1]), 3);
  });

  it('is never narrower than the board it prints', () => {
    const project = projectOf(fixture());
    const jig = jigOf(project);
    const svg = svgJigSheet(project);
    const pageWidth = Number(svg.match(/width="([\d.]+)mm"/)![1]);
    const board = svg.match(/<g id="board">[\s\S]*?<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)"/)!;
    const boardLeft = Number(board[1]);
    const boardWidth = Number(board[3]);
    // The whole board has to be on the page, or the print cuts it off.
    expect(boardLeft + boardWidth).toBeLessThanOrEqual(pageWidth);
    expect(boardWidth).toBeCloseTo(jig.widthMm, 3);
  });

  it('carries a verification bar of the print tolerance', () => {
    const project = projectOf(fixture());
    const svg = svgJigSheet(project);
    const bar = svg.match(/<g id="verification"[\s\S]*?<rect x="0" y="0" width="([\d.]+)"/);
    expect(bar).toBeTruthy();
    expect(Number(bar![1])).toBeCloseTo(100, 6);
    expect(svg).toContain(`tolerance ${project.tolerances.printScaleMmPer100Mm} mm / 100 mm`);
  });

  it('drills every peg of the board', () => {
    const project = projectOf(fixture());
    const jig = jigOf(project);
    const svg = svgJigSheet(project);
    const holes = [...svg.matchAll(/data-peg-id="([^"]+)"/g)].map((match) => match[1]);
    expect(holes).toHaveLength(jig.pegIds.length);
    for (const pegId of jig.pegIds) expect(holes).toContain(pegId);
  });

  it('numbers the peg map', () => {
    const project = projectOf(fixture());
    const jig = jigOf(project);
    const svg = svgJigSheet(project);
    const numbers = [...svg.matchAll(/data-peg-number="(\d+)"/g)].map((match) => Number(match[1]));
    expect(numbers).toEqual(jig.pegIds.map((_pegId, index) => index + 1));
  });

  it('prints the drill coordinates of every peg', () => {
    const project = projectOf(fixture());
    const jig = jigOf(project);
    const svg = svgJigSheet(project);
    const placements = jig.boardPlacements ?? [];
    for (const placement of placements) {
      expect(svg).toContain(placement.xMm.toFixed(1));
      expect(svg).toContain(placement.yMm.toFixed(1));
    }
  });

  it('carries the operation summary', () => {
    const project = projectOf(fixture());
    const jig = jigOf(project);
    const svg = svgJigSheet(project);
    expect(svg).toContain('operation summary');
    for (const operation of jig.operations) {
      expect(svg).toContain(operation.description.slice(0, 24));
    }
  });

  it('leaves the plain SVG export alone', async () => {
    const project = projectOf(fixture());
    const { svgDocumentForProject } = await import('../src/export/svg');
    const plain = svgDocumentForProject(project);
    expect(plain).not.toContain('id="board"');
    expect(plain).toContain('id="geometry"');
  });

  it('refuses a project without a jig', () => {
    const project = projectOf(createDocument('empty'));
    expect(() => svgJigSheet(project)).toThrow(/no jig/i);
  });

  it('lists the jigs of the project', () => {
    const project = projectOf(fixture());
    expect(projectJigs(project).map((jig) => jig.id)).toEqual(['jig_1']);
  });

  it('keeps the warnings of the board on the page', () => {
    const project = projectOf(fixture());
    const jig = jigOf(project);
    project.jigs['jig_1'] = { ...jig, warnings: ['Peg 1 is too close to peg 2'] };
    const svg = svgJigSheet(project);
    const pageHeight = Number(svg.match(/height="([\d.]+)mm"/)![1]);
    const warning = svg.match(/! Peg 1 is too close to peg 2/);
    expect(warning).toBeTruthy();
    const y = Number(svg.match(/<text x="10.000" y="([\d.]+)"[^>]*>! Peg 1/)![1]);
    // The warning has to be readable on the paper, not clipped at the edge.
    expect(y).toBeLessThan(pageHeight);
  });
});

describe('E28 — the cut list export', () => {
  it('matches the E25 cut list exactly', () => {
    const project = projectOf(fixture());
    const rows = cutListRows(project);
    const original = cutListBySection(project);
    expect(rows).toEqual(original);
  });

  it('writes one row per named section', () => {
    const project = projectOf(fixture());
    const markdown = cutListMarkdown(project);
    expect(markdown).toContain('# Cut list');
    expect(markdown).toContain('Earring hook');
    expect(markdown).toContain('| section | wire D mm | centreline mm | trim mm | cut mm | bends | parts |');
  });

  it('writes the cut length of the section', () => {
    const project = projectOf(fixture());
    const entry = cutListRows(project)[0];
    const markdown = cutListMarkdown(project);
    expect(markdown).toContain(entry.cutLengthMm.toFixed(1));
    expect(markdown).toContain(entry.centrelineLengthMm.toFixed(1));
  });

  it('recommends the stock to buy', () => {
    const project = projectOf(fixture());
    const stock = cutListStock(project);
    expect(stock.length).toBeGreaterThan(0);
    expect(cutListMarkdown(project)).toContain('## Stock to buy');
  });

  it('prints an HTML page', () => {
    const project = projectOf(fixture());
    const html = cutListHtml(project);
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<table>');
    expect(html).toContain('Earring hook');
    expect(html).toContain('@media print');
  });

  it('is not a CSV', () => {
    const project = projectOf(fixture());
    expect(cutListMarkdown(project)).not.toContain('id,requirement,status');
    expect(cutListHtml(project)).not.toContain('text/csv');
  });
});

describe('E28 — the assembly checklist', () => {
  it('follows the derived operation sequence', () => {
    const project = projectOf(fixture());
    const jig = jigOf(project);
    const steps = assemblySteps(project);
    expect(steps).toHaveLength(jig.operations.length);
    for (const operation of jig.operations) {
      expect(steps.some((step) => step.description === operation.description)).toBe(true);
    }
  });

  it('numbers the steps in order', () => {
    const project = projectOf(fixture());
    const steps = assemblySteps(project);
    expect(steps.map((step) => step.seq)).toEqual(steps.map((_step, index) => index + 1));
  });

  it('lists the tools of the work', () => {
    const project = projectOf(fixture());
    const tools = checklistTools(project);
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.map((tool) => tool.tool)).toContain('drill');
  });

  it('carries the bench steps of the piece', () => {
    const project = projectOf(fixture());
    const markdown = assemblyChecklistMarkdown(project);
    expect(markdown).toContain('# Assembly checklist');
    expect(markdown).toContain('## Steps');
    expect(markdown).toContain('## Tools');
  });

  it('prints an HTML page', () => {
    const project = projectOf(fixture());
    const html = assemblyChecklistHtml(project);
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<table>');
    expect(html).toContain('@media print');
  });

  it('tells two findings of the same kind apart', () => {
    const project = projectOf(fixture());
    // The starter document carries a pair of ear wires: the bench has to know
    // which one it is holding, so the steps name themselves.
    const markdown = assemblyChecklistMarkdown(project);
    expect(markdown).toMatch(/Ear wire 20 g \(1 of 2\)/);
    expect(markdown).toMatch(/Ear wire 20 g \(2 of 2\)/);
  });

  it('does not repeat the bench text inside the step line', () => {
    const project = projectOf(fixture());
    const steps = assemblySteps(project);
    const withBench = steps.filter((step) => step.benchDetails.length > 0);
    expect(withBench.length).toBeGreaterThan(0);
    for (const step of withBench) {
      for (const detail of step.benchDetails) {
        if (!detail.description) continue;
        // A detail that adds text must add something the step does not say.
        expect(step.description.includes(detail.description)).toBe(false);
      }
    }
  });

  it('writes the bench text of a step once, not twice', () => {
    const project = projectOf(fixture());
    const html = assemblyChecklistHtml(project);
    const occurrences = html.split('Hang the Ear wire 20 g').length - 1;
    expect(occurrences).toBe(2);
  });
});

describe('E28 — the export manifest', () => {
  it('knows the three new kinds', () => {
    const project = projectOf(fixture());
    expect(createExportManifest('jig-sheet-1to1', 'sheet.svg', project).kind).toBe('jig-sheet-1to1');
    expect(createExportManifest('cut-list', 'cut.html', project).kind).toBe('cut-list');
    expect(createExportManifest('assembly-checklist', 'check.html', project).kind).toBe('assembly-checklist');
  });

  it('registers every generated file in the document', () => {
    let state = fixture();
    const projectId = state.project.id;
    state = dispatch(state, {
      type: 'export.add',
      projectId,
      exportId: 'exp_1',
      manifest: createExportManifest('jig-sheet-1to1', 'sheet.svg', state.project),
      at: AT
    });
    state = dispatch(state, {
      type: 'export.add',
      projectId,
      exportId: 'exp_2',
      manifest: createExportManifest('cut-list', 'cut.html', state.project),
      at: AT
    });
    state = dispatch(state, {
      type: 'export.add',
      projectId,
      exportId: 'exp_3',
      manifest: createExportManifest('assembly-checklist', 'check.html', state.project),
      at: AT
    });
    expect(state.project.exportIds).toHaveLength(3);
    expect(state.project.exports['exp_1'].kind).toBe('jig-sheet-1to1');
    expect(state.project.exports['exp_2'].kind).toBe('cut-list');
    expect(state.project.exports['exp_3'].kind).toBe('assembly-checklist');
  });
});

describe('E28 — the jig board carries its drill coordinates', () => {
  it('stores the placements of the v2 generator', () => {
    const project = projectOf(fixture());
    const jig = jigOf(project);
    expect(jig.boardPlacements).toBeTruthy();
    expect(jig.boardPlacements!.length).toBe(jig.pegIds.length);
  });

  it('keeps the sketch of the piece untouched', () => {
    const project = projectOf(fixture());
    const sketch = project.objects['sk_1'] as SketchObject;
    expect(sketch.curveIds).toEqual(['crv_1']);
  });
});
