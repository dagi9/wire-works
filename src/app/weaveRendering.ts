import type { DomainObject, WeaveObject } from '../domain/objects';
import type { WeaveDiagnostic } from '../features/weave/engine/matrix/rules';
import { pathSample, type Path3D, type Vec3 } from '../features/weave/engine/geometry/path3d';
import { buildRecipe, emptyOverrides, solveRecipe } from '../features/weave/engine/recipe';

/**
 * Turns weave objects into renderable geometry.
 *
 * Version 2 weaves carry their solved strands in the document. Legacy weaves
 * are re-solved on the fly from their old fields, so an old document still
 * shows a real weave instead of nothing — without touching the saved file.
 */

export interface RenderedWeaveStrand {
  id: string;
  role: 'base' | 'weft';
  /** Index within the role: base wire number or pick number. */
  index: number;
  wireDiameterMm: number;
  lengthMm: number;
  points: Vec3[];
}

export interface RenderedWeaveCrossing {
  id: string;
  pickIndex: number;
  endIndex: number;
  xMm: number;
  yMm: number;
  zMm: number;
  warpOver: boolean;
}

export interface RenderedWeave {
  id: string;
  name: string;
  version: 1 | 2;
  strands: RenderedWeaveStrand[];
  crossings: RenderedWeaveCrossing[];
  diagnostics: WeaveDiagnostic[];
}

/** Sample a path roughly every 2 mm so the renderer gets a smooth curve. */
export function samplePath(path: Path3D): Vec3[] {
  const count = Math.max(2, Math.min(400, Math.ceil(path.lengthMm / 2)));
  return pathSample(path, count);
}

function legacyWeave(weave: WeaveObject): RenderedWeave {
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
  return {
    id: weave.id,
    name: weave.name,
    version: 1,
    strands: solved.weave.strands.map((strand) => ({
      id: strand.id,
      role: strand.role,
      index: strand.index,
      wireDiameterMm: strand.wireDiameterMm,
      lengthMm: strand.lengthMm,
      points: samplePath(strand.path)
    })),
    crossings: solved.weave.crossings.map((crossing) => ({
      id: crossing.id,
      pickIndex: crossing.pickIndex,
      endIndex: crossing.endIndex,
      xMm: crossing.xMm,
      yMm: crossing.yMm,
      zMm: crossing.zMm,
      warpOver: crossing.warpOver
    })),
    diagnostics: solved.diagnostics
  };
}

function modernWeave(weave: WeaveObject): RenderedWeave {
  const strands = (weave.strands ?? []).map((strand) => ({
    id: strand.id,
    role: strand.role,
    index: strand.index,
    wireDiameterMm: strand.wireDiameterMm,
    lengthMm: strand.lengthMm,
    points: samplePath(strand.path)
  }));
  const crossings = Object.values(weave.crossings ?? {}).map((crossing) => ({
    id: crossing.id,
    pickIndex: crossing.weftIndex,
    endIndex: crossing.warpIndex,
    xMm: crossing.xMm,
    yMm: crossing.yMm,
    zMm: 0,
    warpOver: crossing.over === 'warp'
  }));
  return {
    id: weave.id,
    name: weave.name,
    version: 2,
    strands,
    crossings,
    diagnostics: weave.diagnostics ?? []
  };
}

/** Every weave of the project, ready to render. */
export function projectWeaves(objects: DomainObject[]): RenderedWeave[] {
  const weaves: RenderedWeave[] = [];
  for (const object of objects) {
    if (!object || object.type !== 'weave') continue;
    try {
      weaves.push(object.version === 2 ? modernWeave(object) : legacyWeave(object));
    } catch {
      // A broken weave must not take the whole viewport down.
    }
  }
  return weaves;
}

/** Bounds of the rendered weaves in the XY plane. */
export function weaveBounds(weaves: RenderedWeave[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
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
