import { projectCurves, boundsOfCurves } from '../app/sketchGeometry';
import type { Project } from '../domain/project';
import type { SketchObject } from '../domain/objects';

export interface SvgExportOptions {
  title?: string;
  marginMm?: number;
  verificationBarMm?: number;
}

/**
 * 1:1 SVG export in millimetres. Includes a verification bar so a printed PDF
 * can be checked against the declared print tolerance.
 */
export function svgDocumentForProject(project: Project, options: SvgExportOptions = {}): string {
  const margin = options.marginMm ?? 10;
  const bar = options.verificationBarMm ?? 100;
  const sketches = project.objectIds
    .map((id) => project.objects[id])
    .filter((o): o is SketchObject => !!o && o.type === 'sketch');
  const curves = projectCurves(sketches);
  const bounds = boundsOfCurves(curves);
  const width = bounds ? Math.max(bar, bounds.maxX - bounds.minX) + margin * 2 : bar + margin * 2;
  const contentHeight = bounds ? bounds.maxY - bounds.minY : 0;
  const height = contentHeight + margin * 3 + 18;
  const offsetX = bounds ? margin - bounds.minX : margin;
  const offsetY = bounds ? margin + (bounds.maxY - bounds.minY) : margin;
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

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width.toFixed(3)}mm" height="${height.toFixed(3)}mm" viewBox="0 0 ${width.toFixed(3)} ${height.toFixed(3)}">
  <rect x="0" y="0" width="${width.toFixed(3)}" height="${height.toFixed(3)}" fill="white" />
  <g id="geometry">
    ${paths || '<!-- no sketch curves -->'}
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

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
}
