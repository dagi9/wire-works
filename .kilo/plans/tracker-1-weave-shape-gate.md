# Tracker 1 — M5 “Weave from the drawing” independent gate

**Date:** 2026-12-18  
**Repository:** `C:\Users\mahea\Documents\wire-works`  
**Plan:** `.kilo/plans/pm-weave-shape-plan.md`  
**Scope:** independent gate of the Builder 1 engine/document/canvas implementation and Builder 2 Weave-panel implementation. No product source was edited by Tracker 1. No commit, branch, tag, or Git write command was used.

## Verdict

**FAIL — do not self-approve or release this round yet.**

The production build and the real Electron maker journey pass, and the new rectangular fill is visibly a filled woven grid rather than boundary hoops. The bounded suite is nevertheless red: **1 of 81 test files failed and 1 of 1,063 tests failed**. The failure is a deterministic legacy-plain outline-panel expectation and is tied to the shape factory silently forcing `twill2` for every new shape.

**Tree-stability warning:** `src/features/weave/engine/geometry/shapeFillWeave.ts` changed under the gate after the first required run and after the first passing journey (199-line bbox implementation → 426-line contour-interval implementation). Tracker 1 posted a board HOLD and reran every required command on the current tree. The **current-tree rerun below is authoritative**; the earlier run is retained only as an audit trail.

## Gate matrix — plan §6

| # | Acceptance criterion | Verdict | Authoritative current-tree evidence |
|---|---|---|---|
| 1 | Typecheck and production build green | **PASS** | `npm run typecheck`: exit 0, 28.901 s wall. `npm run build`: exit 0, 107.854 s wall; Vite built 1,815 modules in 1m 12s. |
| 2 | Bounded full suite green | **FAIL** | `npx vitest run --maxWorkers=2 --testTimeout=5000`: exit 1; **80 passed + 1 failed test files (81)**; **1,062 passed + 1 failed tests (1,063)**; Vitest duration 362.88 s, wall 368.619 s. Failure is detailed under D1. |
| 3 | Fill geometry tests exist and pass | **PASS** | `tests/koko-weave-engine-fill.test.ts`: **1/1 file, 8/8 tests**, exit 0, 16.362 s wall. Tests cover derived 16×21 counts, 336 crossings, per-wire inset, plain flags, small-shape rejection, concave handling, and legacy outline equality. |
| 4 | Recipes without `layout` preserve legacy outline geometry; fixtures load unchanged | **PASS** | Focused fill suite legacy test passes; `tests/koko-m1-compatibility.test.tsx`: **1/1 file, 6/6 tests**, exit 0, 13.500 s wall. Legacy branch is selected when `layout !== 'fill'` at `src/features/weave/engine/recipe.ts:647-667`; the equality assertion is at `tests/koko-weave-engine-fill.test.ts:185-202`. |
| 5 | Panel payload/preview/error tests | **FAIL** | Focused `tests/weave-v5-shape-ui.test.tsx`: **14 passed + 1 failed (15)**, exit 1, 18.044 s wall. Payload, preview parity, layout choice, and inline-error cases exist, but the file is not green because D1 is in the same panel surface. |
| 6 | Real-app fill evidence | **PASS** | Real built Electron app driven over CDP: exit 0, 16.437 s wall. Created `layout=fill`, **16 base wires × 21 weaving passes = 336 crossings**, **0 stations**. Screenshots show a filled 2D grid and filled 3D grid, not stacked boundary hoops. |

## Exact commands and results

Commands were run sequentially; no suites ran concurrently.

### Authoritative current-tree rerun

| Command | Exit | Wall time | Result |
|---|---:|---:|---|
| `npm run typecheck` | 0 | 28.901 s | `tsc --noEmit`; PASS |
| `npx vitest run --maxWorkers=2 --testTimeout=5000` | 1 | 368.619 s | **FAIL** — 80/81 files passed; 1,062/1,063 tests passed; Vitest duration 362.88 s |
| `npm run build` | 0 | 107.854 s | PASS; `vite build`, 1,815 modules, Vite 1m 12s |
| `npx vitest run tests/koko-weave-engine-fill.test.ts --maxWorkers=2 --testTimeout=5000` | 0 | 16.362 s | PASS — 1 file, 8 tests |
| `npx vitest run tests/koko-m1-compatibility.test.tsx --maxWorkers=2 --testTimeout=5000` | 0 | 13.500 s | PASS — 1 file, 6 tests |
| `npx vitest run tests/weave-v5-shape-ui.test.tsx --maxWorkers=2 --testTimeout=5000` | 1 | 18.044 s | **FAIL** — 14 passed, 1 failed |
| `node --check scripts/ui-smoke/weave-repro.cjs` | 0 | not timed | PASS |
| `node scripts/ui-smoke/weave-repro.cjs` | 0 | 16.437 s | PASS — real built Electron/CDP maker journey |

### Superseded first-tree run

These commands were also run, in the required order, before the concurrent source change was detected:

| Command | Exit | Wall time | Result at that tree |
|---|---:|---:|---|
| `npm run typecheck` | 0 | 10.305 s | PASS |
| `npx vitest run --maxWorkers=2 --testTimeout=5000` | 1 | 85.407 s | FAIL — 80/81 files; 1,076/1,077 tests; Vitest duration 63.30 s |
| `npm run build` | 0 | 36.106 s | PASS; 1,813 modules; Vite 28.16 s |
| `npx vitest run tests/koko-weave-engine-fill.test.ts --maxWorkers=2 --testTimeout=5000` | 0 | 12.269 s | PASS — 8 tests |
| `npx vitest run tests/koko-m1-compatibility.test.tsx --maxWorkers=2 --testTimeout=5000` | 0 | 13.210 s | PASS — 6 tests |
| `npx vitest run tests/weave-v5-shape-ui.test.tsx --maxWorkers=2 --testTimeout=5000` | 1 | 19.286 s | FAIL — 14/15 |
| `node --check scripts/ui-smoke/weave-repro.cjs` | 0 | not timed | PASS |
| `node scripts/ui-smoke/weave-repro.cjs` | 0 | 13.685 s | PASS |

The required bounded-suite result on the authoritative current tree is compared with the 2.1.0 known-good baseline:

- Baseline: **80 test files, 1,051 tests, all green**.
- Current: **81 test files, 1,063 tests; 80 files/1,062 tests green, 1 file/1 test red**.
- Delta: **+1 test file, +12 tests**, with the single new failure described below.

## D1 — HIGH — bounded suite is red; shape creation ignores the requested interlacement

