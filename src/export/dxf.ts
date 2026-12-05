import { sampleCurve, type Curve } from '../geometry/curves';
import { radiansToDegrees } from '../domain/units';
import type { Project } from '../domain/project';
import type { SketchObject } from '../domain/objects';
import { projectWeaves } from '../app/weaveRendering';

/** Minimal DXF R12-style export in millimetres for 2D sketch curves and jig pegs. */
export function dxfFromProject(project: Project): string {
  const lines: string[] = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$INSUNITS', '70', '4', // 4 = millimetres
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES'
  ];
  const num = (v: number) => v.toFixed(4);
  for (const id of project.objectIds) {
    const object = project.objects[id];
    if (!object || object.type !== 'sketch') continue;
    const sketch = object as SketchObject;
    for (const curveId of sketch.curveIds) {
      const record = sketch.curves[curveId];
      const curve: Curve = { id: record.id, kind: record.kind, closed: record.closed, segment: record.segment };
      const s = record.segment;
      if (s.type === 'line') {
        lines.push('0', 'LINE', '8', 'sketch', '10', num(s.start.x), '20', num(s.start.y), '11', num(s.end.x), '21', num(s.end.y));
      } else if (s.type === 'arc') {
        if (record.closed && Math.abs(Math.abs(s.sweepAngleRad) - 2 * Math.PI) < 1e-9) {
          lines.push('0', 'CIRCLE', '8', 'sketch', '10', num(s.center.x), '20', num(s.center.y), '40', num(s.radiusMm));
        } else {
          const startDeg = radiansToDegrees(s.startAngleRad);
          const endDeg = radiansToDegrees(s.startAngleRad + s.sweepAngleRad);
          lines.push('0', 'ARC', '8', 'sketch', '10', num(s.center.x), '20', num(s.center.y), '40', num(s.radiusMm), '50', num(startDeg), '51', num(endDeg));
        }
      } else {
        // cubic exported as sampled line segments for compatibility
        const pts = sampleCurve(curve, 16);
        for (let i = 0; i < pts.length - 1; i++) {
          lines.push('0', 'LINE', '8', 'sketch', '10', num(pts[i].x), '20', num(pts[i].y), '11', num(pts[i + 1].x), '21', num(pts[i + 1].y));
        }
      }
    }
  }
  // Woven panels are exported as their plan on separate layers.
  for (const weave of projectWeaves(project.objectIds.map((id) => project.objects[id]).filter(Boolean))) {
    for (const strand of weave.strands) {
      const layer = strand.role === 'base' ? 'weave-base' : 'weave-weft';
      for (let i = 0; i < strand.points.length - 1; i++) {
        const a = strand.points[i];
        const b = strand.points[i + 1];
        lines.push('0', 'LINE', '8', layer, '10', num(a.x), '20', num(a.y), '11', num(b.x), '21', num(b.y));
      }
    }
  }
  for (const jig of Object.values(project.jigs)) {
    for (const pegId of jig.pegIds) {
      const peg = jig.pegs[pegId];
      lines.push('0', 'CIRCLE', '8', 'jig', '10', num(peg.xMm), '20', num(peg.yMm), '40', num(peg.diameterMm / 2));
    }
  }
  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n') + '\n';
}
