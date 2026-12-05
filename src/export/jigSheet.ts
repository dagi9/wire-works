import type { Project } from '../domain/project';
import type { JigBoard } from '../domain/objects';
import type { ObjectId } from '../domain/ids';
import { boardPlacements, pegLabel } from '../jig/boardLayout';

/**
 * E28 — the 1:1 jig sheet.
 *
 * The sheet is what the maker prints and works from: the outline of the
 * board, every hole at its drill coordinate, a numbered peg map, the peg
 * schedule with the drill table, the operation summary and the verification
 * bar that proves the print came out at 1:1.
 *
 * The plain SVG export (`svgDocumentForProject`) is untouched — this is a
 * second mode of the same writer.
 */

export interface JigSheetOptions {
  /** The jig to print. The first jig of the project when omitted. */
  jigId?: ObjectId;
  /** The title of the sheet. */
  title?: string;
  /** The margin around the board (mm). */
  marginMm?: number;
  /** The length of the verification bar (mm). */
  verificationBarMm?: number;
}

const SHEET_FONT = 'font-family="monospace"';

/** The jigs of a project, in a stable order. */
export function projectJigs(project: Project): JigBoard[] {
  return Object.values(project.jigs);
}

/** The XML entities, built from their code points so the source stays plain. */
const XML_ENTITIES: Record<string, string> = {
  '&': `&${'amp'};`,
  '<': `&${'lt'};`,
  '>': `&${'gt'};`,
  '"': `&${'quot'};`,
  "'": `&${'apos'};`
};

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => XML_ENTITIES[c] ?? c);
}

/** Break a text into lines of at most `maxChars` characters, at the words. */
export function wrapText(text: string, maxChars: number): string[] {
  if (maxChars <= 0) return [text];
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (!line) {
      line = word;
      continue;
    }
    if (line.length + 1 + word.length <= maxChars) {
      line = `${line} ${word}`;
      continue;
    }
    lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [''];
}