**Failure:** `tests/weave-v5-shape-ui.test.tsx > weave panel — the woven shape > keeps the command sequence for a fixed editing script`.

**Assertion:** expected flip state `"U"`, received `"D"` at `tests/weave-v5-shape-ui.test.tsx:351:10`; the expected object is at `tests/weave-v5-shape-ui.test.tsx:359`.

**First relevant stack line:** `tests/weave-v5-shape-ui.test.tsx:351:10`.

**Root evidence:**

- The fixture requests legacy `pattern: 'plain'` with `layout: 'outline'` at `tests/weave-v5-shape-ui.test.tsx:40-41`.
- `buildShapeWeave` discards the requested source and hard-codes `{ kind: 'library', patternId: 'twill2' }` at `src/features/weave/engine/shapeWeaveFactory.ts:10-12`.
- Both document shape creation paths call that factory at `src/document/commands.ts:2533-2545` and `src/document/commands.ts:2646-2652`.
- The panel hard-codes `pattern: 'twill2'` at `src/app/panels/weavePanel.tsx:623` and `src/app/panels/weavePanel.tsx:649`.
- The CLI still parses a shape `pattern` at `src/app/commandLine.ts:1274`, but the document path above does not preserve it.

This violates plan §4.2/§4.3’s chosen-pattern contract and is the direct cause of the red suite. It is also a functional compatibility regression for explicit plain shape creation, not merely a stale assertion.

**Required disposition:** PM must choose either (a) honor `plain`/`twill2` through the unified factory and all panel/CLI/document paths, or (b) formally make `twill2` the only supported shape pattern, remove/clarify the misleading plain CLI input, and update the legacy-plain fixture expectation. The current half-implemented contract is not releasable.

## D2 — MEDIUM — actual fill spacing is smaller than the specified spacing `d`

The plan specifies spacing `d = max(baseWire + clearance, 2)` and derives counts from that spacing. The current implementation derives counts from `d` at `src/features/weave/engine/geometry/shapeFillWeave.ts:224-246`, but redistributes those counts across the *trimmed* available spans at `src/features/weave/engine/geometry/shapeFillWeave.ts:194-199`, `src/features/weave/engine/geometry/shapeFillWeave.ts:312-317`, and `src/features/weave/engine/geometry/shapeFillWeave.ts:329-334`. For the real 40×30 mm journey with `d = 2 mm`, this yields:

- 16 base wires over 29 mm available → **1.933 mm** actual spacing;
- 21 weaving passes over 39 mm available → **1.950 mm** actual spacing.

The current tests assert counts and containment but not actual spacing (`tests/koko-weave-engine-fill.test.ts:52-76`). PM must decide whether the contract is exact spacing `d` (counts must be adjusted to the trimmed span) or count-derived uniform spacing; the two are not equivalent.

## D3 — MEDIUM — visible Base wires/Stations controls are ignored by selection fill

For a drawn-shape selection, the panel visibly shows **Base wires 8** and **Stations 6** before creation (`.kilo/evidence/weave-fill/04-woven-shape-fill-panel-before-creation.png`; driver JSON records both). The creation payload still carries those legacy counts at `src/app/panels/weavePanel.tsx:474-487`, but fill geometry derives 16 base wires and 21 weaving passes from the outline/spacing at `src/features/weave/engine/geometry/shapeFillWeave.ts:224-268`; the payload counts do not control the result.

PM must decide whether to hide/re-label these fields in selection-fill mode or show the derived counts before creation. Leaving editable-looking values that have no effect is misleading.

## Real-app maker journey

Driver: `scripts/ui-smoke/weave-repro.cjs`  
Authoritative machine-readable evidence: `.kilo/evidence/weave-fill/weave-repro-2026-12-17T23-05-46-423Z.json` (`status: passed`)

Journey performed against the current rebuilt Electron app over CDP:

1. New project and sketch.
2. Created a rectangle through the Create menu (four drawn line entities).
3. Selected all four drawn segments.
4. Opened **Weave** → **New weave** → Technique **Woven shape** → Shape **the curves you drew**.
5. Confirmed **Fill the shape (recommended)** was selected and **Wrap the outline** was not.
6. Created the woven shape.
7. Inspected 2D, then opened the real 3D viewport.

Observed result:

- recipe `layout`: `fill`;
- 16 base strands, 21 weaving strands, 336 crossings;
- 0 outline stations;
- DOM: 16 `[data-testid="weave-fill-base"]`, 21 `[data-testid="weave-fill-weft"]`;
- 2D and 3D both visibly show a filled woven grid bounded by the drawn rectangular contour, **not a stack of boundary hoops**;
- final command count: 3.

### Screenshots

- Panel before creation, with mode control visible: `.kilo/evidence/weave-fill/04-woven-shape-fill-panel-before-creation.png`
- Result after creation, 2D: `.kilo/evidence/weave-fill/05-woven-shape-fill-created-2d.png`
- Result after creation, 2D detail: `.kilo/evidence/weave-fill/06-woven-shape-fill-2d-detail.png`
- Result after creation, real 3D view: `.kilo/evidence/weave-fill/07-woven-shape-fill-created-3d.png`
- Final app state: `.kilo/evidence/weave-fill/08-woven-shape-fill-final.png`
- Supporting rectangle/selection evidence: `.kilo/evidence/weave-fill/02-rectangle-created.png`, `.kilo/evidence/weave-fill/03-rectangle-selected.png`

## Protected-contract audit

**PASS.** Tracker 1 ran `git diff --exit-code HEAD -- build/icon.png build/icon.ico public/splash.html src/app/HelpPanel.tsx src/app/AssistantPanel.tsx src/app/App.tsx src/domain/project.ts src/document/autosave.ts electron`; exit **0**.

- App id `com.dagi9.wireworks`: `electron-builder.yml:1`.
- Product name `koko wire works`: `electron-builder.yml:2`; shortcut name: `electron-builder.yml:33`.
- Artifact pattern `koko-wire-works-Setup-${version}-${arch}.${ext}`: `electron-builder.yml:36`.
- HTML title `koko wire works`: `index.html:6`.
- Brand PNG/ICO: protected diff exit 0.
- Guide heading/button and help dialog surface: unchanged (`src/app/App.tsx:772`, `src/app/HelpPanel.tsx:218`).
- Assistant dialog semantics/labels: unchanged (`src/app/AssistantPanel.tsx:445-447`).
- Splash markup: unchanged (`public/splash.html:49-57`).
- Workspace classes: unchanged (`src/app/App.tsx:570-573`, `src/app/App.tsx:1327`).
- Command envelope `{seq, command}`: unchanged (`src/document/commands.ts:811-814`).
- `PROJECT_SCHEMA = 'wireworks.project/0.1'`: unchanged (`src/domain/project.ts:7`).
- Storage keys: unchanged — `wireworks.config.v1` (`src/platform/config.ts:25`), `wireworks.library.v1` (`src/platform/libraryStorage.ts:18`), `wireworks.ai.v1` (`src/platform/aiSettingsStorage.ts:16`), `wireworks.autosave.v1` (`src/document/autosave.ts:4`).
- IPC channels/preload bridge: `electron/` unchanged.
- No new command type was introduced. The M5 diff adds only optional `layout?: 'fill' | 'outline'` fields to the existing `weave.generate` and `weave.convert` unions (`src/document/commands.ts:478`, `src/document/commands.ts:503`).

