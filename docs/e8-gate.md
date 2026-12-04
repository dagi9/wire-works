# E8 gate — ManufacturingValidated readiness

Status: **PASS for the first E8 slice: data model, commands, measurement-aware predictions, springback, physical sign-off guard, release-label enforcement, and the analytic sweep start.**

## Implemented

1. Calibration/validation domain model in `src/domain/validation.ts`:
   - `CalibrationFixture`
   - `CalibrationMeasurement` with batch/fixture/test type/operator/specimen/raw/derived/validity
   - `PhysicalTestSpecimen`
   - `PhysicalTestResult` with expected/error/withinTolerance/accepted
   - project records extended: `fixtures`, `measurements`, `specimens`, `testResults`
2. Commands:
   - `fixture.add`
   - `calibration.measurement.add`
   - `calibration.measurement.setValidity`
   - `physicalTest.specimen.add`
   - `physicalTest.result.record`
   - `feature.setReleaseLabel`
3. Command-line entry forms:
   - `fixture Mandrels mandrel mandrels=6,8,10`
   - `measure batch=... fixture=... type=... date=... operator=... specimen=... method=... raw_x=... derived_springbackFactor=...`
   - `measure reject <msr_id> <reason>`
   - `specimen strand=... batch=... expected=... unit=mm confidence=...`
   - `test result <spc_id> value=... unit=mm accepted=true reason=...`
   - `release <feat_id> ManufacturingValidated`
4. Prediction upgrade: `WirePredictionContext.measurements` and `measurementConfidence` upgrade predictions to `Measured` when valid records exist for the batch.
5. Springback prediction: `springbackFactorPrediction` uses valid bend/mandrel records and reports `Measured`, otherwise falls back to calibration/heuristic confidence.
6. Physical sign-off guard: `physicalTest.result.record` computes error against the specimen expectation and fabrication tolerance, and refuses to accept results outside tolerance.
7. Release-label guard: `feature.setReleaseLabel` to `ManufacturingValidated` requires an accepted physical result for the feature/strand or its material batch; heuristic-only projects are rejected.
8. E8 tests: `tests/e8-validation.test.ts`.
9. Release-candidate coverage: E8 tests build a ring product with jig, prove heuristic-only release is blocked, then prove an accepted measured path can label the strand feature `ManufacturingValidated`.
10. Analytic sweep start behind the kernel: `AnalyticGeometryKernel.sweepSolid` returns deterministic solid handles; `tests/g01-sweep.test.ts` covers the G01 path/length side.

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 23 passed (23), Tests 70 passed (70)
npm run build      -> ✓ built in 59.88s
```

## Boundary

This is the first E8 slice. Still required before any real ManufacturingValidated release: full UI forms for bench entry, richer springback models from real measurements, external STEP/solid verification, and a physical artifact accepted inside fabrication tolerance.
