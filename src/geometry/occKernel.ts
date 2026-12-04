import type { ObjectId } from '../domain/ids';
import { UnimplementedGeometryKernel, type CurveHandle } from './kernel';
import { arcLengthMm, curveFromHandle } from './curves';

let occPromise: Promise<any> | undefined;

export async function initOcc(): Promise<any> {
  if (!occPromise) {
    const [{ default: factory }, { default: wasmUrl }] = await Promise.all([
      import('opencascade.js/dist/opencascade.wasm.js'),
      import('opencascade.js/dist/opencascade.wasm.wasm?url')
    ]);
    occPromise = factory({
      locateFile: (path: string) => (path.endsWith('.wasm') ? wasmUrl : path)
    });
  }
  return occPromise;
}

/**
 * OpenCASCADE WASM spike. Analytic line/arc/cubic results remain authoritative
 * for tests until the native service is benchmarked; OCCT provides B-rep,
 * sweeps and STEP export behind the same GeometryKernel boundary.
 */
export class OccGeometryKernel extends UnimplementedGeometryKernel {
  private occ: any;

  constructor(occ: any) {
    super();
    this.occ = occ;
  }

  static async create(): Promise<OccGeometryKernel> {
    return new OccGeometryKernel(await initOcc());
  }

  override async arcLengthMm(handle: CurveHandle): Promise<number> {
    const curve = curveFromHandle(handle);
    if (curve.segment.type === 'arc' && Math.abs(curve.segment.sweepAngleRad - 2 * Math.PI) < 1e-9) {
      return this.occCircleLengthMm(curve.segment.radiusMm);
    }
    return arcLengthMm(curve);
  }

  private occCircleLengthMm(radiusMm: number): number {
    const circ = new this.occ.gp_Circ(
      new this.occ.gp_Ax2(new this.occ.gp_Pnt(0, 0, 0), new this.occ.gp_Dir(0, 0, 1)),
      radiusMm
    );
    const circleCurve = new this.occ.GC_MakeCircle(circ).Value();
    const edge = new this.occ.BRepBuilderAPI_MakeEdge(circleCurve).Edge();
    const adaptor = new this.occ.GeomAdaptor_Curve(edge);
    const discretiser = new this.occ.GCPnts_QuasiUniformDeflection(adaptor, 0.001);
    const n = discretiser.NbPoints();
    let previous = discretiser.Value(1);
    let length = 0;
    for (let i = 2; i <= n; i++) {
      const current = discretiser.Value(i);
      length += previous.Distance(current);
      previous = current;
    }
    return length;
  }
}

export async function createOccKernelIfAvailable(): Promise<OccGeometryKernel | null> {
  try {
    return await OccGeometryKernel.create();
  } catch {
    return null;
  }
}