## Warnings

- The full bounded suite is not green; no self-approval is permitted.
- Product source changed during the gate. The report’s authoritative evidence is the complete current-tree rerun; any further source change invalidates it and requires another sequential rerun.
- The authoritative suite/build wall times were much slower than the first run (368.619 s and 107.854 s), consistent with concurrent host activity; this is a timing warning, not a gate verdict change.
- The real-app journey is strong evidence for the required 40×30 rectangle fill, but it does not prove exact spacing or resolve the visible-but-ignored panel counts.
- The final journey evidence is retained under `.kilo/evidence/weave-fill/`; earlier diagnostic runs were overwritten by the driver’s evidence-directory reset, leaving the authoritative passing run only.
- No protected contract or legacy fixture load failure was observed.

---

# RE-RUN after D1/D2/D2b/D3 fixes

**Date:** 2026-12-18  
**Verdict:** **PASS — Tracker 1 independent gate is green. No remaining product defect found.**

The earlier FAIL section above is retained unchanged as history. The PM plan’s §6.1–§6.7 pass on the final tree. **§6.8 is not yet evidenced:** `.kilo/plans/researcher-1-weave-shape-audit.md` did not exist when this re-run began or ended, so Researcher 1’s independent audit/high-finding cross-check remains pending. Tracker 1 does not self-approve the overall round or commit; the PM should wait for the §6.8 audit before committing.

## Exact re-run commands

All suites were run sequentially, one command at a time.

| Command | Exit | Wall time | Exact result |
|---|---:|---:|---|
| `npm run typecheck` | 0 | 30.983 s | PASS; `tsc --noEmit`, 0 diagnostics |
| `npx vitest run --maxWorkers=2 --testTimeout=5000` | 0 | 372.665 s | PASS; **81/81 test files**, **1,071/1,071 tests**; Vitest duration 366.82 s |
| `npm run build` | 0 | 93.896 s | PASS; `tsc --noEmit && vite build`; 1,815 modules; Vite 54.15 s |
| `node scripts/ui-smoke/weave-repro.cjs` | 0 | 15.106 s | PASS; first final-tree journey run |
| `node --check scripts/ui-smoke/weave-repro.cjs` | 0 | not timed | PASS |
| `node scripts/ui-smoke/weave-repro.cjs` | 0 | 16.532 s | PASS; authoritative run with complete panel/finding evidence |
| `npx vitest run tests/weave-v5-shape-ui.test.tsx --maxWorkers=2 --testTimeout=5000` | 0 | 21.582 s | PASS; **1/1 file, 19/19 tests**; Vitest duration 15.45 s |
| `npx vitest run tests/koko-weave-engine-fill.test.ts --maxWorkers=2 --testTimeout=5000` | 0 | 13.475 s | PASS; **1/1 file, 11/11 tests**; Vitest duration 8.71 s |
| `npx vitest run tests/koko-m1-compatibility.test.tsx --maxWorkers=2 --testTimeout=5000` | 0 | 13.257 s | PASS; **1/1 file, 6/6 tests**; Vitest duration 8.63 s |

Baseline comparison: 2.1.0 known-good was **80 files / 1,051 tests, all green**. Final-tree re-run is **81 files / 1,071 tests, all green** (**+1 file, +20 tests**, no failures).

## Plan §6.1–§6.8

| Criterion | Verdict | Evidence |
|---|---|---|
| §6.1 typecheck/build | **PASS** | Typecheck exit 0; build exit 0. |
| §6.2 bounded suite | **PASS** | 81/81 files and 1,071/1,071 tests green with the required bounded command. |
| §6.3 engine fill geometry | **PASS** | Focused fill suite 11/11; 40×30 rectangle with 1.2 mm wires derives 15 base wires × 20 passes = 300 crossings; all points/surfaces are contained; pattern flags match the selected matrix. |
| §6.4 legacy tests/validation | **PASS** | Focused compatibility 6/6; legacy fill suite 11/11; recipe without `layout` equals explicit outline geometry; saved fixtures load unchanged; closed-contour error remains unchanged. |
| §6.5 panel tests | **PASS** | Focused UI suite 19/19; payload, preview parity, plain/twill2 parity, layout dispatch, derived counts, hidden count inputs, and inline error are covered. |
| §6.6 real-app evidence | **PASS** | Built Electron/CDP journey exit 0; fill layout, 15×20, 300 crossings, 0 stations; 2D/3D visibly filled; panel evidence shows derived counts and hidden inputs. |
| §6.7 Tracker 1 gate | **PASS** | This re-run: typecheck, bounded suite, build, focused tests, protected-contract audit, and real-app journey all green. |
| §6.8 Researcher 1 audit | **PENDING — FILE ABSENT** | `.kilo/plans/researcher-1-weave-shape-audit.md` was absent at re-run time. No HIGH findings could be cross-checked; this report does not waive §6.8. |

## D1/D2/D2b/D3 verification

### D1 — requested interlacement honoured: PASS

- Factory signature is `buildShapeWeave(params, { name, weaveId, pattern? })`, and the source records `options.pattern ?? 'twill2'` at `src/features/weave/engine/shapeWeaveFactory.ts:7-15`.
- `weave.generate` passes `command.pattern` at `src/document/commands.ts:2533-2538`; `weave.convert` passes it at `src/document/commands.ts:2650-2654`.
- Panel preview passes its selected pattern at `src/app/panels/weavePanel.tsx:509`; creation payload paths are covered by the focused UI tests.
- Engine pattern coverage passes plain fill, default twill2 fill, and plain outline at `tests/koko-weave-engine-fill.test.ts:180-204`.
- The previously failing plain edit expectation is now green: focused UI suite 19/19; the expected flip remains `state: 'U'` at `tests/weave-v5-shape-ui.test.tsx:359`.

