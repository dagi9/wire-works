/**
 * The bridge from the app's world to the outline of a woven shape.
 *
 * The weave engine keeps its own two-dimensional maths, so that the fork that
 * takes the engine over does not have to carry the app's curve model with it.
 * This module is the other side of that bridge: it turns the curves of a
 * sketch — or one of the parametric shapes — into the outline the engine
 * bends the base wires into.
 */

import { sampleCurve, type CurveSegment } from '../geometry/curves';
import { shapePieces, type ShapeKind, type ShapeParams } from '../geometry/shapes';
import type { SketchCurveRecord, SketchObject } from '../domain/objects';
import type { ShapeOutline, ShapeSegment } from '../features/weave/engine/geometry/outline';
import { cubicSampleCount } from './sketchGeometry';

/** One curve of a sketch, as the bridge needs it. */
export interface OutlineSourceCurve {
  id: string;
  segment: CurveSegment;
}

/** The outline of a circle, used when nothing else is given. */
export function circleOutline(radiusMm: number, centre = { x: 0, y: 0 }): ShapeOutline {
  return {
    segments: [
      {
        kind: 'arc',
        center: centre,
        radiusMm,
        startAngleRad: 0,
        sweepAngleRad: Math.PI * 2
      }
    ]
  };
}

/** One curve of the sketch as an outline segment. */
function segmentFromCurve(curve: OutlineSourceCurve): ShapeSegment {
  const segment = curve.segment;
  if (segment.type === 'line') {
    return { kind: 'line', from: { ...segment.start }, to: { ...segment.end } };
  }
  if (segment.type === 'arc') {
    return {
      kind: 'arc',
      center: { ...segment.center },
      radiusMm: segment.radiusMm,
      startAngleRad: segment.startAngleRad,
      sweepAngleRad: segment.sweepAngleRad
    };
  }
  // A cubic is flattened here; the engine keeps the pieces of a shape as they
  // are, and a flattened cubic is a chain of points.
  const count = Math.max(2, cubicSampleCount(segment));
  const points = sampleCurve({ id: curve.id, kind: 'cubic', closed: false, segment }, count);
  return { kind: 'poly', points: points.map((point) => ({ x: point.x, y: point.y })) };
}

/** The outline of a list of curves. */
export function outlineFromCurves(curves: OutlineSourceCurve[], sketchId?: string): ShapeOutline {
  const segments = curves.map(segmentFromCurve);
  if (segments.length === 0) throw new Error('A woven shape needs at least one curve');
  return {
    segments,
    ...(sketchId ? { sketchId } : {}),
    curveIds: curves.map((curve) => curve.id)
  };
}

/** The outline of a sketch, or of some of its curves. */
export function outlineFromSketch(sketch: SketchObject, curveIds?: string[]): ShapeOutline {
  const wanted = curveIds && curveIds.length > 0 ? curveIds : sketch.curveIds;
  const curves: OutlineSourceCurve[] = [];
  for (const id of wanted) {
    const record: SketchCurveRecord | undefined = sketch.curves[id];
    if (!record) continue;
    curves.push({ id: record.id, segment: record.segment });
  }
  if (curves.length === 0) throw new Error(`The sketch ${sketch.id} has no curves to weave`);
  return outlineFromCurves(curves, sketch.id);
}

/** The outline of one of the parametric shapes. */
export function outlineFromShape(shape: ShapeKind, params: ShapeParams): ShapeOutline {
  const pieces = shapePieces(shape, params);
  const segments: ShapeSegment[] = pieces.map((piece) => {
    const segment = piece.segment;
    if (segment.type === 'line') {
      return { kind: 'line', from: { ...segment.start }, to: { ...segment.end } };
    }
    if (segment.type === 'arc') {
      return {
        kind: 'arc',
        center: { ...segment.center },
        radiusMm: segment.radiusMm,
        startAngleRad: segment.startAngleRad,
        sweepAngleRad: segment.sweepAngleRad
      };
    }
    const count = Math.max(2, cubicSampleCount(segment));
    const points = sampleCurve({ id: 'shape', kind: 'cubic', closed: false, segment }, count);
    return { kind: 'poly', points: points.map((point) => ({ x: point.x, y: point.y })) };
  });
  return { segments };
}
