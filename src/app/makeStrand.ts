import type { RenderedCurve } from './sketchGeometry';
import { createId } from '../domain/ids';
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
  const at = () => new Date().toISOString();
  const sketchId = createId('sk');
  const okSketch = dispatch({ type: 'sketch.add', projectId, sketchId, name, at: at() });
  if (!okSketch) return false;
  for (const curve of curves) {
    const ok = dispatch({
      type: 'curve.add',
      projectId,
      sketchId,
      curveId: createId('crv'),
      kind: curve.kind,
      closed: curve.closed,
      segment: curve.segment,
      at: at()
    });
    if (!ok) return false;
  }
  return dispatch({ type: 'strand.add', projectId, sketchId, name: `${name} strand`, at: at() });
}
