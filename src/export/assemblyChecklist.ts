import type { Project } from '../domain/project';
import type { BenchStep, JigBoard, JigOperation, JigTool } from '../domain/objects';

/**
 * E28 — the printable assembly checklist.
 *
 * The maker works through the piece on the bench. The checklist is the order
 * of that work: the derived operation sequence of every jig, with the bench
 * work merged in where it belongs, and the tools the maker needs to have on
 * the table.
 *
 * The order is **not** written here — it comes from the operation sequence
 * the jig generator derived (E25), so the checklist and the jig can never
 * disagree.
 */

export interface AssemblyChecklistOptions {
  /** The title of the document. */
  title?: string;
  /** The date line of the document. */
  date?: string;
}

/** The tools of a jig, in the order the maker reaches for them. */
const TOOL_NAMES: Record<JigTool, string> = {
  drill: 'drill + the bits of the peg schedule',
  saw: 'saw',
  hammer: 'hammer',
  pliers: 'pliers',
  'hand-form': 'your hands (and round-nose pliers)',
  mandrel: 'mandrel + the posts',
  solder: 'soldering iron + solder',
  'loop-closers': 'loop closers',
  'flush-cutter': 'flush cutter',
  'pin-vise': 'pin vise'
};

/** The jigs of a project, in a stable order. */
export function checklistJigs(project: Project): JigBoard[] {
  return Object.values(project.jigs);
}

/** One line of the checklist. */
export interface ChecklistStep {
  /** The number of the step in the whole checklist. */
  seq: number;
  /** The jig the step belongs to. */
  jigName: string;
  /** What the maker does. */
  description: string;
  /** The tool the step needs. */
  tool: JigTool;
  /** The name of the tool. */
  toolName: string;
  /** The bench steps that happen at this point of the sequence. */
  benchSteps: BenchStep[];
  /**
   * What the bench steps add to the operation.
   *
   * The operation description already carries the text of the bench step it
   * merged, so the detail line holds only what the description does not say:
   * the why of the rule and its label.
   */
  benchDetails: ChecklistBenchDetail[];
}

/** What a bench step adds to the operation it belongs to. */
export interface ChecklistBenchDetail {
  /** The title of the bench step. */
  title: string;
  /** The text of the step — empty when the operation already carries it. */
  description: string;
  /** Why the step is there. */
  reason: string;
  /** The label of the rule that produced the step. */
  confidence: string;
}

/**
 * The checklist of a project: the operation sequence of every jig, in the
 * order the jig derived it.
 */
export function assemblySteps(project: Project): ChecklistStep[] {
  const steps: ChecklistStep[] = [];
  let seq = 0;
  for (const jig of checklistJigs(project)) {
    const benchById = new Map((jig.benchSteps ?? []).map((step) => [step.id, step]));
    for (const operation of jig.operations) {
      const benchSteps = (operation.benchStepIds ?? [])
        .map((id) => benchById.get(id))
        .filter((step): step is BenchStep => !!step && !step.overridden);
      steps.push({
        seq: (seq += 1),
        jigName: jig.name,
        description: operation.description,
        tool: operation.tool,
        toolName: TOOL_NAMES[operation.tool] ?? operation.tool,
        benchSteps,
        benchDetails: benchSteps.map((bench) => ({
          title: bench.title,
          // The operation description already carries the text of the step it
          // merged — repeating it would read as a duplicated line.
          description: operation.description.includes(bench.description) ? '' : bench.description,
          reason: bench.reason,
          confidence: bench.confidence
        }))
      });
    }
  }
  return steps;
}

