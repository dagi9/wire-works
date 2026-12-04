import { describe, expect, it } from 'vitest';
import { analyticKernel } from '../src/geometry/analyticKernel';
import { handleFromCurve, type Curve } from '../src/geometry/curves';
import { vec2 } from '../src/math/vector';

describe('G01 analytic sweep start behind GeometryKernel', () => {
  it('sweeps a closed cubic-like profile path into a deterministic solid handle', async () => {
    const path: Curve = {
      id: 'path_g01',
      kind: 'cubic',
      closed: false,
      segment: { type: 'cubic', p0: vec2(0, 0), p1: vec2(10, 0), p2: vec2(20, 10), p3: vec2(30, 10) }
    };
    const handle = handleFromCurve(path);
    const solidId = await analyticKernel.sweepSolid(handle, 0.8);
    expect(solidId).toMatch(/^sol_path_g01_800/);
    expect(analyticKernel.solidCount()).toBeGreaterThanOrEqual(1);
    await expect(analyticKernel.arcLengthMm(handle)).resolves.toBeGreaterThan(30);
  });
});
