import type { ObjectId } from '../domain/ids';
import type { Vec2 } from '../math/vector';

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export type CurveKind = 'line' | 'arc' | 'cubic' | 'bspline' | 'nurbs';

export interface CurveHandle {
  id: ObjectId;
  kind: CurveKind;
  /** Optional inline curve for the analytic kernel; native kernels resolve by id. */
  data?: unknown;
}

export interface GeometryKernel {
  arcLengthMm(curve: CurveHandle): Promise<number>;
  pointAt(curve: CurveHandle, parameter: number): Promise<Vec2>;
  tangentAt(curve: CurveHandle, parameter: number): Promise<Vec2>;
  curvatureAt(curve: CurveHandle, parameter: number): Promise<number>;
  sweepSolid(curve: CurveHandle, profileDiameterMm: number): Promise<ObjectId>;
  exportStepAp242(objectIds: ObjectId[]): Promise<Uint8Array>;
}

export class UnimplementedGeometryKernel implements GeometryKernel {
  async arcLengthMm(_curve?: CurveHandle): Promise<number> {
    throw new Error('Geometry kernel not initialised');
  }

  async pointAt(_curve?: CurveHandle, _parameter?: number): Promise<Vec2> {
    throw new Error('Geometry kernel not initialised');
  }

  async tangentAt(_curve?: CurveHandle, _parameter?: number): Promise<Vec2> {
    throw new Error('Geometry kernel not initialised');
  }

  async curvatureAt(_curve?: CurveHandle, _parameter?: number): Promise<number> {
    throw new Error('Geometry kernel not initialised');
  }

  async sweepSolid(_curve?: CurveHandle, _profileDiameterMm?: number): Promise<ObjectId> {
    throw new Error('Geometry kernel not initialised');
  }

  async exportStepAp242(_objectIds?: ObjectId[]): Promise<Uint8Array> {
    throw new Error('Geometry kernel not initialised');
  }
}
