# E4 gate — interchange and solid-export path

Status: **PASS for the E4 interchange scope**

## Implemented

- CSV jig/peg schedule export for every `JigBoard`:
  - `jigId,jigName,pegId,role,xMm,yMm,diameterMm,exposedLengthMm,cutLengthMm,boardThicknessMm`
- ASCII STL export from the derived round-wire preview:
  - STL carries no units, so every STL export records an `ExportManifest` with `units: mm` and a note
- STEP AP242 remains strictly behind `GeometryKernel.exportStepAp242(objectIds)`
  - tested with a fake kernel proving bytes flow and manifests replay
  - UI button runs it in a cancellable job when the OCCT WASM kernel initialises
- toolbar exports: **Export CSV**, **Export STL**, **Export STEP AP242**, plus existing JSON/SVG 1:1
- every export is recorded by `export.add` with deterministic geometry hash, units, tolerances, software/schema versions and material batch ids

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 18 passed (18), Tests 58 passed (58)
npm run build      -> ✓ built in 50.50s
```

Key tests: `tests/interchange.test.ts`.

## Boundary

Native OCCT sweep/Boolean/AP242 writing depends on the WASM kernel runtime; until then the app reports that clearly instead of emitting an unvalidated STEP. DXF/3MF and PDF packaging remain after E4.
