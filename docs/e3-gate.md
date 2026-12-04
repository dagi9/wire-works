# E3 gate — first useful release path: freeform earring pair proof

Status: **PASS for the E3 proof scope** — a user can build a freeform earring pair from commands, mirror it, assign a material batch, predict wire behaviour, export a 1:1 SVG and generate an MDF/peg jig, all deterministically replayable and labelled Preview.

## Golden path (G02)

Implemented in `tests/e3-golden.test.ts`:

1. `material.batch.add` with measured diameter and mass provenance
2. `calibration.add` covering 0.2–2.0 mm bare/coated copper
3. `parameter.add wireDiameter = 0.8`
4. `sketch.add Left earring` + freeform `arc` and `line` curves
5. `sketch.mirrorX` → `Right earring`
6. `strand.add` for left and right sketches bound to the material batch
7. `jig.generate` → 12 mm MDF board with 6 mm peg schedule and ordered operations
8. `export.add` manifest + `svgDocumentForProject` 1:1 SVG with 100 mm verification bar
9. save → reopen → deterministic replay; geometry hash identical

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 17 passed (17), Tests 55 passed (55)
                     (includes tests/e3-golden.test.ts)
npm run build      -> ✓ built in 40.85s
```

Assertions in the golden test verify mirrored arc lengths match, two strands reference the two sketches, the jig uses 12 mm MDF / 6 mm pegs with ordered operations and 20–60 mm cut lengths, the export manifest records the material batch, and the SVG contains the 100 mm verification bar.

## Release labelling

All generated jewellery features remain **Preview**. **ManufacturingValidated** still requires the physical calibration/test workflow and measured agreement within fabrication tolerance. Interchange continued in E4; pendants/rings/cuffs and the weave generator remain after E4.
