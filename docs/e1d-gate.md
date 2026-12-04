# E1D gate — hybrid 2D/3D viewport preview

Status: **PASS**

## Implemented

- 2D/3D viewport toggle in the expert shell
- lazy-loaded React Three Fiber 3D viewport
- sketch curves rendered as derived round-wire tubes in 3D
- tube radius driven by evaluated `wireDiameter` parameter (default 0.8 mm for preview)
- derived tessellation settings isolated in `src/app/tubeSpec.ts`
- orbit camera, grid, lighting, selection highlight
- initial bundle code-split: 3D viewport loads only when the 3D tab is opened

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 13 passed (13), Tests 41 passed (41)
npm run build      -> ✓ built in 42.84s
                     main chunk 913 kB (270 kB gzip)
                     Viewport3D chunk 947 kB (254 kB gzip), lazy loaded
```

## Boundary

The 3D tube is a derived mesh for preview only. Authoritative wire geometry remains curve objects; native OCCT sweep/Boolean/STEP work must go through `GeometryKernel` and keep a manifest when exported.
