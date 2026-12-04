# E1F gate — export manifests and 1:1 SVG export

Status: **PASS**

## Implemented

- `export.add` command storing an `ExportManifest` in the replayable project log
- deterministic FNV-1a geometry hash over authoritative objects (never meshes)
- manifest carries kind, file name, units, tolerance snapshot, software/schema versions, geometry hash and material batch ids
- 1:1 SVG export in millimetres with:
  - `width`/`height` in `mm`
  - sketch curves at model scale
  - 100 mm verification bar and declared print tolerance
  - title block with units and fabrication tolerance
- toolbar action **Export SVG 1:1** that downloads the SVG and records the manifest

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 15 passed (15), Tests 50 passed (50)
```

## Boundary

STEP AP242 export still must be produced by the OCCT-backed `GeometryKernel`; STL/3MF require a manifest because the file formats do not carry units.
