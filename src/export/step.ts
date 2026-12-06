import type { Project } from '../domain/project';
import type { SketchObject, WeaveObject } from '../domain/objects';
import { sampleCurve, arcLengthMm, type Curve } from '../geometry/curves';
import { arcEnd, arcPoint, arcStart, pathSample, type Path3D, type Vec3 } from '../features/weave/engine/geometry/path3d';
import { applyPlacementToPoint, placementPivot } from '../features/weave/engine/geometry/placement';
import { buildRecipe, emptyOverrides, solveRecipe } from '../features/weave/engine/recipe';

/**
 * A portable STEP (ISO 10303-21) writer.
 *
 * The native geometry kernel can write B-rep STEP, but it is not part of every
 * build, so the app carries a writer of its own: every wire of the project
 * becomes a 3D B-spline centreline in millimetres, grouped per object, so a
 * woven panel arrives in CAD as the real wire paths — including the dives of
 * the weaving wire and the bowing of the base wires.
 *
 * The writer is deliberately small: a header, the unit context, one curve set
 * per object and a single shape representation that holds them all.
 */

/** One centreline in the export. */
interface ExportCurve {
  name: string;
  points: Vec3[];
}

function stepString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * A real in STEP syntax: a mantissa with a dot and at least one digit on
 * each side of it, e.g. `100.0`, `0.9`, `-12.25`.
 */
function stepReal(value: number): string {
  if (!Number.isFinite(value)) return '0.0';
  const rounded = Math.abs(value) < 1e-9 ? 0 : value;
  if (rounded === 0) return '0.0';
  const text = rounded.toFixed(9).replace(/0+$/, '');
  return text.endsWith('.') ? `${text}0` : text;
}

class StepWriter {
  private readonly lines: string[] = [];
  private next = 1;

  add(body: string): number {
    const id = this.next;
    this.next += 1;
    this.lines.push(`#${id} = ${body};`);
    return id;
  }

  get entities(): string[] {
    return this.lines;
  }
}

/**
 * Sample a weave path.
 *
 * The solver builds straight lines and circular arcs, so every arc is sampled
 * on its own: the dive of the weaving wire has a radius of about a
 * millimetre, and a coarse global sampling would cut the corner and lose the
 * tangent contact that makes the weave real.
 */
export function samplePathElements(path: Path3D, maxPoints = 400): Vec3[] {
  const points: Vec3[] = [];
  const push = (point: Vec3) => {
    const last = points[points.length - 1];
    if (last && Math.abs(last.x - point.x) < 1e-9 && Math.abs(last.y - point.y) < 1e-9 && Math.abs(last.z - point.z) < 1e-9) {
      return;
    }
    points.push(point);
  };
  for (const element of path.elements) {
    if (element.kind === 'line') {
      push(element.from);
      push(element.to);
      continue;
    }
    const steps = Math.max(2, Math.min(24, Math.ceil(Math.abs(element.sweepAngleRad) / (Math.PI / 12))));
    push(arcStart(element));
    for (let i = 1; i <= steps; i++) {
      const angle = element.startAngleRad + (element.sweepAngleRad * i) / steps;
      push(arcPoint(element, angle));
    }
    push(arcEnd(element));
  }
  if (points.length > maxPoints) {
    const step = points.length / maxPoints;
    const thinned: Vec3[] = [];
    for (let i = 0; i < maxPoints; i++) thinned.push(points[Math.floor(i * step)]);
    thinned.push(points[points.length - 1]);
    return thinned;
  }
  return points;
}