### D2 — exact spacing and centred group: PASS

- `positions` uses the exact centre offset `(extent - (count - 1) * spacingMm) / 2` at `src/features/weave/engine/geometry/shapeFillWeave.ts:200-205`.
- Spacing is `nestStepMm ?? max(baseWireMm + clearanceMm, 2)` at `src/features/weave/engine/geometry/shapeFillWeave.ts:245` and `:273`.
- Focused engine test asserts every adjacent base/pass difference is exactly 2 mm and both groups are centred at `tests/koko-weave-engine-fill.test.ts:79-94`.
- Journey JSON records all 14 base gaps and all 19 pass gaps as exactly `2` mm.

### D2b — inset-aware counts and containment: PASS

- Counts are `floor((shortExtent - baseWireMm) / d) + 1` and `floor((longExtent - weaveWireMm) / d) + 1` at `src/features/weave/engine/geometry/shapeFillWeave.ts:247-248` and `:274-275`.
- 40×30 mm, 1.2 mm wires, d=2 mm therefore derives **15 × 20 = 300 crossings**, not 16 × 21.
- Focused engine containment test passes at `tests/koko-weave-engine-fill.test.ts:96-140`.
- Journey JSON records lateral centreline clearance **1.0 mm**, wire-end inset **0.6 mm**, and minimum surface margin `-3.33e-16 mm` (floating-point zero within the driver’s `-1e-9` tolerance). No wire surface crosses the outline.

### D3 — fill panel hides ignored inputs and shows derived counts: PASS

- Fill mode renders the count inputs only in outline mode at `src/app/panels/weavePanel.tsx:1132-1136`.
- Fill preview renders `weave-shape-derived-counts` at `src/app/panels/weavePanel.tsx:1241-1243`.
- Focused UI test verifies hidden Base wires/Stations in fill, the derived-count text, and their return in outline mode at `tests/weave-v5-shape-ui.test.tsx:420-446`.
- Journey JSON records `derivedCounts: "15 base wires × 20 passes"`, `baseWiresInputVisible: false`, and `stationsInputVisible: false`.

## Authoritative real-app journey

JSON: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T00-31-20-883Z/weave-repro-2026-12-18T00-31-20-883Z.json` (`status: passed`)

Journey: new project/sketch → 40×30 mm rectangle → select four drawn segments → Weave → New weave → Woven shape → the curves you drew → Fill the shape (recommended) → 1.2 mm/1.2 mm wires → Create woven shape → 2D inspection → real 3D viewport.

Observed:

- `layout: fill`, pattern `twill2`;
- 15 base strands, 20 weaving strands, **300 crossings**, **0 stations**;
- DOM: 15 fill-base elements and 20 fill-weft elements;
- every base and weaving-pass gap exactly 2 mm;
- lateral clearance 1.0 mm, end inset 0.6 mm, minimum surface margin at floating-point zero (no crossing);
- 2D and 3D both visibly show a filled grid, not stacked boundary hoops.

Fresh evidence:

- Panel mode controls: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T00-31-20-883Z/04-woven-shape-fill-panel-before-creation.png`
- Panel derived-count line with count inputs hidden: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T00-31-20-883Z/04b-woven-shape-fill-derived-counts.png`
- 2D filled result: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T00-31-20-883Z/05-woven-shape-fill-created-2d.png`
- 2D detail: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T00-31-20-883Z/06-woven-shape-fill-2d-detail.png`
- 3D filled result: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T00-31-20-883Z/07-woven-shape-fill-created-3d.png`
- Advisory design-health warning: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T00-31-20-883Z/08-woven-shape-fill-design-finding.png`
- Final state: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T00-31-20-883Z/09-woven-shape-fill-final.png`

Earlier evidence was preserved. The first final-tree journey remains at `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T00-29-13-889Z/`; the authoritative run above adds the derived-count and design-health screenshots.

## Protected contracts and command scope: PASS

Protected diff audit command:

`git diff --exit-code HEAD -- build/icon.png build/icon.ico public/brand/koko-mark.png public/splash.html src/app/HelpPanel.tsx src/app/AssistantPanel.tsx src/app/App.tsx src/domain/project.ts src/document/autosave.ts electron`

Exit 0. Therefore appId/product/shortcut/artifact/title/brand/Guide/Assistant/splash/workspace/schema/storage/IPC surfaces are unchanged. The command-envelope diff contains only two optional `layout` fields on existing `weave.generate`/`weave.convert` unions (`src/document/commands.ts:478`, `:503`); **no new command type** was introduced. The `{seq, command}` envelope remains at `src/document/commands.ts:811-814`.

## Remaining defects

**None found in the Tracker 1 re-run.**

Warnings:

- §6.8 remains pending because the Researcher 1 audit file is absent; the PM must wait for it and review any HIGH findings before committing.
- Design health reports the expected advisory “Woven panel is not verified” warning: panel height, pick pitch, and dive gap are predictions until bench verification. This is explicitly allowed by plan §3.6/§4.3 and is not a manufacturing-verification claim.
- Vite retains the pre-existing large-chunk warning; no build warning blocks this round.
- The bounded suite and build were slow on the shared host (366.82 s Vitest duration; 54.15 s Vite), but all tests/builds completed green.

## Working-tree changed-file inventory / commit scope

### M5 source, test, plan, driver, and Tracker-1 evidence

Tracked modifications:

- `src/app/SketchView.tsx`
- `src/app/commandLine.ts`
- `src/app/panels/weavePanel.tsx`
- `src/document/commands.ts`
- `src/features/weave/coreProvider.ts`
- `src/features/weave/engine/geometry/solve.ts`
- `src/features/weave/engine/recipe.ts`
- `tests/weave-v5-shape-document.test.ts`
- `tests/weave-v5-shape-ui.test.tsx`

Untracked M5 files:

- `src/features/weave/engine/geometry/shapeFillWeave.ts`
- `src/features/weave/engine/shapeWeaveFactory.ts`
- `tests/koko-weave-engine-fill.test.ts`
- `scripts/ui-smoke/weave-repro.cjs`
- `.kilo/plans/pm-weave-shape-plan.md`
- `.kilo/plans/tracker-1-weave-shape-gate.md`
- `.kilo/research/weave-maker-experience.md`
- `.kilo/research/weave-pipeline-map.md`
- `.kilo/evidence/weave-fill/` (old root evidence plus both preserved Tracker-1 re-run directories)

### Other pre-existing/unrelated working-tree files (not M5 commit scope)

