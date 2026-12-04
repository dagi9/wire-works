# E1B gate — geometry kernel boundary and analytic curves

Status: **PASS for E1B scope**

## Implemented

- `GeometryKernel` interface isolated from UI/document code
- analytic curve model for line, arc and cubic Bézier:
  - point, tangent, derivative, second derivative
  - signed curvature
  - arc length: analytic for line/arc, adaptive Simpson for cubic
- `AnalyticGeometryKernel` implementing the kernel interface
- OpenCASCADE WASM spike behind `OccGeometryKernel`
  - dynamic WASM loading through Vite `?url`
  - full-circle length via `gp_Circ` → `GC_MakeCircle` → edge → `GCPnts_QuasiUniformDeflection`
- WASM bundle verified in production build

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 10 passed (10), Tests 34 passed (34)
npm run build      -> ✓ built in 11.52s
                     dist/assets/opencascade.wasm-*.wasm emitted (65.9 MB)
```

## Boundary

Sweep, Boolean, STEP AP242 and native OCCT-backed trims remain later E1B/E1E work; they must stay behind `GeometryKernel`.
