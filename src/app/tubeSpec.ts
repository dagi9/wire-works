import type { RenderedCurve } from './sketchGeometry';

export interface TubeSpec {
  curveId: string;
  radiusMm: number;
  tubularSegments: number;
  radialSegments: number;
}

/** Derived tessellation settings only; never authoritative geometry. */
export function tubeSpecForCurve(curve: RenderedCurve, wireDiameterMm: number): TubeSpec {
  const radiusMm = Math.max(0.05, wireDiameterMm / 2);
  const tubularSegments = Math.max(24, Math.min(512, Math.ceil(curve.lengthMm / Math.max(0.25, radiusMm))));
  return { curveId: curve.id, radiusMm, tubularSegments, radialSegments: 10 };
}
