import type { ObjectId } from '../domain/ids';
import type { Vec2 } from '../math/vector';
import { arcLengthMm, curveFromHandle, curvatureAt, pointAt, tangentAt, type Curve } from './curves';
import { UnimplementedGeometryKernel, type CurveHandle, type GeometryKernel } from './kernel';

/**
 * Deterministic analytic kernel for line/arc/cubic curves.
 * It is the reference implementation used by tests and by UI code before the
 * WASM OpenCASCADE service is available. Native/OCCT objects remain isolated
 * behind GeometryKernel.
 */
export class AnalyticGeometryKernel extends UnimplementedGeometryKernel implements GeometryKernel {
  private registry = new Map<ObjectId, Curve>();
  private solids = new Map<ObjectId, { pathId: ObjectId; profileDiameterMm: number }>();

  register(curve: Curve): CurveHandle {
    this.registry.set(curve.id, curve);
    return { id: curve.id, kind: curve.kind, data: curve };
  }

  async arcLengthMm(curve: CurveHandle): Promise<number> {
    return arcLengthMm(this.resolve(curve));
  }

  async pointAt(curve: CurveHandle, parameter: number): Promise<Vec2> {
    return pointAt(this.resolve(curve), parameter);
  }

  async tangentAt(curve: CurveHandle, parameter: number): Promise<Vec2> {
    return tangentAt(this.resolve(curve), parameter);
  }

  async curvatureAt(curve: CurveHandle, parameter: number): Promise<number> {
    return curvatureAt(this.resolve(curve), parameter);
  }

  /** Deterministic analytic stand-in for OCCT sweep until the WASM kernel provides B-rep. */
  override async sweepSolid(curve: CurveHandle, profileDiameterMm: number): Promise<ObjectId> {
    if (!Number.isFinite(profileDiameterMm) || profileDiameterMm <= 0) throw new Error('Profile diameter must be positive');
    const resolved = this.resolve(curve);
    const id = `sol_${resolved.id}_${Math.round(profileDiameterMm * 1000)}` as ObjectId;
    this.solids.set(id, { pathId: resolved.id, profileDiameterMm });
    return id;
  }

  solidCount(): number {
    return this.solids.size;
  }

  private resolve(handle: CurveHandle): Curve {
    const curve = handle.data ? curveFromHandle(handle) : this.registry.get(handle.id);
    if (!curve) throw new Error(`Unknown curve: ${handle.id}`);
    return curve;
  }
}

export const analyticKernel = new AnalyticGeometryKernel();