`git status --short --untracked-files=all` also reports the following unrelated families; the PM should not include them in the M5 commit without a separate decision:

- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-44-13-464Z.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-45-20-423Z.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-51-46-027Z-*` and `.json`/`.json` export
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-53-23-072Z-*` and `.json`/`.json` export
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T05-12-22-221Z-*` and `.json`/`.json` export
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T05-59-31-522Z-*` and `.json`/`.json` export
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-14-02-710Z-*` and `.json`/`.json` export
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-16-22-018Z.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-29-05-656Z-*` and `.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-34-41-754Z-*` and `.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-*` and `.json`/`.json` export
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-16-03-559Z-*` and `.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-39-36-744Z-*` and `.json`/`.json` export
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-43-36-935Z-*` and `.json`
- `.kilo/evidence/weave-repro/` (the earlier diagnostic directory)
- `.kilo/plans/researcher-1-installed-release-smoke.md`
- `.kilo/plans/tracker-3-release-pipeline-audit.md`
- `.kilo/plans/tracker-3-release-verification.md`
- `clear-caches.bat`

No Git write command, commit, branch, tag, reset, checkout, stash, or add was performed by Tracker 1.

---

# FINAL RE-RUN after F1–F4

**Date:** 2026-12-18  
**Verdict:** **FAIL — the bounded suite/build are green and F1/F3/F4 are resolved, but the mandatory real-app journey exits non-zero because the fill preview still reports stale derived counts.**

The earlier FAIL and PASS sections remain as history. This section records the final F1–F4 tree only.

## Exact commands and results

Commands were run sequentially; no suites ran concurrently.

| Command | Exit | Wall time | Exact result |
|---|---:|---:|---|
| `npm run typecheck` | 0 | 34.424 s | PASS; `tsc --noEmit`, 0 diagnostics |
| `npx vitest run --maxWorkers=2 --testTimeout=5000` | 0 | 375.892 s | PASS; **81/81 test files**, **1,076/1,076 tests**; Vitest duration 370.30 s |
| `npm run build` | 0 | 107.586 s | PASS; `tsc --noEmit && vite build`; 1,815 modules; Vite 1m 9s |
| `node scripts/ui-smoke/weave-repro.cjs` | 1 | 29.509 s | FAIL — first final-tree journey timed out waiting for the expected 15×20 derived line |
| `node --check scripts/ui-smoke/weave-repro.cjs` | 0 | not timed | PASS |
| `node scripts/ui-smoke/weave-repro.cjs` | 1 | 7.807 s | FAIL — diagnostic run exposed `8 base wires × 6 passes` |
| `node --check scripts/ui-smoke/weave-repro.cjs` | 0 | not timed | PASS |
| `node scripts/ui-smoke/weave-repro.cjs` | 1 | 17.717 s | **Authoritative complete journey — creation/geometry/2D/3D passed, acceptance check failed on stale panel counts** |
| `npx vitest run tests/koko-weave-engine-fill.test.ts --maxWorkers=2 --testTimeout=5000` | 0 | 16.755 s | PASS; **1/1 file, 14/14 tests**; Vitest duration 9.23 s |
| `npx vitest run tests/weave-v5-shape-ui.test.tsx --maxWorkers=2 --testTimeout=5000` | 0 | 19.416 s | PASS; **1/1 file, 20/20 tests**; Vitest duration 14.77 s |
| `npx vitest run tests/weave-v5-shape-document.test.ts --maxWorkers=2 --testTimeout=5000` | 0 | 12.599 s | PASS; **1/1 file, 15/15 tests**; Vitest duration 7.63 s |
| `npx vitest run tests/koko-m1-compatibility.test.tsx --maxWorkers=2 --testTimeout=5000` | 0 | 17.858 s | PASS; **1/1 file, 6/6 tests**; Vitest duration 12.78 s |

Baseline comparison: 2.1.0 known-good was **80 files / 1,051 tests, all green**. Final-tree suite is **81 files / 1,076 tests, all green** (**+1 file, +25 tests**).

## Acceptance §6.1–§6.8

| Criterion | Verdict | Evidence |
|---|---|---|
| §6.1 typecheck/build | **PASS** | Both exit 0. |
| §6.2 bounded suite | **PASS** | 81/81 files and 1,076/1,076 tests green. |
| §6.3 engine fill geometry | **PASS** | Focused engine 14/14; exact counts/spacing, containment, diagonal/arc clearance, non-realisable rejection, and large-outline performance pass. |
| §6.4 legacy tests/validation | **PASS** | Compatibility 6/6; engine legacy test passes; absent `layout` still selects outline; fixtures load unchanged. |
| §6.5 panel tests | **PASS** | Focused UI 20/20; payload/preview/error/derived-count/hidden-input cases pass in the test harness. |
| §6.6 real-app evidence | **FAIL** | Built Electron/CDP journey exits **1**. Creation geometry is correct, but the maker-visible derived line is `8 base wires × 6 passes`, not `15 base wires × 20 passes`; the acceptance step records a failure. |
| §6.7 Tracker 1 gate | **FAIL** | Mandatory journey failed; no self-approval. |
| §6.8 Researcher 1 audit | **PASS as audit; cross-check exposes residual F2 count defect** | `.kilo/plans/researcher-1-weave-shape-audit.md` exists and was read. F1/F3/F4 are resolved; F2’s concave rejection is resolved, but its count-consistency subfinding remains as D4 below. |

## F1–F4 and audit cross-check

### F1 — per-point half-diameter clearance: PASS

- Exact per-edge forbidden intervals and both-end trimming are implemented at `src/features/weave/engine/geometry/shapeFillWeave.ts:225-333`.
- Prepared edge bounds and the bounded 48-step searches are present at `src/features/weave/engine/geometry/shapeFillWeave.ts:72-95`, `:149-263`, `:279-307`.
- The diagonal/arc centreline test passes at `tests/koko-weave-engine-fill.test.ts:189-207`.
- Focused engine suite: 14/14 green.

### F2 — non-realisable grid error and panel action: PARTIAL / COUNT SUBFINDING REMAINS

Resolved parts:

- Split or missing straight-wire intervals return error `shape-fill-not-realizable`, zero strands, and zero crossings at `src/features/weave/engine/geometry/shapeFillWeave.ts:471-497`.
- The maker-readable “use Wrap the outline” message is present at `src/features/weave/engine/geometry/shapeFillWeave.ts:474-478`.
- The panel exposes the error at `src/app/panels/weavePanel.tsx:523-525`, `:1270-1277` and blocks creation at `src/app/panels/weavePanel.tsx:627-633`.
- Concave rejection test passes at `tests/koko-weave-engine-fill.test.ts:238-246`; focused UI suite is 20/20.

