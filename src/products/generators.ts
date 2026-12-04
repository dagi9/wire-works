import type { CurveSegment } from '../geometry/curves';
import { degreesToRadians } from '../domain/units';

export type ProductKind = 'ring' | 'pendant' | 'cuff';

export interface ProductCurveSpec {
  kind: 'line' | 'arc' | 'cubic';
  closed: boolean;
  segment: CurveSegment;
}

export interface ProductSpec {
  name: string;
  curves: ProductCurveSpec[];
}

function num(params: Record<string, number>, key: string, fallback?: number): number {
  const value = params[key] ?? fallback;
  if (value === undefined || !Number.isFinite(value)) throw new Error(`Missing numeric product parameter: ${key}`);
  return value;
}

export function generateProductSpec(kind: ProductKind, params: Record<string, number>, name?: string): ProductSpec {
  if (kind === 'ring') {
    const finger = num(params, 'finger', 17);
    const wire = num(params, 'wire', 0.8);
    const radius = (finger + wire) / 2;
    return {
      name: name ?? `Ring ${finger} mm`,
      curves: [
        { kind: 'arc', closed: true, segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: radius, startAngleRad: 0, sweepAngleRad: 2 * Math.PI } }
      ]
    };
  }
  if (kind === 'cuff') {
    const wrist = num(params, 'wrist', 60);
    const wire = num(params, 'wire', 1.0);
    const gapDeg = num(params, 'gapDeg', 45);
    const radius = (wrist + wire) / (2 * Math.PI);
    const gap = degreesToRadians(gapDeg);
    return {
      name: name ?? `Cuff ${wrist} mm`,
      curves: [
        {
          kind: 'arc',
          closed: false,
          segment: { type: 'arc', center: { x: 0, y: 0 }, radiusMm: radius, startAngleRad: gap / 2, sweepAngleRad: 2 * Math.PI - gap }
        }
      ]
    };
  }
  // pendant: rounded rectangle body + circular bail
  const width = num(params, 'width', 30);
  const height = num(params, 'height', 40);
  const bail = num(params, 'bail', 6);
  const cr = Math.min(num(params, 'corner', 5), width / 4, height / 4);
  const x0 = -width / 2;
  const x1 = width / 2;
  const y0 = -height / 2;
  const y1 = height / 2;
  const curves: ProductCurveSpec[] = [
    { kind: 'line', closed: false, segment: { type: 'line', start: { x: x0 + cr, y: y0 }, end: { x: x1 - cr, y: y0 } } },
    { kind: 'arc', closed: false, segment: { type: 'arc', center: { x: x1 - cr, y: y0 + cr }, radiusMm: cr, startAngleRad: degreesToRadians(-90), sweepAngleRad: degreesToRadians(90) } },
    { kind: 'line', closed: false, segment: { type: 'line', start: { x: x1, y: y0 + cr }, end: { x: x1, y: y1 - cr } } },
    { kind: 'arc', closed: false, segment: { type: 'arc', center: { x: x1 - cr, y: y1 - cr }, radiusMm: cr, startAngleRad: 0, sweepAngleRad: degreesToRadians(90) } },
    { kind: 'line', closed: false, segment: { type: 'line', start: { x: x1 - cr, y: y1 }, end: { x: x0 + cr, y: y1 } } },
    { kind: 'arc', closed: false, segment: { type: 'arc', center: { x: x0 + cr, y: y1 - cr }, radiusMm: cr, startAngleRad: degreesToRadians(90), sweepAngleRad: degreesToRadians(90) } },
    { kind: 'line', closed: false, segment: { type: 'line', start: { x: x0, y: y1 - cr }, end: { x: x0, y: y0 + cr } } },
    { kind: 'arc', closed: false, segment: { type: 'arc', center: { x: x0 + cr, y: y0 + cr }, radiusMm: cr, startAngleRad: degreesToRadians(180), sweepAngleRad: degreesToRadians(90) } },
    { kind: 'arc', closed: true, segment: { type: 'arc', center: { x: 0, y: y1 + bail / 2 }, radiusMm: bail / 2, startAngleRad: 0, sweepAngleRad: 2 * Math.PI } }
  ];
  return { name: name ?? `Pendant ${width}x${height} mm`, curves };
}
