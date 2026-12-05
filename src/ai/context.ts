import type { Project } from '../domain/project';
import type { CheckFinding } from '../domain/makeability';
import type { ObjectId } from '../domain/ids';
import { isComponentObject } from '../domain/components';
import { groupMemberRefs, groupObjects } from '../domain/groups';


/**
 * E29 — what the assistant sees of the app.
 *
 * The model knows the app from the knowledge base; this is the **live** part:
 * the document as it is right now. It is a short, readable summary — the model
 * does not need the whole JSON, and the whole JSON would drown it.
 */

export interface AssistantContext {
  /** The document. */
  project: Project;
  /** The findings of the design-health pass. */
  findings: CheckFinding[];
  /** The selected entities. */
  selectedIds: ObjectId[];
  /** The active sketch. */
  activeSketchId?: ObjectId;
  /** The last commands of the log — what just happened. */
  recentCommands?: { type: string; at: string }[];
}

function listFindings(findings: CheckFinding[], limit = 12): string[] {
  if (findings.length === 0) return ['none'];
  const sorted = [...findings].sort((a, b) => {
    const order = { block: 0, warn: 1, info: 2 } as const;
    return order[a.severity] - order[b.severity];
  });
  const lines = sorted.slice(0, limit).map((finding) => {
    const measure = finding.measure !== undefined ? ` (${finding.measure.toFixed(2)} ${finding.unit ?? 'mm'})` : '';
    const expected = finding.expected !== undefined ? ` expected ${finding.expected.toFixed(2)} ${finding.unit ?? 'mm'}` : '';
    return `- [${finding.severity}] ${finding.title}: ${finding.message}${measure}${expected} [${finding.confidence}]`;
  });
  if (sorted.length > limit) lines.push(`- … and ${sorted.length - limit} more`);
  return lines;
}

/**
 * The summary of the document for the assistant.
 *
 * It is written as plain lines: the model reads it as the state of the bench.
 */
export function documentContext(ctx: AssistantContext): string {
  const { project } = ctx;
  const lines: string[] = [];

  lines.push(`Project: "${project.name}" (${project.schema})`);
  lines.push(`Units: ${project.units.length} / ${project.units.angle}`);
  lines.push(
    `Tolerances: modelling ${project.tolerances.modellingMm} mm, fabrication ${project.tolerances.fabricationMm} mm, print ${project.tolerances.printScaleMmPer100Mm} mm / 100 mm`
  );

  const sketches = project.objectIds
    .map((id) => project.objects[id])
    .filter((object) => object?.type === 'sketch');
  lines.push(`Sketches: ${sketches.length}`);
  for (const sketch of sketches) {
    if (!sketch || sketch.type !== 'sketch') continue;
    const active = sketch.id === ctx.activeSketchId ? ' (active)' : '';
    const underlay = sketch.underlay ? `, picture at ${sketch.underlay.mmPerPx} mm/px` : '';
    lines.push(`- ${sketch.id} "${sketch.name}"${active}: ${sketch.curveIds.length} path(s)${underlay}`);
  }

  const groups = groupObjects(project);
  if (groups.length > 0) {
    lines.push('Named sections:');
    for (const group of groups) {
      const members = groupMemberRefs(project, group)
        .map((member) =>
          member.kind === 'object'
            ? member.object.name
            : member.kind === 'group'
              ? member.group.name
              : member.curveId
        )
        .slice(0, 6)
        .join(', ');
      lines.push(`- ${group.id} "${group.name}": ${group.memberIds.length} member(s)${members ? ` — ${members}` : ''}`);
    }
  }

  const components = project.objectIds.map((id) => project.objects[id]).filter((object) => isComponentObject(object));
  if (components.length > 0) {
    lines.push('Parts:');
    for (const component of components.slice(0, 20)) {
      const detail =
        component.type === 'stone'
          ? `${component.widthMm} × ${component.heightMm} × ${component.depthMm} mm`
          : component.type === 'bead'
            ? `Ø${component.outerDiameterMm} mm, bore ${component.holeDiameterMm} mm`
            : component.type === 'resin'
              ? `${component.widthMm} × ${component.heightMm} × ${component.depthMm} mm`
              : `${component.findingType}, ${component.lengthMm} mm`;
      lines.push(`- ${component.id} "${component.name}" (${component.type}): ${detail}`);
    }
    if (components.length > 20) lines.push(`- … and ${components.length - 20} more`);
  }

  const jigs = Object.values(project.jigs);
  if (jigs.length > 0) {
    lines.push('Jigs:');
    for (const jig of jigs) {
      lines.push(
        `- ${jig.id} "${jig.name}": ${jig.pegIds.length} peg(s) on a ${jig.widthMm} × ${jig.heightMm} mm board, ${jig.operations.length} operation(s)`
      );
    }
  }

  lines.push(`Design health (${ctx.findings.length} finding(s)):`);
  lines.push(...listFindings(ctx.findings));

  if (ctx.selectedIds.length > 0) {
    lines.push(`Selected: ${ctx.selectedIds.join(', ')}`);
  }

  if (ctx.recentCommands && ctx.recentCommands.length > 0) {
    lines.push('Last commands:');
    for (const command of ctx.recentCommands.slice(-8)) lines.push(`- ${command.type}`);
  }

  return lines.join('\n');
}
