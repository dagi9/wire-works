import type { Crossing } from '../../../domain/objects';

export interface WeaveOptions {
  widthMm: number;
  heightMm: number;
  warpCount: number;
  weftCount: number;
  wireDiameterMm: number;
  pattern: 'plain' | 'twill2';
}

export interface GeneratedWeave {
  crossings: Crossing[];
}

/**
 * Rectangular wire-wrapped weave core. Produces ordered crossings with an
 * explicit over/under strand and rejects layouts where adjacent crossings are
 * closer than one wire diameter.
 */
export function generateWeave(idPrefix: string, options: WeaveOptions): GeneratedWeave {
  const { widthMm, heightMm, warpCount, weftCount, wireDiameterMm, pattern } = options;
  if (!(widthMm > 0 && heightMm > 0)) throw new Error('Weave width/height must be positive');
  if (!(warpCount > 0 && weftCount > 0)) throw new Error('Warp/weft counts must be positive');
  const dx = widthMm / (warpCount + 1);
  const dy = heightMm / (weftCount + 1);
  if (Math.min(dx, dy) < wireDiameterMm) {
    throw new Error(`Weave collision: spacing ${Math.min(dx, dy).toFixed(3)} mm is below wire diameter ${wireDiameterMm} mm`);
  }
  const crossings: Crossing[] = [];
  for (let j = 0; j < weftCount; j++) {
    for (let i = 0; i < warpCount; i++) {
      const over = pattern === 'twill2' ? ((i + 2 * j) % 4 < 2 ? 'warp' : 'weft') : (i + j) % 2 === 0 ? 'warp' : 'weft';
      crossings.push({
        id: `x_${idPrefix}_${i}_${j}`,
        warpIndex: i,
        weftIndex: j,
        xMm: (i + 1) * dx,
        yMm: (j + 1) * dy,
        over
      });
    }
  }
  return { crossings };
}