/** The tools the maker needs on the table, in the order they appear. */
export function checklistTools(project: Project): { tool: JigTool; name: string }[] {
  const seen = new Map<JigTool, string>();
  for (const step of assemblySteps(project)) {
    if (!seen.has(step.tool)) seen.set(step.tool, step.toolName);
  }
  return [...seen.entries()].map(([tool, name]) => ({ tool, name }));
}

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    '&': `&${'amp'};`,
    '<': `&${'lt'};`,
    '>': `&${'gt'};`,
    '"': `&${'quot'};`,
    "'": `&${'apos'};`
  };
  return value.replace(/[&<>"']/g, (c) => entities[c] ?? c);
}

function header(project: Project, options: AssemblyChecklistOptions): { title: string; lines: string[] } {
  return {
    title: options.title ?? `Assembly checklist - ${project.name}`,
    lines: [
      `${project.units.length} / ${project.units.angle} - fabrication +/-${project.tolerances.fabricationMm} mm - Preview`,
      ...(options.date ? [`${options.date}`] : [])
    ]
  };
}

/** The checklist as Markdown. */
export function assemblyChecklistMarkdown(project: Project, options: AssemblyChecklistOptions = {}): string {
  const steps = assemblySteps(project);
  const tools = checklistTools(project);
  const { title, lines } = header(project, options);
  const out: string[] = [`# ${title}`, ''];
  for (const line of lines) out.push(line);
  out.push('', '## Steps', '');
  if (steps.length === 0) {
    out.push('_No jig yet - generate one (`jig v2`) to get the operation sequence._');
  } else {
    for (const step of steps) {
      out.push(`${step.seq}. **${step.jigName}** - ${step.description} _(${step.toolName})_`);
      for (const bench of step.benchDetails) {
        const text = bench.description ? `${bench.title}: ${bench.description} - ` : '';
        out.push(`   - ${text}${bench.reason} (${bench.confidence})`);
      }
    }
  }
  if (tools.length > 0) {
    out.push('', '## Tools', '');
    for (const tool of tools) out.push(`- ${tool.name}`);
  }
  out.push('', '_The bench steps and the tool list are workshop rules (Heuristic)._');
  return out.join('\n');
}

/** The checklist as a printable HTML page. */
export function assemblyChecklistHtml(project: Project, options: AssemblyChecklistOptions = {}): string {
  const steps = assemblySteps(project);
  const tools = checklistTools(project);
  const { title, lines } = header(project, options);
  const stepRows =
    steps.length === 0
      ? `<tr><td colspan="4">No jig yet - generate one (<code>jig v2</code>) to get the operation sequence.</td></tr>`
      : steps
          .map(
            (step) => `<tr>
      <td class="num">${step.seq}</td>
      <td>${escapeHtml(step.jigName)}</td>
      <td>${escapeHtml(step.description)}${step.benchDetails
        .map((bench) => {
          const text = bench.description ? `<strong>${escapeHtml(bench.title)}:</strong> ${escapeHtml(bench.description)} ` : '';
          return `<ul><li>${text}<em>${escapeHtml(bench.reason)} (${escapeHtml(bench.confidence)})</em></li></ul>`;
        })
        .join('')}</td>
      <td>${escapeHtml(step.toolName)}</td>
    </tr>`
          )
          .join('\n    ');
  const toolList = tools.map((tool) => `<li>${escapeHtml(tool.name)}</li>`).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 18mm; color: #111; }
  h1 { font-size: 16pt; margin: 0 0 2mm; }
  .meta { color: #555; font-size: 9pt; margin-bottom: 6mm; }
  table { border-collapse: collapse; width: 100%; font-size: 10pt; }
  th, td { border: 1px solid #999; padding: 1.5mm 2mm; text-align: left; vertical-align: top; }
  th { background: #eee; }
  td.num { width: 10mm; text-align: right; }
  ul { margin: 1mm 0 0 4mm; padding: 0; }
  h2 { font-size: 12pt; margin: 8mm 0 2mm; }
  .foot { margin-top: 8mm; color: #666; font-size: 8.5pt; }
  @media print { body { margin: 10mm; } .noprint { display: none; } }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<p class="meta">${lines.map((line) => escapeHtml(line)).join(' &middot; ')}</p>
<h2>Steps</h2>
<table>
  <thead><tr><th>#</th><th>Jig</th><th>What to do</th><th>Tool</th></tr></thead>
  <tbody>
    ${stepRows}
  </tbody>
</table>
${tools.length ? `<h2>Tools</h2><ul>${toolList}</ul>` : ''}
<p class="foot">The bench steps and the tool list are workshop rules (Heuristic). The order comes from the derived operation sequence of the jig.</p>
</body>
</html>
`;
}
