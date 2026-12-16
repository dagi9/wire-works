# Builder 1 — App-level end-to-end journey test

## Scope

`tests/koko-app-journey.test.tsx` covers the Wave 1 App journey from piece creation through validated release. This deterministic-timing fix changed only the test and this report; no product source file was changed.

The former combined Bench refusal/evidence/promotion test was split into three focused tests. Unrelated canvas, panel, desktop-update, and export surfaces are lightweight test doubles so the real App shell, tree, CurveInspector, RelationPanel, dialogs, Bench forms, store commands, autosave, and JSON export handler remain under test without paying unrelated rendering/import cost.

## Test structure

| Test | Location | Responsibility |
|---|---|---|
| create one piece and commit one numeric curve edit per undo step | `tests/koko-app-journey.test.tsx:240` | Real Create → Pendant UI; exactly one generation command; exact undo/redo; atomic radius edit and exact undo/redo |
| commit one relation edit, undoes and redoes it, then restores the saved document | `tests/koko-app-journey.test.tsx:277` | Real tree selection and RelationPanel edit; exact undo/redo; synchronous Save/autosave flush; unmount/remount recovery |
| export the production document payload and reopens the same project | `tests/koko-app-journey.test.tsx:330` | Real File → Export project JSON handler; Blob payload; project/command/release-label evidence; production reopen |
| refuse ManufacturingValidated before physical evidence and keeps Preview | `tests/koko-app-journey.test.tsx:377` | Real Release dialog refusal; no release command; persisted feature and header remain `Preview` |
| record the complete bench evidence chain through the real forms | `tests/koko-app-journey.test.tsx:393` | Real material → calibration → fixture → measurement → specimen → accepted result forms; exact command sequence; accepted result |
| promote the evidenced feature and persists the ManufacturingValidated header label | `tests/koko-app-journey.test.tsx:448` | Real Release dialog promotion; persisted feature label; header text and `data-release-label` |

Shared setup helpers use production commands only for prerequisites outside each test's focus:

- `tests/koko-app-journey.test.tsx:130`: lightweight pendant setup.
- `tests/koko-app-journey.test.tsx:148`: minimum accepted-evidence setup for the promotion-only test.
- `tests/koko-app-journey.test.tsx:221`: direct Bench workspace action navigation.

The full evidence chain remains exercised through the real Bench forms. No `setTimeout` sleep or real-time wait was introduced. Autosave uses the existing Save flush and `wireworks.autosave.v1` payload.

## Assertion integrity

No timeout was raised. No assertion was removed or weakened.

The split retains the original checks:

- Unsupported `ManufacturingValidated` is rejected with the exact accepted-result error.
- The unsupported attempt adds no release command and leaves the feature and header at `Preview`.
- The complete Bench chain still records exactly material, calibration, fixture, measurement, specimen, and accepted result commands.
- Promotion still requires accepted evidence and persists both the feature label and header badge as `ManufacturingValidated`.
- Command counts, exact command types, edited values, undo/redo document equality, autosave footer state, export payload, and raw-command absence remain asserted.

## Verification

### Typecheck

```text
npm run typecheck
> tsc --noEmit
```

Result: PASS, zero diagnostics.

### Focused journey suite

```text
npx vitest run tests/koko-app-journey.test.tsx --maxWorkers=1 --testTimeout=5000 --reporter=verbose
```

Result: PASS, 1/1 file, 6/6 tests. Vitest wall time 13.11s; tracked test execution totaled 4.12s. The remaining wall time is fixed file import, transform, jsdom environment, and setup overhead.

| Test | Duration | Limit |
|---|---:|---:|
| create one piece and commit one numeric curve edit per undo step | 1141 ms | 5000 ms |
| commit one relation edit, undo/redo, and restore the saved document | 960 ms | 5000 ms |
| export the production document payload and reopen the same project | 361 ms | 5000 ms |
| refuse ManufacturingValidated before physical evidence and keep Preview | 238 ms | 5000 ms |
| record the complete bench evidence chain through the real forms | 1211 ms | 5000 ms |
| promote the evidenced feature and persist the ManufacturingValidated header label | 212 ms | 5000 ms |

No journey-suite timeout, assertion failure, unhandled error, or React `act(...)` warning was reported.

### Bounded contention check

```text
npx vitest run tests/koko-app-journey.test.tsx tests/koko-m1-functional-core.test.tsx tests/e29-assistant-ui.test.tsx tests/koko-workspace-ui.test.tsx --maxWorkers=2 --testTimeout=5000 --reporter=verbose
```

Result: PASS, 4/4 files, 46/46 tests in 31.47s wall time.

Journey durations under contention:

| Test | Duration | Timeout | Margin |
|---|---:|---:|---:|
| create one piece and commit one numeric curve edit per undo step | 1621 ms | 5000 ms | 3379 ms |
| commit one relation edit, undo/redo, and restore the saved document | 1224 ms | 5000 ms | 3776 ms |
| export the production document payload and reopen the same project | 506 ms | 5000 ms | 4494 ms |
| refuse ManufacturingValidated before physical evidence and keep Preview | 310 ms | 5000 ms | 4690 ms |
| record the complete bench evidence chain through the real forms | 1688 ms | 5000 ms | 3312 ms |
| promote the evidenced feature and persist the ManufacturingValidated header label | 295 ms | 5000 ms | 4705 ms |

The slowest journey case is now 1688 ms under two-worker contention, versus the previous 2128 ms isolated case that timed out at 5000 ms in the bounded full suite. The pre-existing neighbour files emitted their existing AssistantPanel/SketchView/App `act(...)` warnings; the journey file emitted none.

## Constraints observed

- Ran the focused and contention commands sequentially; no suites ran concurrently.
- Did not run the full suite; Tracker 1 owns that gate.
- Kept `--testTimeout=5000` and `--maxWorkers=2` for contention.
- Made no product-code changes, no prohibited-file changes, and no commit.

## Limitations

- jsdom does not implement a native file save, so the export test captures the Blob produced by the real File → Export project JSON handler and decodes it with `FileReader`; it does not assert an operating-system download.
- The autosave reload check uses the production autosave key and production document import/replay path after unmounting and remounting the App. It does not restart the JavaScript module graph, which is not available inside a single Vitest worker.
- A real Electron window click-through remains necessary for native download and full window-reload evidence; Builder 2's Route A journey already supplies that separate evidence.