/** The strands of a weave: the stored ones for v2, a re-solve for a legacy weave. */
function strandsOf(weave: WeaveObject): ExportCurve[] {
  if (weave.version === 2 && weave.strands && weave.strands.length > 0) {
    // The panel may stand somewhere else in the project: the export carries
    // the placement, so the file shows the panel where the maker put it.
    const pivot = weavePivot(weave);
    return weave.strands.map((strand) => ({
      name: `${weave.name} · ${strand.role === 'base' ? 'base wire' : 'weaving wire'} ${strand.index + 1} ⌀${strand.wireDiameterMm.toFixed(2)}`,
      points: placed(samplePathElements(strand.path), weave.placement, pivot)
    }));
  }
  const recipe = buildRecipe(
    { kind: 'library', patternId: weave.pattern === 'twill2' ? 'twill2' : 'plain' },
    {
      widthMm: weave.widthMm,
      heightMm: weave.heightMm,
      endCount: weave.warpCount,
      pickCount: weave.weftCount,
      baseWireMm: weave.wireDiameterMm,
      weaveWireMm: weave.wireDiameterMm,
      bendFactor: 2,
      clearanceMm: 0.05,
      tailMm: 5,
      allowBow: true,
      cylinderRadiusMm: null
    }
  );
  const solved = solveRecipe(recipe, emptyOverrides());
  const pivot = placementPivot(
    solved.weave.strands.flatMap((strand) =>
      pathSample(strand.path, Math.max(2, Math.min(80, Math.ceil(strand.path.lengthMm / 4))))
    )
  );
  return solved.weave.strands.map((strand) => ({
    name: `${weave.name} · ${strand.role === 'base' ? 'base wire' : 'weaving wire'} ${strand.index + 1} ⌀${strand.wireDiameterMm.toFixed(2)}`,
    points: placed(samplePathElements(strand.path), weave.placement, pivot)
  }));
}

/** Moves the points of a strand into the parent scene, if the panel is placed. */
function placed(points: Vec3[], placement: WeaveObject['placement'], pivot: Vec3): Vec3[] {
  if (!placement) return points;
  return points.map((point) => applyPlacementToPoint(point, placement, pivot));
}

/** The centre of the panel in its own space — the pivot of the placement. */
function weavePivot(weave: WeaveObject): Vec3 {
  const points = (weave.strands ?? []).flatMap((strand) =>
    pathSample(strand.path, Math.max(2, Math.min(80, Math.ceil(strand.path.lengthMm / 4))))
  );
  return placementPivot(points);
}

/** The sketch curves of the project, as centrelines in the z = 0 plane. */
function sketchCurves(sketch: SketchObject): ExportCurve[] {
  const curves: ExportCurve[] = [];
  for (const curveId of sketch.curveIds) {
    const record = sketch.curves[curveId];
    if (!record) continue;
    const curve: Curve = { id: record.id, kind: record.kind, closed: record.closed, segment: record.segment };
    const length = arcLengthMm(curve);
    const count = Math.max(2, Math.min(120, Math.ceil(length / 1.5)));
    const points = sampleCurve(curve, count).map((point) => ({ x: point.x, y: point.y, z: 0 }));
    curves.push({ name: `${sketch.name} · ${curveId}`, points });
  }
  return curves;
}

/**
 * Write the project as a STEP file.
 *
 * The result is an AP214 part with one geometric curve set per object: the
 * sketch curves in the z = 0 plane and the solved strands of every woven
 * panel in their real 3D positions.
 */
