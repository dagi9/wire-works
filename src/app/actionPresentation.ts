import { parseCommandLine } from '../app/commandLine';
import type { Command } from '../document/commands';

/**
 * Human-readable presentation of an assistant action.
 *
 * The assistant keeps its internal command grammar, but the maker never has to
 * read it. Approvals and activity history show what the action does and the
 * values that matter, never the raw command line.
 */

export interface ActionPresentation {
  title: string;
  detail: string;
}

const LABELS: Record<string, string> = {
  'project.setName': 'Rename the project',
  'project.setTolerance': 'Change a tolerance',
  'project.setTolerances': 'Change tolerances',
  'project.updateSettings': 'Change the project settings',
  'parameter.add': 'Add a parameter',
  'parameter.set': 'Change a parameter',
  'parameter.remove': 'Remove a parameter',
  'relation.add': 'Add a design relation',
  'relation.remove': 'Remove a relation',
  'relation.update': 'Change a design relation',
  'sketch.add': 'Create a sketch',
  'sketch.rename': 'Rename a sketch',
  'sketch.setUnderlay': 'Change the reference image',
  'sketch.mirrorX': 'Mirror a sketch',
  'stroke.add': 'Add a freehand stroke',
  'curve.add': 'Add a wire path',
  'curve.setSegments': 'Edit wire geometry',
  'curve.split': 'Split a wire path',
  'curve.splitAtIntersections': 'Split crossing wire paths',
  'curve.remove': 'Delete a wire path',
  'curve.setWireDiameter': 'Change a wire diameter',
  'curve.transform': 'Move or turn the selection',
  'curve.array': 'Repeat the selection',
  'curve.offset': 'Offset a wire path',
  'curve.fillet': 'Round a corner',
  'curve.setVisible': 'Show or hide a wire path',
  'curves.paste': 'Paste curves',
  'component.add': 'Add a part',
  'component.remove': 'Remove a part',
  'component.setOutline': 'Change a part outline',
  'component.trace': 'Trace a silhouette',
  'component.update': 'Edit a part',
  'group.add': 'Create a named section',
  'group.addMembers': 'Add to a section',
  'group.removeMembers': 'Remove from a section',
  'group.rename': 'Rename a section',
  'group.setLocked': 'Lock or unlock a section',
  'group.setVisible': 'Show or hide a section',
  'group.delete': 'Remove a section grouping',
  'group.transform': 'Move or turn a section',
  'group.paste': 'Paste a section',
  'library.add': 'Save a library entry',
  'library.remove': 'Remove a library entry',
  'recipe.insert': 'Insert a technique',
  'material.batch.add': 'Record a material batch',
  'calibration.add': 'Record a calibration set',
  'calibration.measurement.add': 'Record a measurement',
  'calibration.measurement.setValidity': 'Change measurement validity',
  'fixture.add': 'Record a fixture',
  'physicalTest.specimen.add': 'Record a physical specimen',
  'physicalTest.result.record': 'Record a physical result',
  'feature.setReleaseLabel': 'Set the release label',
  'jig.generate': 'Generate a jig',
  'product.generate': 'Generate a piece',
  'strand.add': 'Create a strand',
  'strand.fromSelection': 'Create a strand from the selection',
  'svg.import': 'Import an SVG sketch',
  'weave.convert': 'Convert curves into a weave',
  'weave.createBaseSketch': 'Create the weave base sketch',
  'weave.resetBaseSketch': 'Reset the weave base sketch',
  'weave.generate': 'Create a weave',
  'weave.remove': 'Remove a weave',
  'weave.resolve': 'Rebuild a weave',
  'weave.setMaterialBatch': 'Assign a material batch',
  'weave.setOverride': 'Edit weave geometry by hand',
  'weave.setParam': 'Change a weave value',
  'weave.setPlacement': 'Move a woven panel',
  'weave.setSketchWarp': 'Adjust the woven shape',
  'export.add': 'Record an export'
};

export function humanReadableCommandReference(): string {
  const actions = Object.values(LABELS).map(
    (label) => `- ${label} — Applies the “${label}” action to the current project.`
  );
  return ['Available app actions:', ...actions].join('\n');
}

const RELATION_LABELS: Record<string, string> = {
  wrapAround: 'Wrap',
  tangentTo: 'Tangent',
  concentricTo: 'Concentric',
  symmetricTo: 'Mirror',
  offsetFrom: 'Offset',
  lengthEquals: 'Equal length'
};

function titleFor(command: Command): string {
  if (command.type === 'relation.add') {
    const relationLabel = RELATION_LABELS[command.relation.type] ?? 'Design relation';
    return `${relationLabel} relation`;
  }
  if (command.type === 'component.add') return `Add ${command.spec.kind}`;
  return LABELS[command.type] ?? 'Apply an app change';
}

function detailFor(command: Command): string {
  const parts: string[] = [];
  const push = (text: string) => { if (text.trim()) parts.push(text); };
  const name = (command as { name?: string }).name;
  if (typeof name === 'string') push(name);
  if (command.type === 'parameter.set' || command.type === 'parameter.add') push(String(command.expression));
  if (command.type === 'product.generate' && command.params) {
    push(Object.entries(command.params).map(([key, value]) => `${key} ${value}`).join(', '));
    if (command.jig) push('with jig');
  }
  if (command.type === 'component.add' && command.spec) {
    const spec = command.spec as Record<string, unknown>;
    const dimensions = ['widthMm', 'heightMm', 'depthMm', 'outerDiameterMm', 'holeDiameterMm', 'lengthMm', 'findingType', 'material']
      .filter((key) => spec[key] !== undefined)
      .map((key) => `${key} ${String(spec[key])}`);
    if (dimensions.length > 0) push(dimensions.join(', '));
  }
  if (command.type === 'curve.setWireDiameter' && command.diameterMm !== undefined) push(`wire ${command.diameterMm} mm`);
  if (command.type === 'feature.setReleaseLabel') push(command.label);
  if (command.type === 'jig.generate') push(command.mode === 'v2' ? 'smart jig' : 'sampled jig');
  if (parts.length === 0) return 'The assistant asked to change the project.';
  return parts.join(' · ');
}

/** Turn a command line into the text the maker sees. */
export function presentCommandLine(input: string): ActionPresentation {
  const parsed = parseCommandLine(input);
  if (!parsed.ok || !parsed.command) {
    return { title: 'Assistant action', detail: 'The assistant requested an action koko does not recognise. Nothing ran.' };
  }
  const command = parsed.command as Command;
  return { title: titleFor(command), detail: detailFor(command) };
}

/** The plain-language status of one dispatched action. */
export function commandStatus(command: Command, ok: boolean, message?: string): string {
  const title = titleFor(command);
  return ok ? `${title} — done` : `Could not ${title.toLowerCase()}: ${message ?? 'the app refused it'}`;
}
