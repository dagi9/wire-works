import { describe, expect, it } from 'vitest';
import { add2, cross3, dot3, length2, normalize3, sub3, vec2, vec3 } from '../src/math/vector';

describe('vector math', () => {
  it('performs 2D operations', () => {
    expect(add2(vec2(1, 2), vec2(3, 4))).toEqual({ x: 4, y: 6 });
    expect(length2(vec2(3, 4))).toBe(5);
  });

  it('performs 3D operations', () => {
    expect(sub3(vec3(1, 2, 3), vec3(1, 1, 1))).toEqual({ x: 0, y: 1, z: 2 });
    expect(dot3(vec3(1, 0, 0), vec3(0, 1, 0))).toBe(0);
    expect(cross3(vec3(1, 0, 0), vec3(0, 1, 0))).toEqual({ x: 0, y: 0, z: 1 });
    expect(normalize3(vec3(0, 0, 5))).toEqual({ x: 0, y: 0, z: 1 });
  });
});
