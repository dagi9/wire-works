import type { GeometryKernel } from '../geometry/kernel';
import { arcLengthMm, sampleCurve, type Curve } from '../geometry/curves';
import { cross3, length3, normalize3, sub3, vec3, type Vec3 } from '../math/vector';
import type { Project } from '../domain/project';
import type { JigBoard, SketchObject } from '../domain/objects';

export function csvJigSchedule(project: Project): string {
  const lines = ['jigId,jigName,pegId,role,xMm,yMm,diameterMm,exposedLengthMm,cutLengthMm,boardThicknessMm'];
  for (const jig of Object.values(project.jigs)) {
    for (const pegId of jig.pegIds) {
      const peg = jig.pegs[pegId];
      lines.push([jig.id, csv(jig.name), peg.id, csv(peg.role), peg.xMm.toFixed(3), peg.yMm.toFixed(3), peg.diameterMm.toFixed(3), peg.exposedLengthMm.toFixed(3), peg.cutLengthMm.toFixed(3), jig.boardThicknessMm.toFixed(3)].join(','));
    }
  }
  return lines.join('\n') + '\n';
}

function csv(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function sketchCurves(project: Project): { sketch: SketchObject; curve: Curve }[] {
  const out: { sketch: SketchObject; curve: Curve }[] = [];
  for (const id of project.objectIds) {
    const object = project.objects[id];
    if (object?.type === 'sketch') {
      for (const curveId of object.curveIds) {
        const record = object.curves[curveId];
        out.push({ sketch: object, curve: { id: record.id, kind: record.kind, closed: record.closed, segment: record.segment } });
      }
    }
  }
  return out;
}

/**
 * ASCII STL from the derived round-wire preview. STL has no units, so every
 * STL export must be paired with an ExportManifest that records millimetres.
 */
export function stlAsciiFromProject(project: Project, wireDiameterMm: number, radialSegments = 8): string {
  const radius = Math.max(0.05, wireDiameterMm / 2);
  const triangles: string[] = [];
  for (const { curve } of sketchCurves(project)) {
    const length = arcLengthMm(curve);
    const samples = Math.max(2, Math.min(256, Math.ceil(length / Math.max(0.5, radius)) + 1));
    const points = sampleCurve(curve, samples).map((p) => vec3(p.x, p.y, 0));
    for (let i = 0; i < points.length - 1; i++) {
      addCylinder(triangles, points[i], points[i + 1], radius, radialSegments);
    }
  }
  return `solid wireworks\n${triangles.join('\n')}\nendsolid wireworks\n`;
}

function addCylinder(triangles: string[], a: Vec3, b: Vec3, radius: number, radialSegments: number): void {
  const axis = sub3(b, a);
  const len = length3(axis);
  if (len === 0) return;
  const dir = normalize3(axis);
  const ref = Math.abs(dir.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0);
  const u = normalize3(cross3(dir, ref));
  const v = cross3(dir, u);
  const ringA: Vec3[] = [];
  const ringB: Vec3[] = [];
  for (let i = 0; i < radialSegments; i++) {
    const angle = (i / radialSegments) * 2 * Math.PI;
    const offset = {
      x: u.x * Math.cos(angle) * radius + v.x * Math.sin(angle) * radius,
      y: u.y * Math.cos(angle) * radius + v.y * Math.sin(angle) * radius,
      z: u.z * Math.cos(angle) * radius + v.z * Math.sin(angle) * radius
    };
    ringA.push({ x: a.x + offset.x, y: a.y + offset.y, z: a.z + offset.z });
    ringB.push({ x: b.x + offset.x, y: b.y + offset.y, z: b.z + offset.z });
  }
  for (let i = 0; i < radialSegments; i++) {
    const j = (i + 1) % radialSegments;
    triangles.push(facet(ringA[i], ringA[j], ringB[j]));
    triangles.push(facet(ringA[i], ringB[j], ringB[i]));
  }
}

function facet(a: Vec3, b: Vec3, c: Vec3): string {
  const normal = normalize3(cross3(sub3(b, a), sub3(c, a)));
  const vertex = (p: Vec3) => `vertex ${p.x.toFixed(5)} ${p.y.toFixed(5)} ${p.z.toFixed(5)}`;
  return ` facet normal ${normal.x.toFixed(5)} ${normal.y.toFixed(5)} ${normal.z.toFixed(5)}\n  outer loop\n   ${vertex(a)}\n   ${vertex(b)}\n   ${vertex(c)}\n  endloop\n endfacet`;
}

export async function stepAp242Bytes(kernel: GeometryKernel, project: Project): Promise<Uint8Array> {
  return kernel.exportStepAp242(project.objectIds);
}

export function jigBoards(project: Project): JigBoard[] {
  return Object.values(project.jigs);
}
