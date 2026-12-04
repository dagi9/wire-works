# E7 gate — first useful release integration

Status: **PASS for the E7 release-candidate scope**

## Implemented and verified together

- E3 earring pair: freeform sketch → `sketch.mirrorX` → strands bound to a material batch
- E5 product families: ring, pendant with bail, open cuff — each with sketch/strand and optional jig
- E6 weave core: twill2 cuff weave with ordered crossings
- E4 interchange: SVG 1:1 with 100 mm verification bar, CSV jig schedule, manifest-carried STL, STEP boundary
- jigs: 12 mm MDF, 6 mm pegs, ordered operations, 20–60 mm cut lengths
- one release-candidate project containing all of the above replays byte-identically after save/reopen and keeps a stable geometry hash

## Evidence

`tests/e7_release.test.ts` builds: material batch + calibration + `wireDiameter` parameter + earring pair + ring + pendant + cuff + twill weave + ring/cuff jigs + svg/csv/stl export manifests, then asserts:

- `parseDocument(serializeDocument(state)).project` equals the live project
- `geometryHash` is identical after reopen
- 5 sketches, 5 strands, 1 weave, 2 jigs, 3 export manifests
- SVG contains `100 mm verification bar`; CSV has jig rows; STL starts with `solid wireworks`

Latest run:

```text
npm run typecheck  -> clean
npm test           -> Test Files 21 passed (21), Tests 65 passed (65)
npm run build      -> ✓ built in 55.03s
```

## Release labelling

Everything remains **Preview**. **ManufacturingValidated** still requires the physical calibration/test workflow and measured agreement inside fabrication tolerance. Remaining after E7: DXF/3MF/PDF packaging, desktop wrapper, curved-support weave mapping, and the ManufacturingValidated sign-off flow.
