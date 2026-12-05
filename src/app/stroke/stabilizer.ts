import type { Vec2 } from '../../math/vector';

/**
 * E27 — the stabiliser of a freehand stroke.
 *
 * A hand is not a machine: the pointer jitters, the speed changes, the wrist
 * trembles. A wire path drawn straight from the hand is therefore not a wire
 * path a maker can bend. The stabiliser removes the jitter **without** moving
 * the stroke away from where the hand actually was.
 *
 * The filter is the classical pair used by drawing programs:
 *
 *   1. **exponential smoothing** — the smoothed position is an exponential
 *      moving average of the raw samples. It lags behind the hand; the lag of
 *      a constant-velocity stroke is exactly `(1 − α) / α` samples.
 *   2. **predictive smoothing** — the trend (the smoothed velocity) is added
 *      back, so a steady hand is tracked *exactly* and only the tremor is
 *      left to average out. This is the Krita-style "distance" behaviour.
 *
 * The guarantee the rest of the app relies on: **the smoothed point never sits
 * further than `toleranceMm` from the raw sample it came from.** The first
 * and the last sample are exact — the stroke starts and ends where the hand
 * did.
 */

export interface StabilizerOptions {
  /**
   * Exponential weight of the new sample (0.05 … 1).
   * Lower = smoother and more lag; the prediction compensates the lag.
   */
  smoothing: number;
  /**
   * Weight of the predictive correction (0 … 1).
   * 1 = a steady hand is tracked exactly; 0 = the raw exponential average.
   */
  prediction: number;
  /**
   * The smoothed point never sits further than this from the raw sample (mm).
   */
  toleranceMm: number;
}

export const DEFAULT_STABILIZER_OPTIONS: StabilizerOptions = {
  smoothing: 0.4,
  prediction: 1,
  toleranceMm: 1
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Drop points that repeat their predecessor and points that are not finite. */
export function dedupePoints(points: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const point of points ?? []) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const last = out[out.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) <= 1e-9) continue;
    out.push({ x: point.x, y: point.y });
  }
  return out;
}

/**
 * Smooth a raw pointer trail into the stroke the maker meant to draw.
 *
 * The result has the same length as the (deduped) input and is deterministic.
 */
export function stabilizeStroke(points: Vec2[], options: Partial<StabilizerOptions> = {}): Vec2[] {
  const smoothing = clamp(options.smoothing ?? DEFAULT_STABILIZER_OPTIONS.smoothing, 0.05, 1);
  const prediction = clamp(options.prediction ?? DEFAULT_STABILIZER_OPTIONS.prediction, 0, 1);
  const toleranceMm = Math.max(0, options.toleranceMm ?? DEFAULT_STABILIZER_OPTIONS.toleranceMm);

  const raw = dedupePoints(points);
  if (raw.length === 0) return [];
  if (raw.length === 1) return [{ ...raw[0] }];

  // The exponential average of a constant-velocity stroke sits this many
  // samples behind the hand — the prediction adds exactly that much back.
  const lagSamples = (1 - smoothing) / smoothing;

  const out: Vec2[] = [{ ...raw[0] }];
  const averages: Vec2[] = [{ ...raw[0] }];
  let average = { ...raw[0] };

  // The velocity is read over at least two samples of the *smoothed* path.
  // A one-sample difference would carry the tremor of the hand straight into
  // the prediction; a two-sample difference cancels it.
  const window = Math.max(2, Math.round(lagSamples));

  for (let i = 1; i < raw.length; i += 1) {
    const target = raw[i];

    // 1. exponential smoothing of the position
    average = {
      x: average.x + (target.x - average.x) * smoothing,
      y: average.y + (target.y - average.y) * smoothing
    };
    averages.push(average);

    // 2. the trend of the hand, read over a window of the smoothed path
    const olderIndex = Math.max(0, averages.length - 1 - window);
    const steps = averages.length - 1 - olderIndex;
    const older = averages[olderIndex];
    const velocity =
      steps > 0
        ? { x: (average.x - older.x) / steps, y: (average.y - older.y) / steps }
        : { x: 0, y: 0 };

    // 3. the prediction: where the hand is now, according to the trend
    let next = {
      x: average.x + velocity.x * lagSamples * prediction,
      y: average.y + velocity.y * lagSamples * prediction
    };

    // 4. the guarantee: never further than the tolerance from the raw sample
    const dx = next.x - target.x;
    const dy = next.y - target.y;
    const distance = Math.hypot(dx, dy);
    if (distance > toleranceMm && distance > 0) {
      next = {
        x: target.x + (dx / distance) * toleranceMm,
        y: target.y + (dy / distance) * toleranceMm
      };
    }

    // The last sample is exact: the stroke ends where the hand lifted.
    if (i === raw.length - 1) next = { ...target };

    out.push(next);
  }
  return out;
}

/**
 * The largest distance between a smoothed point and the raw sample it came
 * from (mm). The stabiliser promises this never exceeds the tolerance.
 */
export function maxStrokeDeviationMm(raw: Vec2[], smoothed: Vec2[]): number {
  const source = dedupePoints(raw);
  let worst = 0;
  for (let i = 0; i < source.length && i < smoothed.length; i += 1) {
    worst = Math.max(worst, Math.hypot(smoothed[i].x - source[i].x, smoothed[i].y - source[i].y));
  }
  return worst;
}

/**
 * How much the direction of a polyline changes along it (radians).
 * A jittery trail changes direction a lot; a smooth stroke hardly at all.
 */
export function totalDirectionChangeRad(points: Vec2[]): number {
  let total = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const ax = points[i].x - points[i - 1].x;
    const ay = points[i].y - points[i - 1].y;
    const bx = points[i + 1].x - points[i].x;
    const by = points[i + 1].y - points[i].y;
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    if (la <= 0 || lb <= 0) continue;
    const cosine = clamp((ax * bx + ay * by) / (la * lb), -1, 1);
    total += Math.acos(cosine);
  }
  return total;
}