Remaining count defect: see D4 below.

### F3 — bounded clearance performance: PASS

- Per-wire 4,000-sample/full-polygon scanning is replaced with prepared edge bounds and bounded searches at `src/features/weave/engine/geometry/shapeFillWeave.ts:83-95`, `:225-263`, `:298-307`.
- The 200-point/40×40 test passes under the two-second ceiling at `tests/koko-weave-engine-fill.test.ts:248-264`; Builder 1 reported ~28.4 ms.
- Focused engine suite: 14/14 green.

### F4 — duplicate conversion curve ids: PASS

- Duplicate ids are rejected before selection-set construction at `src/document/commands.ts:2591-2592` with `Duplicate curve id in conversion selection: <id>`.
- The command-level test passes at `tests/koko-weave-engine-fill.test.ts:393-424`; focused engine suite is 14/14 green.

### Researcher 1 audit cross-check

Audit file: `.kilo/plans/researcher-1-weave-shape-audit.md`

- Audit HIGH F1 (half-radius clearance): **resolved**.
- Audit MEDIUM F2 (grid integrity/count consistency): **grid-integrity/error behavior resolved; count-consistency subfinding remains** as D4.
- Audit MEDIUM F3 (performance): **resolved**.
- Audit LOW F4 (duplicate conversion ids): **resolved**.
- Audit LOW F5 (test gaps): **partially resolved**. Tests now cover default/2 mm spacing, diagonal/arc clearance, concave rejection, duplicate ids, and large sampled outlines. A direct command-level too-small-shape rejection test is still absent; engine-only coverage is at `tests/koko-weave-engine-fill.test.ts:219-236` (see D5).

## Authoritative real-app journey

JSON: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T01-59-59-289Z/weave-repro-2026-12-18T01-59-59-289Z.json`

Journey result: **exit 1**, `status: failed`, with all geometry steps passed and the final “Journey acceptance checks” step failed.

Observed geometry:

- fill layout, pattern twill2;
- created object: **15 base strands × 20 weaving strands = 300 crossings**, 0 stations;
- every base and weaving-pass gap exactly 2 mm;
- lateral centreline clearance 1.0 mm; end inset 0.6 mm;
- minimum surface margin `2.275957200481571e-14` mm (floating-point zero within the driver tolerance): nothing outside the drawn shape;
- 2D and 3D both visibly show a filled grid, not boundary hoops;
- Base wires/Stations inputs remain hidden.

Observed panel mismatch:

- `derivedCounts: "8 base wires × 6 passes"` instead of `15 base wires × 20 passes`;
- the 8×6 interlacement preview and derived count disagree with the created 15×20 weave.

Fresh screenshots:

- Panel before creation: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T01-59-59-289Z/04-woven-shape-fill-panel-before-creation.png`
- Panel derived-count line showing the incorrect 8×6 counts: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T01-59-59-289Z/04b-woven-shape-fill-derived-counts.png`
- 2D filled result: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T01-59-59-289Z/05-woven-shape-fill-created-2d.png`
- 2D detail: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T01-59-59-289Z/06-woven-shape-fill-2d-detail.png`
- 3D filled result: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T01-59-59-289Z/07-woven-shape-fill-created-3d.png`
- Advisory design-health warning: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T01-59-59-289Z/08-woven-shape-fill-design-finding.png`
- Final state: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T01-59-59-289Z/09-woven-shape-fill-final.png`

Earlier evidence was preserved, including the failing diagnostic runs `tracker-1-rerun-2026-12-18T01-54-39-098Z/` and `tracker-1-rerun-2026-12-18T01-57-49-064Z/`.

## Remaining defects

### D4 — MEDIUM — fill preview/derived counts still use the stale recipe matrix

**Evidence:** authoritative journey JSON lines 58-69 report `derivedCounts: "8 base wires × 6 passes"` while lines 75-126 report the created weave as 15×20/300 with exact spacing and containment.

**Root cause:**

- `buildRecipe` builds `recipe.matrix` directly from the legacy `params.endCount`/`params.pickCount` at `src/features/weave/engine/recipe.ts:335-337` (selection form defaults 8/6).
- Fill solving derives the correct 15/20 matrix later at `src/features/weave/engine/recipe.ts:648-660`, but does not update the stored recipe matrix used by the panel.
- The panel reads `preview.shapeWeave.recipe?.matrix.endCount/pickCount` at `src/app/panels/weavePanel.tsx:1261-1263`, so it displays 8×6.
- The created object’s `warpCount`/`weftCount` and solved weave are correct (15/20), so preview and product disagree.

This is the same count-consistency issue called out in Researcher 1 F2 and the PM-ruled requirement that panel counts come from the engine recipe matrix. It makes the mandatory real-app journey fail and must be fixed before commit.

### D5 — LOW — command-level too-small-shape rejection remains untested

The engine-level too-small diagnostic is covered at `tests/koko-weave-engine-fill.test.ts:219-236`, but there is still no direct `weave.generate`/`weave.convert` assertion that the command rejects a too-small shape with `shape-fill-too-small`. This is the remaining part of Researcher 1 F5’s test-gap finding. It is non-blocking only if the PM explicitly accepts engine-level coverage.

## Protected contracts and command scope: PASS

Protected diff audit:

`git diff --exit-code HEAD -- build/icon.png build/icon.ico public/brand/koko-mark.png public/splash.html src/app/HelpPanel.tsx src/app/AssistantPanel.tsx src/app/App.tsx src/domain/project.ts src/document/autosave.ts electron`

Exit 0. App id/product/shortcut/artifact/title/brand/Guide/Assistant/splash/workspace/schema/storage/IPC surfaces are unchanged. The command diff adds only optional `layout` fields to existing `weave.generate`/`weave.convert` unions (`src/document/commands.ts:478`, `:503`); **no new command type** was introduced. The `{seq, command}` envelope remains at `src/document/commands.ts:811-814`.

Legacy/additive-optional verification: `tests/koko-weave-engine-fill.test.ts:427-433` passes for absent `layout` versus explicit outline; compatibility fixtures pass 6/6.

## Final changed/untracked commit scope

### M5

Tracked modifications:

- `src/app/SketchView.tsx`
- `src/app/commandLine.ts`
- `src/app/panels/weavePanel.tsx`
- `src/document/commands.ts`
- `src/features/weave/coreProvider.ts`
- `src/features/weave/engine/geometry/solve.ts`
- `src/features/weave/engine/recipe.ts`
- `tests/koko-weave-ui.test.tsx`
- `tests/weave-v5-shape-document.test.ts`
- `tests/weave-v5-shape-ui.test.tsx`

