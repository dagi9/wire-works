import type { DomainObject, WeaveObject } from '../domain/objects';
import type { WeaveDiagnostic } from '../features/weave/engine/matrix/rules';
import { pathSample, type Path3D, type Vec3 } from '../features/weave/engine/geometry/path3d';
import {
  applyPlacementToPoints,
  placementPivot,
  type WeavePlacement
} from '../features/weave/engine/geometry/placement';
import {
  buildRecipe,
  emptyOverrides,
  solveRecipe,
  strandKeyForRef,
  strandKeyMap
} from '../features/weave/engine/recipe';
import { shapeStations } from '../features/weave/engine/geometry/shapeWeave';

/**
 * Turns weave objects into renderable geometry.
 *
 * Version 2 weaves carry their solved strands in the document. Legacy weaves
 * are re-solved on the fly from their old fields, so an old document still
 * shows a real weave instead of nothing — without touching the saved file.
 *
 * A weave is a "smart object": its strands live in the weave's own space and
 * the placement says where that space sits in the project. `points` are the
 * world points (placement applied), `localPoints` the points of the weave's
 * own space — the space the maker edits when they step inside the panel.
 */

export interface RenderedWeaveStrand {
  id: string;
  role: 'base' | 'weft';
  /** Index within the role: base wire number or pick number. */
  index: number;
  wireDiameterMm: number;
  lengthMm: number;
  /** The points in the parent scene (the placement is applied). */
  points: Vec3[];
  /** The points in the weave's own space (the placement is not applied). */
  localPoints: Vec3[];
  /** True when the maker shaped this wire by hand in 3D. */
  handShaped?: boolean;
  /** The stable key of the strand: `base:2`, `weft:3` or `add:<id>`. */
  key: string;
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

/** A station of a woven shape: a place along the outline where a weaving wire may cross. */
export interface RenderedWeaveStation {
  index: number;
  /** True when a weaving wire is woven at this station. */
  enabled: boolean;
  /** The point in the weave's own space. */
  localPoint: Vec3;
  /** The point in the parent scene (the placement is applied). */
  point: Vec3;
}

export interface RenderedWeave {
  id: string;
  name: string;
  version: 1 | 2;
  strands: RenderedWeaveStrand[];
  crossings: RenderedWeaveCrossing[];
  diagnostics: WeaveDiagnostic[];
  /** Where the weave sits in the parent scene — its "smart object" placement. */
  placement?: WeavePlacement;
  /** The centre of the weave in its own space — the pivot of the placement. */
  pivot: Vec3;
  /** The stations of a woven shape; empty for the other techniques. */
  stations: RenderedWeaveStation[];
}

/** Sample a path roughly every 2 mm so the renderer gets a smooth curve. */
export function samplePath(path: Path3D): Vec3[] {
  const count = Math.max(2, Math.min(400, Math.ceil(path.lengthMm / 2)));
  return pathSample(path, count);
}

/** The sampled points of a set of strands, in the weave's own space. */
function localPointsOf(
  strands: { path: Path3D }[]
): Vec3[] {
  return strands.flatMap((strand) => samplePath(strand.path));
}

/** Builds the rendered strands of a weave, with and without the placement. */
function renderedStrands(
  strands: { id: string; role: 'base' | 'weft'; index: number; wireDiameterMm: number; lengthMm: number; path: Path3D; handShaped?: boolean }[],
  placement: WeavePlacement | undefined,
  pivot: Vec3,
  keyFor: (strand: { id: string; role: 'base' | 'weft'; index: number }) => string
): RenderedWeaveStrand[] {
  return strands.map((strand) => {
    const localPoints = samplePath(strand.path);
    return {
      id: strand.id,
      role: strand.role,
      index: strand.index,
      wireDiameterMm: strand.wireDiameterMm,
      lengthMm: strand.lengthMm,
      localPoints,
      points: applyPlacementToPoints(localPoints, placement, pivot),
      key: keyFor(strand),
      ...(strand.handShaped ? { handShaped: true } : {})
    };
  });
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
  const placement = weave.placement;
  const pivot = placementPivot(localPointsOf(solved.weave.strands));
  const keyMap = strandKeyMap(recipe, emptyOverrides());
  return {
    id: weave.id,
    name: weave.name,
    version: 1,
    strands: renderedStrands(solved.weave.strands, placement, pivot, (strand) =>
      strandKeyForRef(keyMap, strand.role, strand.index) ?? `${strand.role}:${strand.index}`
    ),
    crossings: solved.weave.crossings.map((crossing) => ({
      id: crossing.id,
      pickIndex: crossing.pickIndex,
      endIndex: crossing.endIndex,
      xMm: crossing.xMm,
      yMm: crossing.yMm,
      zMm: crossing.zMm,
      warpOver: crossing.warpOver
    })),
    diagnostics: solved.diagnostics,
    placement,
    pivot,
    stations: []
  };
}

function modernWeave(weave: WeaveObject): RenderedWeave {
  const placement = weave.placement;
  const localStrands = (weave.strands ?? []).map((strand) => ({
    id: strand.id,
    role: strand.role,
    index: strand.index,
    wireDiameterMm: strand.wireDiameterMm,
    lengthMm: strand.lengthMm,
    path: strand.path,
    ...(strand.handShaped ? { handShaped: true } : {})
  }));
  const pivot = placementPivot(localPointsOf(localStrands));
  const recipe = weave.recipe;
  const overrides = weave.overrides ?? emptyOverrides();
  const keyMap = recipe ? strandKeyMap(recipe, overrides) : new Map();
  const additionIds = new Set((overrides.additions ?? []).map((addition) => addition.id));
  const strands = renderedStrands(localStrands, placement, pivot, (strand) => {
    if (additionIds.has(strand.id)) return `add:${strand.id}`;
    return strandKeyForRef(keyMap, strand.role, strand.index) ?? `${strand.role}:${strand.index}`;
  });
  const crossings = Object.values(weave.crossings ?? {}).map((crossing) => ({
    id: crossing.id,
    pickIndex: crossing.weftIndex,
    endIndex: crossing.warpIndex,
    xMm: crossing.xMm,
    yMm: crossing.yMm,
    zMm: 0,
    warpOver: crossing.over === 'warp'
  }));
  // A woven outline has stations along its edge: the places where the maker
  // can switch a weaving wire on or off. A filled shape is a grid of crossings,
  // not an outline station strip, so it gets no synthesised stations.
  const isFill = recipe?.params.layout === 'fill';
  const stations: RenderedWeaveStation[] =
    !isFill && recipe?.params.technique === 'shape' && recipe.params.outline
      ? shapeStations(recipe.params.outline, recipe.params.pickCount, overrides.stationOff ?? []).map(
          (station) => {
            const localPoint: Vec3 = { x: station.point.x, y: station.point.y, z: 0 };
            return {
              index: station.index,
              enabled: station.enabled,
              localPoint,
              point: applyPlacementToPoints([localPoint], placement, pivot)[0]
            };
          }
        )
      : [];
  return {
    id: weave.id,
    name: weave.name,
    version: 2,
    strands,
    crossings,
    diagnostics: weave.diagnostics ?? [],
    placement,
    pivot,
    stations
  };
}

/** The place and the turn of the group that carries a panel in the viewport. */
export interface WeaveGroupTransform {
  /** Where the group stands in the scene. */
  position: [number, number, number];
  /** How the group is turned, in radians (the Euler order of three.js). */
  rotation: [number, number, number];
  /** What is taken off the local points of the panel before the group is drawn. */
  offset: { x: number; y: number; z: number };
}

/**
 * The transform of the group that draws a panel.
 *
 * Outside the contents of a panel the group carries the placement: the strands
 * are built around the pivot of the panel and the group stands where the
 * maker put it. Inside the contents the group stands still — the maker works
 * in the space of the panel itself.
 */
export function weaveGroupTransform(weave: RenderedWeave, inContents: boolean): WeaveGroupTransform {
  if (inContents) {
    return {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      offset: { x: 0, y: 0, z: 0 }
    };
  }
  const placement = weave.placement;
  return {
    position: [
      placement?.positionMm.x ?? weave.pivot.x,
      placement?.positionMm.y ?? weave.pivot.y,
      placement?.positionMm.z ?? weave.pivot.z
    ],
    rotation: [
      ((placement?.rotationDeg.x ?? 0) * Math.PI) / 180,
      ((placement?.rotationDeg.y ?? 0) * Math.PI) / 180,
      ((placement?.rotationDeg.z ?? 0) * Math.PI) / 180
    ],
    offset: { x: weave.pivot.x, y: weave.pivot.y, z: weave.pivot.z }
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