export function stepBytes(project: Project): string {
  const writer = new StepWriter();

  // ---- units and context ------------------------------------------------
  const millimetre = writer.add('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))');
  const radian = writer.add('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))');
  const steradian = writer.add('(NAMED_UNIT(*)SOLID_ANGLE_UNIT()SI_UNIT($,.STERADIAN.))');
  const uncertainty = writer.add(
    `UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),#${millimetre},'distance_accuracy_value','confusion accuracy')`
  );
  const context = writer.add(
    `(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${uncertainty}))GLOBAL_UNIT_ASSIGNED_CONTEXT((#${millimetre},#${radian},#${steradian}))REPRESENTATION_CONTEXT('',''))`
  );
  const origin = writer.add("CARTESIAN_POINT('',(0.,0.,0.))");
  const axisZ = writer.add("DIRECTION('',(0.,0.,1.))");
  const axisX = writer.add("DIRECTION('',(1.,0.,0.))");
  const placement = writer.add(`AXIS2_PLACEMENT_3D('',#${origin},#${axisZ},#${axisX})`);

  // ---- geometry ---------------------------------------------------------
  const groups: { name: string; curves: ExportCurve[] }[] = [];
  for (const objectId of project.objectIds) {
    const object = project.objects[objectId];
    if (!object) continue;
    if (object.type === 'sketch') {
      const curves = sketchCurves(object);
      if (curves.length > 0) groups.push({ name: object.name, curves });
      continue;
    }
    if (object.type === 'weave') {
      const curves = strandsOf(object);
      if (curves.length > 0) groups.push({ name: object.name, curves });
    }
  }

  const sets: number[] = [];
  for (const group of groups) {
    const curveIds: number[] = [];
    for (const curve of group.curves) {
      if (curve.points.length < 2) continue;
      const pointIds = curve.points.map((point) =>
        writer.add(`CARTESIAN_POINT('',(${stepReal(point.x)},${stepReal(point.y)},${stepReal(point.z)}))`)
      );
      const count = pointIds.length;
      const knotValues: number[] = [0];
      for (let i = 1; i <= count - 2; i++) knotValues.push(i / (count - 1));
      knotValues.push(1);
      const multiplicities = [2, ...new Array(Math.max(0, count - 2)).fill(1), 2];
      curveIds.push(
        writer.add(
          `B_SPLINE_CURVE_WITH_KNOTS(${stepString(curve.name)},1,(${pointIds.join(',')}),.UNSPECIFIED.,.F.,.F.,(${multiplicities.join(',')}),(${knotValues
            .map((value) => stepReal(value))
            .join(',')}),.UNSPECIFIED.)`
        )
      );
    }
    if (curveIds.length === 0) continue;
    sets.push(writer.add(`GEOMETRIC_CURVE_SET(${stepString(group.name)},(${curveIds.join(',')}))`));
  }

  const shape = writer.add(
    `SHAPE_REPRESENTATION(${stepString(project.name)},(${[placement, ...sets].join(',')}),#${context})`
  );

  // ---- product ----------------------------------------------------------
  const application = writer.add("APPLICATION_CONTEXT('automotive design')");
  writer.add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#${application})`);
  const productContext = writer.add(`PRODUCT_CONTEXT('',#${application},'mechanical')`);
  const product = writer.add(`PRODUCT(${stepString(project.name)},${stepString(project.name)},'',(#${productContext}))`);
  const formation = writer.add(`PRODUCT_DEFINITION_FORMATION('','',#${product})`);
  const definitionContext = writer.add(`PRODUCT_DEFINITION_CONTEXT('part definition',#${application},'design')`);
  const definition = writer.add(`PRODUCT_DEFINITION('design','',#${formation},#${definitionContext})`);
  const definitionShape = writer.add(`PRODUCT_DEFINITION_SHAPE('','',#${definition})`);
  writer.add(`SHAPE_DEFINITION_REPRESENTATION(#${definitionShape},#${shape})`);
  writer.add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part','',(#${product}))`);

  const stamp = new Date().toISOString();
  const header = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION((${stepString(`koko wire works — ${project.name}`)}),'2;1');`,
    `FILE_NAME(${stepString(`${project.name.replace(/\s+/g, '-').toLowerCase()}.step`)},${stepString(stamp)},(${stepString('koko wire works')}),(${stepString('koko wire works')}),${stepString('koko wire works')},${stepString('koko wire works')},${stepString('')});`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 3 1 1 1 }'));",
    'ENDSEC;',
    'DATA;'
  ].join('\n');
  const footer = ['ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  return `${header}\n${writer.entities.join('\n')}\n${footer}\n`;
}

/** The STEP file as bytes. */
export function stepBytesAsBytes(project: Project): Uint8Array {
  return new TextEncoder().encode(stepBytes(project));
}
