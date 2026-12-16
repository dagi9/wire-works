import type { RenderedCurve } from './sketchGeometry';
import type { Command } from '../document/commands';

/**
 * Copies the given curves into a fresh sketch and wraps it as a strand,
 * so the selection becomes a drawable/exportable wire object.
 * Returns true when the strand was created.
 */
export function makeStrandFromSelection(
  dispatch: (command: Command) => boolean,
  projectId: string,
  curves: RenderedCurve[],
  name = 'Selection'
): boolean {
  if (curves.length === 0) return false;
  return dispatch({
    type: 'strand.fromSelection',
    projectId,
    name,
    curves: curves.map((curve) => ({
      kind: curve.kind,
      closed: curve.closed,
      segment: curve.segment
    })),
    at: new Date().toISOString()
  });
}