Untracked M5 files:

- `src/features/weave/engine/geometry/shapeFillWeave.ts`
- `src/features/weave/engine/shapeWeaveFactory.ts`
- `tests/koko-weave-engine-fill.test.ts`
- `scripts/ui-smoke/weave-repro.cjs`
- `.kilo/plans/pm-weave-shape-plan.md`
- `.kilo/plans/researcher-1-weave-shape-audit.md`
- `.kilo/plans/tracker-1-weave-shape-gate.md`
- `.kilo/research/weave-maker-experience.md`
- `.kilo/research/weave-pipeline-map.md`
- `.kilo/evidence/weave-fill/**` (including the authoritative `tracker-1-rerun-2026-12-18T01-59-59-289Z/` and all preserved earlier evidence)

### Not M5 / exclude from the M5 commit

- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-44-13-464Z.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-45-20-423Z.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-51-46-027Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-53-23-072Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T05-12-22-221Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T05-59-31-522Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-14-02-710Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-16-22-018Z.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-29-05-656Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-34-41-754Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-16-03-559Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-39-36-744Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-43-36-935Z-*`
- `.kilo/evidence/weave-repro/**` (earlier M5 diagnostic debris; exclude unless intentionally retained)
- `.kilo/plans/researcher-1-installed-release-smoke.md`
- `.kilo/plans/tracker-3-release-pipeline-audit.md`
- `.kilo/plans/tracker-3-release-verification.md`
- `clear-caches.bat`

No Git write command, commit, branch, tag, reset, checkout, stash, or add was performed by Tracker 1.

---

# FINAL RE-RUN after D4/D5

**Date:** 2026-12-18  
**Verdict:** **PASS — all Tracker 1 gates are green on the final tree; the round is ready for the PM’s commit decision.**

The earlier FAIL → PASS → FAIL history remains above. This section records the final D4/D5 tree only. A fresh production build was completed immediately before the CDP journey, so the journey exercised the rebuilt `dist/` bundle rather than the stale bundle that caused the previous 8×6 result.

## Exact commands and results

Commands were run sequentially; no suites ran concurrently.

| Command | Exit | Wall time | Exact result |
|---|---:|---:|---|
| `npm run typecheck` | 0 | 60.267 s | PASS; `tsc --noEmit`, 0 diagnostics |
| `npx vitest run --maxWorkers=2 --testTimeout=5000` | 0 | 408.266 s | PASS; **81/81 test files**, **1,077/1,077 tests**; Vitest duration 399.10 s |
| `npm run build` | 0 | 97.753 s | PASS; `tsc --noEmit && vite build`; **1,815 modules**; Vite 49.63 s; fresh main bundle `dist/assets/index-Ca9cuI5s.js` |
| `node scripts/ui-smoke/weave-repro.cjs` | 0 | 18.972 s | PASS against the freshly rebuilt app; mandatory acceptance checks all green |
| `npx vitest run tests/koko-weave-engine-fill.test.ts --maxWorkers=2 --testTimeout=5000` | 0 | 15.746 s | PASS; **1/1 file, 15/15 tests**; Vitest duration 9.92 s |
| `npx vitest run tests/weave-v5-shape-ui.test.tsx --maxWorkers=2 --testTimeout=5000` | 0 | 18.022 s | PASS; **1/1 file, 20/20 tests**; Vitest duration 13.50 s |
| `npx vitest run tests/koko-m1-compatibility.test.tsx --maxWorkers=2 --testTimeout=5000` | 0 | 14.156 s | PASS; **1/1 file, 6/6 tests**; Vitest duration 9.28 s |

Baseline comparison: 2.1.0 known-good was **80 files / 1,051 tests, all green**. Final-tree suite is **81 files / 1,077 tests, all green** (**+1 file, +26 tests**, no failures).

## Acceptance §6.1–§6.8

| Criterion | Verdict | Evidence |
|---|---|---|
| §6.1 typecheck/build | **PASS** | Both exit 0; fresh build completed before the journey. |
| §6.2 bounded suite | **PASS** | 81/81 files and 1,077/1,077 tests green. |
| §6.3 engine fill geometry | **PASS** | Focused engine 15/15; derived counts, exact spacing, containment, diagonal/arc clearance, non-realisable rejection, performance, and command-level too-small rejection pass. |
| §6.4 legacy tests/validation | **PASS** | Compatibility 6/6; absent `layout` equals explicit outline geometry; saved fixtures load unchanged. |
| §6.5 panel tests | **PASS** | Focused UI 20/20; standard fixture asserts exactly “15 base wires × 20 passes”. |
| §6.6 real-app evidence | **PASS** | Fresh built Electron/CDP journey exits 0; panel and created geometry agree on 15×20; 2D/3D filled grids and containment verified. |
| §6.7 Tracker 1 gate | **PASS** | All required commands, focused tests, protected-contract audit, and the real-app journey are green. |
| §6.8 Researcher 1 audit | **PASS** | Audit exists and was read; F1–F5 are all RESOLVED as detailed below. |

## D4/D5 verification

### D4 — shared derived counts and correct panel preview: RESOLVED

- The engine exports fill-derived counts from `shapeFillCounts(params)` at `src/features/weave/engine/geometry/shapeFillWeave.ts:385-399`.
- Strand-key mapping consumes the shared counts at `src/features/weave/engine/recipe.ts:472-474`; fill solving consumes the same counts at `src/features/weave/engine/recipe.ts:640-647`.
- The panel reads the built preview object’s own `warpCount`/`weftCount` at `src/app/panels/weavePanel.tsx:1261-1263` rather than the legacy recipe matrix.
- The standard 40×30 mm, 1.2 mm-wire, d=2 mm UI assertion is exactly “15 base wires × 20 passes” at `tests/weave-v5-shape-ui.test.tsx:444-450`.
- The freshly built real app reports `derivedCounts: "15 base wires × 20 passes"` in the authoritative journey JSON.
- Focused UI suite: 20/20 green.

### D5 — command-level too-small rejection: RESOLVED

- The direct `weave.generate` command test dispatches a 1×1 mm fill outline and requires the “too small to fill / at least 2 base wires / make the shape larger” error at `tests/koko-weave-engine-fill.test.ts:366-400`.
- It also confirms no weave object is created.
- Focused engine suite: 15/15 green.

## Authoritative real-app journey

JSON: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T03-08-13-993Z/weave-repro-2026-12-18T03-08-13-993Z.json` (`status: passed`)

Journey: new project/sketch → 40×30 mm rectangle → select four drawn segments → Weave → New weave → Woven shape → the curves you drew → Fill the shape (recommended) → 1.2 mm/1.2 mm wires → Create woven shape → 2D inspection → real 3D viewport.

Observed:

- panel: **“15 base wires × 20 passes”**;
- Base wires/Stations inputs hidden in fill mode;
- created object: **15 base strands × 20 weaving strands = 300 crossings**, 0 stations;
- every base and weaving-pass gap exactly 2 mm;
- lateral centreline clearance 1.0 mm; end inset 0.6 mm;
- minimum surface margin `2.275957200481571e-14` mm (floating-point zero within the driver tolerance): nothing outside the drawn shape;
- 2D and 3D both visibly show a filled grid, not boundary hoops.

Fresh screenshots:

- Panel before creation: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T03-08-13-993Z/04-woven-shape-fill-panel-before-creation.png`
- Panel derived-count line: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T03-08-13-993Z/04b-woven-shape-fill-derived-counts.png`
- 2D filled result: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T03-08-13-993Z/05-woven-shape-fill-created-2d.png`
- 2D detail: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T03-08-13-993Z/06-woven-shape-fill-2d-detail.png`
- 3D filled result: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T03-08-13-993Z/07-woven-shape-fill-created-3d.png`
- Advisory design-health warning: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T03-08-13-993Z/08-woven-shape-fill-design-finding.png`
- Final state: `.kilo/evidence/weave-fill/tracker-1-rerun-2026-12-18T03-08-13-993Z/09-woven-shape-fill-final.png`

All earlier evidence was preserved.

## Researcher 1 audit F1–F5 cross-check

Audit: `.kilo/plans/researcher-1-weave-shape-audit.md`

| Finding | Status | Current-tree evidence |
|---|---|---|
| F1 half-radius clearance | **RESOLVED** | Per-edge forbidden intervals and both-end trimming at `src/features/weave/engine/geometry/shapeFillWeave.ts:225-333`; diagonal/arc test green. |
| F2 grid integrity/count consistency | **RESOLVED** | Split/missing intervals return `shape-fill-not-realizable` with zero strands/crossings at `src/features/weave/engine/geometry/shapeFillWeave.ts:489-517`; shared fill counts and panel count source are consistent; real app shows 15×20 before and after creation. |
| F3 performance | **RESOLVED** | Prepared edge bounds and bounded 48-step searches at `src/features/weave/engine/geometry/shapeFillWeave.ts:72-95`, `:149-263`; large sampled-outline test green. |
| F4 duplicate conversion ids | **RESOLVED** | Duplicate rejection at `src/document/commands.ts:2591-2592`; command test green. |
| F5 missing regression tests | **RESOLVED** | Default/derived 15×20 counts, diagonal/arc clearance, concave rejection/blocked creation, duplicate ids, large sampled outline, and command-level too-small rejection are all covered by the green focused suites. |

## Legacy/additive-optional and protected contracts

- A recipe without `layout` still produces the old outline geometry; explicit outline is path-identical at `tests/koko-weave-engine-fill.test.ts:469-486`.
- Compatibility fixtures load unchanged; focused compatibility suite 6/6.
- `layout` remains optional and additive on the existing `weave.generate`/`weave.convert` unions (`src/document/commands.ts:478`, `:503`). Absent saved-recipe `layout` follows the legacy outline branch.
- Protected diff audit command:

`git diff --exit-code HEAD -- build/icon.png build/icon.ico public/brand/koko-mark.png public/splash.html src/app/HelpPanel.tsx src/app/AssistantPanel.tsx src/app/App.tsx src/domain/project.ts src/document/autosave.ts electron`

Exit 0. App id/product/shortcut/artifact/title/brand/Guide/Assistant/splash/workspace/schema/storage/IPC surfaces are unchanged.
- The command-union diff contains only the two optional `layout` fields; **no new command type** was introduced. The `{seq, command}` envelope remains at `src/document/commands.ts:811-814`.

## Remaining defects

**None found within the M5 gate scope.**

Warnings only:

- The Vite build retains the pre-existing large-chunk warning; it does not block the round.
- The bounded suite is slow on the shared host (399.10 s Vitest duration; jsdom environment cost 235.51 s), but it is fully green.
- Design health reports the expected advisory “Woven panel is not verified” warning: panel height, pick pitch, and dive gap remain predictions pending bench verification. This is explicitly allowed by the plan and is not a manufacturing-verification claim.

## Final commit scope

### M5 — include in the commit

Tracked modifications:

- `src/app/SketchView.tsx`
- `src/app/commandLine.ts`
- `src/app/panels/weavePanel.tsx`
- `src/document/commands.ts`
- `src/features/weave/coreProvider.ts`
- `src/features/weave/engine/geometry/solve.ts`
- `src/features/weave/engine/recipe.ts`
- `tests/koko-weave-ui.test.tsx`
- `tests/weave-v5-shape-document.test.ts`
- `tests/weave-v5-shape-ui.test.tsx`

Untracked M5 files:

- `src/features/weave/engine/geometry/shapeFillWeave.ts`
- `src/features/weave/engine/shapeWeaveFactory.ts`
- `tests/koko-weave-engine-fill.test.ts`
- `scripts/ui-smoke/weave-repro.cjs`
- `.kilo/plans/pm-weave-shape-plan.md`
- `.kilo/plans/researcher-1-weave-shape-audit.md`
- `.kilo/plans/tracker-1-weave-shape-gate.md`
- `.kilo/research/weave-maker-experience.md`
- `.kilo/research/weave-pipeline-map.md`
- `.kilo/evidence/weave-fill/**` (authoritative final evidence: `tracker-1-rerun-2026-12-18T03-08-13-993Z/`; earlier evidence retained)

### Not M5 — exclude from the commit

- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-44-13-464Z.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-45-20-423Z.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-51-46-027Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T04-53-23-072Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T05-12-22-221Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T05-59-31-522Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-14-02-710Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-16-22-018Z.json`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-29-05-656Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-34-41-754Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-16-03-559Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-39-36-744Z-*`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-43-36-935Z-*`
- `.kilo/evidence/weave-repro/**`
- `.kilo/plans/researcher-1-installed-release-smoke.md`
- `.kilo/plans/tracker-3-release-pipeline-audit.md`
- `.kilo/plans/tracker-3-release-verification.md`
- `clear-caches.bat`

No Git write command, commit, branch, tag, reset, checkout, stash, or add was performed by Tracker 1.
