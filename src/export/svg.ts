import { projectCurves, boundsOfCurves } from '../app/sketchGeometry';
import { projectWeaves } from '../app/weaveRendering';
import type { Project } from '../domain/project';
import type { SketchObject } from '../domain/objects';

// E28 — the 1:1 jig sheet lives in its own module; it is re-exported here so
// that the whole SVG surface is one import.
export { svgJigSheet, projectJigs } from './jigSheet';
export type { JigSheetOptions } from './jigSheet';

export interface SvgExportOptions {
  title?: string;
  marginMm?: number;
  verificationBarMm?: number;
}

/**
 * 1:1 SVG export in millimetres. Includes a verification bar so a printed PDF
 * can be checked against the declared print tolerance.
 *
 * Woven panels are exported as their plan: the base wires and the weaving
 * wires, which is the drawing a weaver works from. The over/under order is
 * kept in the document and in the cut list, not in a flat drawing.
 */
export function svgDocumentForProject(project: Project, options: SvgExportOptions = {}): string {
  const margin = options.marginMm ?? 10;
  const bar = options.verificationBarMm ?? 100;
  const sketches = project.objectIds
    .map((id) => project.objects[id])
    .filter((o): o is SketchObject => !!o && o.type === 'sketch');
  const curves = projectCurves(sketches);
  const weaves = projectWeaves(project.objectIds.map((id) => project.objects[id]).filter(Boolean));
  const bounds = boundsOfCurves(curves);
  const weaveBounds = boundsOfWeaves(weaves);
  const minX = bounds && weaveBounds ? Math.min(bounds.minX, weaveBounds.minX) : bounds?.minX ?? weaveBounds?.minX;
  const minY = bounds && weaveBounds ? Math.min(bounds.minY, weaveBounds.minY) : bounds?.minY ?? weaveBounds?.minY;
  const maxX = bounds && weaveBounds ? Math.max(bounds.maxX, weaveBounds.maxX) : bounds?.maxX ?? weaveBounds?.maxX;
  const maxY = bounds && weaveBounds ? Math.max(bounds.maxY, weaveBounds.maxY) : bounds?.maxY ?? weaveBounds?.maxY;
  const contentWidth = minX === undefined ? 0 : maxX! - minX;
  const contentHeight = minY === undefined ? 0 : maxY! - minY;
  const width = Math.max(bar, contentWidth) + margin * 2;
  const height = contentHeight + margin * 3 + 18;
  const offsetX = minX === undefined ? margin : margin - minX;
  const offsetY = minY === undefined ? margin : margin + contentHeight;
  const toX = (x: number) => (offsetX + x).toFixed(4);
  const toY = (y: number) => (offsetY - y).toFixed(4);

  const paths = curves
    .map((curve) => {
      const points = curve.points.map((p) => `${toX(p.x)},${toY(p.y)}`).join(' ');
      return curve.closed
        ? `<polygon points="${points}" fill="rgba(53,196,220,0.08)" stroke="#35c4dc" stroke-width="0.35" vector-effect="non-scaling-stroke" />`
        : `<polyline points="${points}" fill="none" stroke="#35c4dc" stroke-width="0.35" vector-effect="non-scaling-stroke" />`;
    })
    .join('\n    ');

  const weavePaths = weaves
    .flatMap((weave) =>
      weave.strands.map((strand) => {
        const points = strand.points.map((p) => `${toX(p.x)},${toY(p.y)}`).join(' ');
        const base = strand.role === 'base';
        return `<polyline data-weave-id="${escapeXml(weave.id)}" data-role="${strand.role}" points="${points}" fill="none" stroke="${base ? '#b8860b' : '#666666'}" stroke-width="${(strand.wireDiameterMm).toFixed(3)}" ${base ? '' : 'stroke-dasharray="1.2 0.8"'} />`;
      })
    )
    .join('\n    ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width.toFixed(3)}mm" height="${height.toFixed(3)}mm" viewBox="0 0 ${width.toFixed(3)} ${height.toFixed(3)}">
  <rect x="0" y="0" width="${width.toFixed(3)}" height="${height.toFixed(3)}" fill="white" />
  <g id="geometry">
    ${paths || '<!-- no sketch curves -->'}
  </g>
  <g id="weaves">
    ${weavePaths || '<!-- no woven panels -->'}
  </g>
  <g id="verification" transform="translate(${margin} ${height - 16})">
    <rect x="0" y="-3" width="${bar}" height="6" fill="black" />
    <text x="0" y="-6" font-family="monospace" font-size="4" fill="black">${bar} mm verification bar — measure after print; tolerance ${project.tolerances.printScaleMmPer100Mm} mm / 100 mm</text>
  </g>
  <g id="titleblock" transform="translate(${margin} ${height - 34})" font-family="monospace" font-size="3.2" fill="#333">
    <text x="0" y="0">${escapeXml(options.title ?? project.name)} · ${project.units.length}/${project.units.angle} · fabrication ±${project.tolerances.fabricationMm} mm</text>
  </g>
</svg>`;
}

function boundsOfWeaves(weaves: ReturnType<typeof projectWeaves>) {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const weave of weaves) {
    for (const strand of weave.strands) {
      for (const point of strand.points) {
        if (point.x < minX) minX = point.x;
        if (point.y < minY) minY = point.y;
        if (point.x > maxX) maxX = point.x;
        if (point.y > maxY) maxY = point.y;
      }
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
}
