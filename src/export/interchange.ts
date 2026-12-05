import type { GeometryKernel } from '../geometry/kernel';
import { arcLengthMm, sampleCurve, type Curve } from '../geometry/curves';
import { cross3, length3, normalize3, sub3, vec3, type Vec3 } from '../math/vector';
import type { Project } from '../domain/project';
import type { JigBoard, SketchObject } from '../domain/objects';
import { projectWeaves } from '../app/weaveRendering';
import { buildRecipe, emptyOverrides, solveRecipe } from '../features/weave/engine/recipe';
import { weaveCutList } from '../features/weave/engine/instructions';
import { stepBytesAsBytes } from './step';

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
 *
 * Woven panels are exported as their real 3D strands, so the print shows the
 * weaving wire diving under and over the base wires.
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
  for (const weave of projectWeaves(project.objectIds.map((id) => project.objects[id]).filter(Boolean))) {
    for (const strand of weave.strands) {
      const strandRadius = Math.max(0.05, strand.wireDiameterMm / 2);
      for (let i = 0; i < strand.points.length - 1; i++) {
        addCylinder(
          triangles,
          vec3(strand.points[i].x, strand.points[i].y, strand.points[i].z),
          vec3(strand.points[i + 1].x, strand.points[i + 1].y, strand.points[i + 1].z),
          strandRadius,
          radialSegments
        );
      }
    }
  }
  return `solid wireworks\n${triangles.join('\n')}\nendsolid wireworks\n`;
}

/**
 * The cut list of every woven panel in the project, as CSV.
 */
export function csvWeaveCutList(project: Project): string {
  const lines = ['weaveId,weaveName,role,label,wireDiameterMm,lengthMm,minLengthMm,count'];
  for (const id of project.objectIds) {
    const object = project.objects[id];
    if (!object || object.type !== 'weave') continue;
    const recipe = object.recipe;
    if (!recipe) continue;
    const solved = solveRecipe(recipe, object.overrides ?? emptyOverrides());
    for (const entry of weaveCutList(solved.weave)) {
      lines.push(
        [
          object.id,
          csv(object.name),
          entry.role,
          csv(entry.label),
          entry.wireDiameterMm.toFixed(3),
          entry.lengthMm.toFixed(3),
          entry.minLengthMm.toFixed(3),
          String(entry.count)
        ].join(',')
      );
    }
  }
  return lines.join('\n') + '\n';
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

/**
 * The STEP export.
 *
 * The native kernel writes B-rep STEP when it is available; the portable
 * writer of `src/export/step.ts` takes over otherwise, so the button always
 * produces a file — with the solved strands of every woven panel in their
 * real 3D positions.
 */
export async function stepAp242Bytes(kernel: GeometryKernel, project: Project): Promise<Uint8Array> {
  try {
    return await kernel.exportStepAp242(project.objectIds);
  } catch {
    return stepBytesAsBytes(project);
  }
}

export function jigBoards(project: Project): JigBoard[] {
  return Object.values(project.jigs);
}
