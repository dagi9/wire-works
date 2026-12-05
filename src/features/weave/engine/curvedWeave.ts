import type { Crossing, WeaveObject } from '../../../domain/objects';
import { degreesToRadians } from '../../../domain/units';

export interface CurvedCrossing extends Crossing {
  angleRad: number;
  radiusMm: number;
}

/**
 * Map a rectangular weave onto a curved cuff band. X follows the arc angle,
 * Y becomes a radial offset around the centreline radius.
 */
export function mapWeaveToArc(weave: WeaveObject, centerlineRadiusMm: number, startAngleDeg = 0, sweepAngleDeg = 360): CurvedCrossing[] {
  const start = degreesToRadians(startAngleDeg);
  const sweep = degreesToRadians(sweepAngleDeg);
  return weave.crossingIds.map((id) => {
    const c = weave.crossings[id];
    const t = weave.widthMm === 0 ? 0 : c.xMm / weave.widthMm;
    const angle = start + sweep * t;
    const radius = centerlineRadiusMm + (c.yMm - weave.heightMm / 2);
    return {
      ...c,
      angleRad: angle,
      radiusMm: radius,
      xMm: radius * Math.cos(angle),
      yMm: radius * Math.sin(angle)
    };
  });
}
