import type { Project } from '../domain/project';
import { cutListBySection, stockRecommendation, type CutListEntry, type StockRecommendation } from '../jig/cutList';

/**
 * E28 — the printable cut list.
 *
 * The maker cuts the wire before the piece exists on the bench, so the cut
 * list is a bench output: a page they print and put next to the wire.
 *
 * The numbers are **not** recomputed here. The export reads the E25 cut list
 * (`cutListBySection`) and writes it out, so the sheet and the app can never
 * disagree. The confidence of every number travels with it.
 *
 * The format is HTML (printable) and Markdown (for a text file or a commit).
 * There is no CSV: a CSV cannot hold a section, a note and a stock
 * recommendation in a way a maker reads on the bench. The legacy
 * `csvJigSchedule` stays for machine interchange.
 */

export interface CutListDocumentOptions {
  /** The title of the document. */
  title?: string;
  /** The format of the date line. */
  date?: string;
}

/** The rows of the cut list: one row per named section. */
export function cutListRows(project: Project): CutListEntry[] {
  return cutListBySection(project);
}

/** The stock recommendation of the cut list. */
export function cutListStock(project: Project): StockRecommendation[] {
  return stockRecommendation(cutListRows(project));
}

function header(project: Project, options: CutListDocumentOptions): { title: string; lines: string[] } {
  return {
    title: options.title ?? `Cut list - ${project.name}`,
    lines: [
      `${project.units.length} / ${project.units.angle} - fabrication +/-${project.tolerances.fabricationMm} mm - Preview`,
      ...(options.date ? [`${options.date}`] : [])
    ]
  };
}

/** The cut list as Markdown. */
export function cutListMarkdown(project: Project, options: CutListDocumentOptions = {}): string {
  const entries = cutListRows(project);
  const stock = stockRecommendation(entries);
  const { title, lines } = header(project, options);
  const out: string[] = [`# ${title}`, ''];
  for (const line of lines) out.push(line);
  out.push('', '## Wire to cut', '');
  if (entries.length === 0) {
    out.push('_No named wire section yet - group the wire paths of the piece first._');
  } else {
    out.push('| section | wire D mm | centreline mm | trim mm | cut mm | bends | parts |');
    out.push('|---|---|---|---|---|---|---|');
    for (const entry of entries) {
      out.push(
        `| ${entry.name} | ${entry.wireDiameterMm.toFixed(2)} | ${entry.centrelineLengthMm.toFixed(1)} | ${entry.trimAllowanceMm.toFixed(1)} | ${entry.cutLengthMm.toFixed(1)} | ${entry.bendCount} | ${
          entry.componentNames.length ? entry.componentNames.join(', ') : '-'
        } |`
      );
    }
    out.push('', `Total wire to cut: **${entries.reduce((sum, entry) => sum + entry.cutLengthMm, 0).toFixed(1)} mm**`);
  }
  const notes = entries.flatMap((entry) => entry.notes.map((note) => `- ${entry.name}: ${note}`));
  if (notes.length > 0) {
    out.push('', '## Notes', '');
    for (const note of notes) out.push(note);
  }
  if (stock.length > 0) {
    out.push('', '## Stock to buy', '');
    out.push('| wire D mm | total mm | buy mm | left mm |');
    out.push('|---|---|---|---|');
    for (const recommendation of stock) {
      out.push(
        `| ${recommendation.wireDiameterMm.toFixed(2)} | ${recommendation.totalLengthMm.toFixed(1)} | ${recommendation.stockLengthMm.toFixed(0)} | ${recommendation.leftoverMm.toFixed(1)} |`
      );
    }
    out.push('', '_The stock recommendation is a workshop rule (Heuristic): buy what the workshop sells._');
  }
  out.push('', '_The trim allowance and the stock recommendation are workshop rules (Heuristic)._');
  return out.join('\n');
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

/** The cut list as a printable HTML page. */
export function cutListHtml(project: Project, options: CutListDocumentOptions = {}): string {
  const entries = cutListRows(project);
  const stock = stockRecommendation(entries);
  const { title, lines } = header(project, options);
  const total = entries.reduce((sum, entry) => sum + entry.cutLengthMm, 0);
  const rows =
    entries.length === 0
      ? `<tr><td colspan="7">No named wire section yet - group the wire paths of the piece first.</td></tr>`
      : entries
          .map(
            (entry) => `<tr>
      <td>${escapeHtml(entry.name)}</td>
      <td class="num">${entry.wireDiameterMm.toFixed(2)}</td>
      <td class="num">${entry.centrelineLengthMm.toFixed(1)}</td>
      <td class="num">${entry.trimAllowanceMm.toFixed(1)}</td>
      <td class="num"><strong>${entry.cutLengthMm.toFixed(1)}</strong></td>
      <td class="num">${entry.bendCount}</td>
      <td>${escapeHtml(entry.componentNames.length ? entry.componentNames.join(', ') : '-')}</td>
    </tr>`
          )
          .join('\n    ');
  const notes = entries.flatMap((entry) => entry.notes.map((note) => `<li><strong>${escapeHtml(entry.name)}:</strong> ${escapeHtml(note)}</li>`));
  const stockRows = stock
    .map(
      (recommendation) => `<tr>
      <td class="num">${recommendation.wireDiameterMm.toFixed(2)}</td>
      <td class="num">${recommendation.totalLengthMm.toFixed(1)}</td>
      <td class="num">${recommendation.stockLengthMm.toFixed(0)}</td>
      <td class="num">${recommendation.leftoverMm.toFixed(1)}</td>
    </tr>`
    )
    .join('\n    ');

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
  th, td { border: 1px solid #999; padding: 1.5mm 2mm; text-align: left; }
  th { background: #eee; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; }
  .total { margin-top: 3mm; font-size: 11pt; }
  h2 { font-size: 12pt; margin: 8mm 0 2mm; }
  .foot { margin-top: 8mm; color: #666; font-size: 8.5pt; }
  @media print { body { margin: 10mm; } .noprint { display: none; } }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<p class="meta">${lines.map((line) => escapeHtml(line)).join(' &middot; ')}</p>
<h2>Wire to cut</h2>
<table>
  <thead>
    <tr><th>Section</th><th>Wire D (mm)</th><th>Centreline (mm)</th><th>Trim (mm)</th><th>Cut (mm)</th><th>Bends</th><th>Parts</th></tr>
  </thead>
  <tbody>
    ${rows}
  </tbody>
</table>
${entries.length ? `<p class="total">Total wire to cut: <strong>${total.toFixed(1)} mm</strong></p>` : ''}
${notes.length ? `<h2>Notes</h2><ul>${notes.join('')}</ul>` : ''}
${stock.length ? `<h2>Stock to buy</h2>
<table>
  <thead><tr><th>Wire D (mm)</th><th>Total (mm)</th><th>Buy (mm)</th><th>Left (mm)</th></tr></thead>
  <tbody>
    ${stockRows}
  </tbody>
</table>` : ''}
<p class="foot">The trim allowance and the stock recommendation are workshop rules (Heuristic). The centreline length is the geometry of the piece.</p>
</body>
</html>
`;
}
