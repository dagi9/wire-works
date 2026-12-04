# E1E gate — material batches, calibration coverage and wire predictions

Status: **PASS**

## Implemented

- `material.batch.add` command storing supplier/product/lot/alloy/temper/surface/diameters/mass provenance
- `calibration.add` command storing material family, diameter range, surfaces, tempers and measurement ids
- deterministic replay for material and calibration commands
- command-line forms:
  - `material supplier=... product=... lot=... alloy=... temper=dead-soft surface=bare nominal=0.8 measured=0.81 mass=4.55`
  - `calibration copper 0.2 2.0 bare,coated dead-soft,half-hard`
- wire prediction policy in `src/domain/wireMechanics.ts`:
  - cut length: exact analytic centreline length; trim allowance labelled heuristic
  - minimum bend radius: temper factor × diameter; Interpolated only inside calibration coverage, Extrapolated outside the 0.2–2.0 mm target, Heuristic without batch/calibration
  - mass per metre: batch measurement is Measured; density estimate is Interpolated/Heuristic and never ManufacturingValidated without measured data
- inspector shows selected-curve cut length, minimum bend radius, mass/length, batch and calibration, with a physical-test warning when confidence requires it

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 14 passed (14), Tests 47 passed (47)
npm run build      -> ✓ built in 44.23s
```

## Boundary

Detailed calibration measurement records, fixture results, springback compensation and physical-test sign-off remain later. Predictions outside measured data must stay marked and require a test piece.