/** Cut a text to `maxChars` characters and say that it was cut. */
export function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 1))}…`;
}

/**
 * The 1:1 jig sheet of one jig, in millimetres.
 *
 * One user unit is one millimetre: the SVG size in millimetres is the size
 * of its viewBox, so the board prints at exactly `widthMm × heightMm`.
 */
export function svgJigSheet(project: Project, options: JigSheetOptions = {}): string {
  const jig = options.jigId ? project.jigs[options.jigId] : projectJigs(project)[0];
  if (!jig) throw new Error('The project has no jig to print');
  const margin = options.marginMm ?? 10;
  const bar = options.verificationBarMm ?? 100;
  const placements = boardPlacements(jig);
  const pegById = new Map(jig.pegIds.map((pegId, index) => [pegId, { peg: jig.pegs[pegId], index }]));

  const titleHeight = 18;
  const boardTop = titleHeight + margin;
  const boardWidth = jig.widthMm;
  const boardHeight = jig.heightMm;
  const barTop = boardTop + boardHeight + 12;
  const tableTop = barTop + 12;

  // The schedule table: one row per peg.
  const rowHeight = 5;
  const tableHeight = 8 + jig.pegIds.length * rowHeight;
  const columns: { label: string; x: number; width: number }[] = [
    { label: '#', x: 0, width: 7 },
    { label: 'peg', x: 7, width: 34 },
    { label: 'D mm', x: 41, width: 13 },
    { label: 'x mm', x: 54, width: 15 },
    { label: 'y mm', x: 69, width: 15 },
    { label: 'exposed', x: 84, width: 17 },
    { label: 'cut', x: 101, width: 15 },
    { label: 'note', x: 116, width: 74 }
  ];
  const tableWidth = columns[columns.length - 1].x + columns[columns.length - 1].width;

  // The operation summary stands next to the schedule.
  const operationsX = margin + tableWidth + 14;
  const operationsWidth = 160;
  // A long operation wraps onto the next line — the text of a sheet is read
  // on paper, where a line that runs off the page is a line nobody reads.
  const operationLines = jig.operations.flatMap((operation) =>
    wrapText(`${operation.seq}. [${operation.tool}] ${operation.description}`, 88).map((text) => ({
      seq: operation.seq,
      text
    }))
  );
  const operationHeight = 8 + operationLines.length * 4;

  // The warnings of the board (a peg the material cannot hold, two pegs too
  // close) stand under the content — the maker has to read them before they
  // drill, so they get their own room on the page.
  const warningLines = jig.warnings ?? [];
  const warningsHeight = warningLines.length > 0 ? 8 + warningLines.length * 4 : 0;

  // The page is at least as wide as the board: a sheet that is narrower than
  // the board it prints would cut the board off.
  const contentWidth = Math.max(boardWidth, tableWidth + 14 + operationsWidth);
  const sheetWidth = margin * 2 + contentWidth;
  const contentHeight = Math.max(tableHeight, operationHeight);
  const sheetHeight = tableTop + contentHeight + warningsHeight + margin;

  const boardX = margin;
  // The board counts up, the sheet counts down.
  const toSvgY = (boardYMm: number) => boardTop + (boardHeight - boardYMm);

  const holes = placements
    .map((placement) => {
      const entry = pegById.get(placement.pegId);
      if (!entry) return '';
      const number = entry.index + 1;
      const radius = placement.diameterMm / 2;
      const cx = boardX + placement.xMm;
      const cy = toSvgY(placement.yMm);
      return [
        `    <circle data-peg-id="${escapeXml(placement.pegId)}" data-peg-number="${number}" cx="${cx.toFixed(3)}" cy="${cy.toFixed(3)}" r="${radius.toFixed(3)}" fill="none" stroke="black" stroke-width="0.25" />`,
        `    <line x1="${(cx - 0.8).toFixed(3)}" y1="${cy.toFixed(3)}" x2="${(cx + 0.8).toFixed(3)}" y2="${cy.toFixed(3)}" stroke="black" stroke-width="0.15" />`,
        `    <line x1="${cx.toFixed(3)}" y1="${(cy - 0.8).toFixed(3)}" x2="${cx.toFixed(3)}" y2="${(cy + 0.8).toFixed(3)}" stroke="black" stroke-width="0.15" />`,
        `    <text x="${cx.toFixed(3)}" y="${(cy - radius - 1).toFixed(3)}" ${SHEET_FONT} font-size="3" text-anchor="middle" fill="black">${number}</text>`
      ].join('\n');
    })
    .join('\n');

  const tableHeader = columns
    .map(
      (column) =>
        `<text x="${(margin + column.x + column.width / 2).toFixed(3)}" y="${(tableTop + 5).toFixed(3)}" ${SHEET_FONT} font-size="3" text-anchor="middle" fill="black">${escapeXml(column.label)}</text>`
    )
    .join('\n    ');

  const tableBody = jig.pegIds
    .map((pegId, index) => {
      const peg = jig.pegs[pegId];
      const placement = placements.find((candidate) => candidate.pegId === pegId);
      const y = tableTop + 8 + index * rowHeight + 3.4;
      const cells = [
        { text: String(index + 1), anchor: 'middle', x: columns[0].x + columns[0].width / 2 },
        { text: peg ? pegLabel(peg, index) : pegId, anchor: 'start', x: columns[1].x },
        { text: peg ? peg.diameterMm.toFixed(2) : '', anchor: 'middle', x: columns[2].x + columns[2].width / 2 },
        { text: placement ? placement.xMm.toFixed(1) : '', anchor: 'middle', x: columns[3].x + columns[3].width / 2 },
        { text: placement ? placement.yMm.toFixed(1) : '', anchor: 'middle', x: columns[4].x + columns[4].width / 2 },
        { text: peg ? peg.exposedLengthMm.toFixed(1) : '', anchor: 'middle', x: columns[5].x + columns[5].width / 2 },
        { text: peg ? peg.cutLengthMm.toFixed(1) : '', anchor: 'middle', x: columns[6].x + columns[6].width / 2 },
        // The note keeps to one line: the full note is in the app, the sheet
        // carries the short reminder that stands next to the hole.
        { text: truncate(peg?.purposeNote ?? '', 46), anchor: 'start', x: columns[7].x }
      ];
      return `    <text x="${(margin + cells[0].x).toFixed(3)}" y="${y.toFixed(3)}" ${SHEET_FONT} font-size="3" fill="black">${cells
        .map((cell) => `<tspan x="${(margin + cell.x).toFixed(3)}" text-anchor="${cell.anchor}">${escapeXml(cell.text)}</tspan>`)
        .join('')}</text>`;
    })
    .join('\n');

  const operationRows = operationLines
    .map((line, index) => {
      const y = tableTop + 8 + index * 4 + 3.4;
      return `    <text x="${operationsX.toFixed(3)}" y="${y.toFixed(3)}" ${SHEET_FONT} font-size="3" fill="black">${escapeXml(line.text)}</text>`;
    })
    .join('\n');

  const warnings = warningLines
    .map(
      (warning, index) =>
        `    <text x="${margin.toFixed(3)}" y="${(tableTop + contentHeight + 6 + index * 4).toFixed(3)}" ${SHEET_FONT} font-size="3" fill="#a00">${escapeXml(`! ${warning}`)}</text>`
    )
    .join('\n');

  const title = options.title ?? `${jig.name} - ${project.name}`;
  const boardLine = `board ${boardWidth.toFixed(0)} x ${boardHeight.toFixed(0)} mm - ${jig.boardMaterial ?? 'MDF'} ${jig.boardThicknessMm.toFixed(0)} mm - generator ${jig.generator ?? 'v1'} - ${jig.pegIds.length} pegs`;
  const toleranceLine = `${project.units.length}/${project.units.angle} - fabrication +/-${project.tolerances.fabricationMm} mm - print tolerance ${project.tolerances.printScaleMmPer100Mm} mm / 100 mm - Preview`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetWidth.toFixed(3)}mm" height="${sheetHeight.toFixed(3)}mm" viewBox="0 0 ${sheetWidth.toFixed(3)} ${sheetHeight.toFixed(3)}">
  <rect x="0" y="0" width="${sheetWidth.toFixed(3)}" height="${sheetHeight.toFixed(3)}" fill="white" />
  <g id="titleblock" ${SHEET_FONT} font-size="3.4" fill="#000">
    <text x="${margin}" y="7">${escapeXml(title)}</text>
    <text x="${margin}" y="12">${escapeXml(boardLine)}</text>
    <text x="${margin}" y="17">${escapeXml(toleranceLine)}</text>
  </g>
  <g id="board">
    <rect x="${boardX.toFixed(3)}" y="${boardTop.toFixed(3)}" width="${boardWidth.toFixed(3)}" height="${boardHeight.toFixed(3)}" fill="none" stroke="black" stroke-width="0.4" />
    <text x="${boardX.toFixed(3)}" y="${(boardTop - 1.5).toFixed(3)}" ${SHEET_FONT} font-size="3" fill="black">${escapeXml('board outline - 1:1')}</text>
${holes}
  </g>
  <g id="verification" transform="translate(${margin} ${barTop.toFixed(3)})">
    <rect x="0" y="0" width="${bar}" height="5" fill="black" />
    <text x="0" y="-1.5" ${SHEET_FONT} font-size="3" fill="black">${escapeXml(
      `${bar} mm verification bar - measure after print; tolerance ${project.tolerances.printScaleMmPer100Mm} mm / 100 mm`
    )}</text>
  </g>
  <g id="pegschedule">
    <text x="${margin}" y="${(tableTop - 1.5).toFixed(3)}" ${SHEET_FONT} font-size="3.4" fill="black">${escapeXml(
      'peg schedule - drill coordinates from the datum (lower-left corner)'
    )}</text>
    ${tableHeader}
${tableBody}
  </g>
  <g id="operations">
    <text x="${operationsX.toFixed(3)}" y="${(tableTop - 1.5).toFixed(3)}" ${SHEET_FONT} font-size="3.4" fill="black">${escapeXml('operation summary')}</text>
${operationRows}
  </g>
${warnings}
</svg>`;
}
