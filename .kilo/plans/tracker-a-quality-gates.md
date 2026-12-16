# TRACKER-1 quality-gate baseline

Recorded: 2026-12-15
Scope: current working tree at `C:\Users\mahea\Documents\wire-works`, including uncommitted work.

## 1. Exact gate baseline

### Summary

| Gate | Command | Result | Evidence |
|---|---|---|---|
| TypeScript | `npm run typecheck` | **PASS** | Exit code 0; `tsc --noEmit` produced no diagnostics. |
| Tests | `npm test` | **FAIL / not gateable yet** | PM-reported baseline is 9 failures. On this machine the deterministic subset reproduced as 7 failures; the other 2 are load-sensitive timeout risks and passed in focused runs. The unbounded full run also stalled during `tests/e29-assistant.test.ts` collection. |
| Production build | `npm run build` | **PASS with warning** | Exit code 0; Vite built 1,810 modules in 1m 45s. One chunk-size warning; no build errors. |

### Test commands and observations

1. `npm test` did not complete within 10 minutes. It reported seven visible failures and then stalled with `tests/e29-assistant.test.ts (0 test)` during collection.
2. `npx vitest run --exclude tests/e29-assistant.test.ts --reporter=verbose` completed with **4 failed files / 70 passed (74)** and **7 failed / 956 passed (963)** tests.
3. `npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000` completed with **4 failed files / 71 passed (75)** and **7 failed / 986 passed (993)** tests. The full run took 844.69s; jsdom accounted for 539.33s.
4. `npx vitest run tests/e29-assistant.test.ts --reporter=verbose --testTimeout=10000` completed with **30/30 tests passed**. The earlier stall is therefore load/collection sensitivity, not a deterministic assistant-test failure.
5. `npx vitest run tests/weave-v5-shape-weave.test.ts tests/e19-guide.test.tsx --maxWorkers=2 --reporter=verbose --testTimeout=5000` completed with **17/17 tests passed**, but the two hot tests reached **4,083ms** and **2,266ms**, close to Vitest's 5,000ms per-test limit.

### Nine-failure triage

The table retains the PM-reported nine failures. Seven are deterministic and reproduced in both completed full-suite runs. The final two are classified from measured near-limit behavior rather than claimed as deterministic failures in the completed run.

| # | Test file | Test name | Failure cause | Class | Baseline disposition |
|---:|---|---|---|:---:|---|
| 1 | `tests/koko-weave-ui.test.tsx` | `koko weave discoverability > opens the weaving tab when a panel is made from the Create menu` | The test expects an exact button named `Weave` and an immediate `weave.generate` command. The GUI now exposes `Weave…` and opens a configuration dialog. | **A** | Update the test to open the dialog, submit it, and assert the typed command plus Weave-tab destination. Stale CLI-era affordance; no product defect found. |
| 2 | `tests/koko-workspace-ui.test.tsx` | `koko workspace shell > keeps every file, create and export action reachable from its menu` | The test expects the old exact label `New project`; the current accessible label is `New project…`. The later assertions also assume the old menu semantics. | **A** | Update labels/queries and assert the complete File/Create/Export action set against the GUI contract. |
| 3 | `tests/koko-workspace-ui.test.tsx` | `koko workspace shell > keeps the quick generators in the Create menu and runs them through the command line` | The test expects an exact `Ring` button and direct mutation. The current `Ring…` menu item opens a focused product form. | **A** | Rewrite as “open Ring form, enter values, submit, assert one typed `product.generate` and one undo step.” |
| 4 | `tests/koko-workspace-ui.test.tsx` | `koko workspace shell > focuses the command dock with Ctrl+K and runs a command` | The command dock, `Command line` input, Run button, and `Ctrl+K` were deliberately removed by the Full GUI plan. | **A** | Replace with a negative shell test proving no command dock, no `Ctrl+K`, and no visible command syntax. |
| 5 | `tests/koko-shell-layout.test.ts` | `koko shell layout > keeps the wide assistant overlay clear of the command dock` | The test requires `--shell-commandbar-h` and describes a command-dock row that no longer exists. | **A** | Re-specify overlay bounds against the current header/workspace/footer shell and narrow-width behavior. |
| 6 | `tests/koko-shell-layout.test.ts` | `koko shell layout > drives the shell rows and the floating overlay from the same tokens` | The test requires the deleted `--shell-commandbar-h` token in `.app` and the stylesheet. | **A** | Replace the command-row token with the current three-row shell tokens; preserve the shared-source invariant. |
| 7 | `tests/koko-brand.test.ts` | `koko brand assets > builds a valid multi-size PNG-backed ICO` | `build/icon.ico` and `build/icon.png` are deleted in the working tree. `electron-builder.yml:9-10,21` requires the ICO for packaging and `electron/main.cjs:486` references it for the window. | **C** | Restore/recreate both assets and make generation reproducible before packaging work. |
| 8 | `tests/weave-v5-shape-weave.test.ts` | `weave — shape > laces the weaving wire through the bundle, inside and outside in turn` | The test's `closestApproach` helper compares 600 samples against 600 samples for each of 12 wefts and 3 bases (about 13 million distance calculations). It measured 1,753ms alone and 4,083ms under contention, so it can exceed the 5s limit. The test imports legacy `solveShapeWeave` directly; it does not exercise `smartShapeWeave.ts`. | **D** | Reduce sampling/avoid the quadratic helper or move this to a measured, bounded performance budget. The new smart path is **not** the cause. |
| 9 | `tests/e19-guide.test.tsx` | `HelpPanel > walks through the quick start without changing the document` | The React/jsdom Guide interaction took 2,266ms under two-worker contention and can cross the 5s limit under full-suite load. It passed in focused and bounded full-suite runs. | **E** | Stabilize test cleanup/queries and retain a small margin below 5s; do not mask a real regression with an unexplained timeout increase. |

**Classification totals:** A = 6, B = 0, C = 1, D = 1, E = 1. No deterministic genuine product bug (class B) was found in the reported nine.

### Missing-asset production path

`git status --short` confirms:

```text
 D build/icon.ico
 D build/icon.png
```

The current correct producer is `scripts/prepare-brand-assets.ps1`:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/prepare-brand-assets.ps1 -SourceLogo public/brand/koko-mark.png
```

It produces:

- `build/icon.png`: 512 × 512 PNG.
- `build/icon.ico`: PNG-backed ICO with frames 16, 24, 32, 48, 64, 128, and 256 px.

Evidence: `scripts/prepare-brand-assets.ps1:16-21,66-110` and the historical contract in `docs/koko-rebrand-gate.md:44`.

`scripts/generate-icon.ps1` is **not** the current brand producer: it creates a 256 px PNG and a one-frame ICO, so it would not satisfy `tests/koko-brand.test.ts:25-50`. `electron-builder.yml:9-10,21` consumes the missing files, and `electron/main.cjs:486` consumes the ICO. `package.json:9-18` has no asset-generation or prebuild hook, and no `.github/` workflow exists. The assets were therefore generated by a manual/out-of-band step and are not reproducible from the current package scripts.

### Production build

`npm run build` result: **PASS**, exit code 0, 1,810 modules, 1m 45s.

| Artifact | Raw | gzip | Source map |
|---|---:|---:|---:|
| `dist/index.html` | 0.41 kB | 0.28 kB | — |
| `dist/assets/index-DnzlvqMH.js` | 1,558.50 kB | 457.87 kB | 6,717.25 kB |
| `dist/assets/Viewport3D-W4alWWSM.js` | 982.45 kB | 262.37 kB | 4,400.15 kB |
| `dist/assets/opencascade.wasm-B7t9zesM.js` | 195.70 kB | 42.52 kB | 732.73 kB |
| `dist/assets/index-DgUJq8pk.css` | 26.17 kB | 5.65 kB | — |
| `dist/assets/opencascade.wasm-DEAxFiks.wasm` | 65,864.04 kB | 13,979.34 kB | — |

Warning: Vite reports chunks larger than 500 kB after minification. The build is valid, but the main and 3D chunks are large enough to require an explicit bundle-budget decision in a later performance milestone.

## 2. Proposed GATE CONTRACT

This is a proposal for PM approval; it does not itself change project scope.

### Mandatory checks per worker milestone

| Stage | Mandatory evidence | Pass criteria |
|---|---|---|
| Before handoff | Focused Vitest files for the changed behavior | All focused tests pass; no skipped/only-run shortcut for the changed seam. |
| Before merge | `npm run typecheck` | Exit 0, zero diagnostics. |
| Before merge | `npm test` | Exit 0, **0 failed**, no stalled/uncancelled worker, no unexplained skipped test. The two timing-sensitive files must also pass in the full run with recorded headroom below 5s. |
| Before merge | `npm run build` | Exit 0, production output emitted. New warnings must be listed in the gate doc; pre-existing bundle warning may ride only with the PM accepting it. |
| Before merge | Gate evidence | The work item's `docs/<work-item>-gate.md` is updated with exact commands/results and no `PASS` status without evidence. |
| Before merge | Contract check | No schema, IPC-channel, storage-key, app-identity, or file-compatibility changes. If the PM approves a contract change, it needs its own explicit approval, migration/replay evidence, and a separately identified gate section. |

### Failure policy

- A deterministic failure blocks the milestone.
- A timeout blocks until it is reproduced, measured, and either fixed or explicitly accepted by the PM with a budget.
- A missing packaging asset blocks packaging/release and any milestone claiming production readiness.
- A stale test is not a product-bug waiver; update it to assert the current product contract, not merely delete it.
- Warnings must be reported, not silently omitted.

### Gate-document format

The house style is visible in `docs/koko-rebrand-gate.md`, `docs/e29-assistant-gate.md`, and `docs/weave-smart-object-gate.md`. A work-item gate should use:

````markdown
# <Work-item> gate — <outcome>

Status: **PASS | FAIL | BLOCKED.** <one-sentence honest verdict>

## What shipped
## What deliberately did not change
## Scope completed
| ID | Work | Status | Note |

## Evidence
```text
npm run typecheck  -> <result>
npm test           -> <files/tests/failures>
npm run build      -> <result>
```

## Tests added
## Defects found and fixed
## Deviations from the plan
## Exit criteria
- [ ] ...
````

Rules:

1. Use a new work-item gate rather than rewriting a historical gate as though it described the new UI.
2. Include exact command output counts, build time, bundle warnings, and smoke evidence.
3. State every schema/IPC/storage/app-identity compatibility decision explicitly.
4. Status is `PASS` only after every mandatory check passes; otherwise use `FAIL` or `BLOCKED` with the exact blocker.
5. Keep one command/one undo and deterministic replay evidence for document mutations.

### Which of the nine must be fixed before feature work starts

**Blocking before further new feature work (8 deterministic failures):**

1. Update the six class-A tests to the no-CLI GUI contract and add equivalent coverage for the new menus, dialogs, Guide actions, and three-row shell.
2. Restore `build/icon.png` and `build/icon.ico` using the correct seven-frame brand script, and add a reproducible package/CI hook so deletion cannot silently recur.

These must be repaired first so later failures can be attributed to new work rather than a red inherited baseline.

**Can ride along in the baseline-repair work item, but must be fixed before a feature milestone is accepted/merged (2 load-sensitive failures):**

3. Class-D shape-weave timeout/performance risk.
4. Class-E Guide timeout/flake risk.

No class-B product bug is presently blocking.

## 3. Draft planning input — PM approval required

This section is planning input only. It does not approve scope or implementation.

### Quality risks in the current tree

1. **The inherited gate is already red.** Six stale assertions and missing packaging assets make the suite non-actionable. The unbounded full run can also stall, so “npm test returned” is not sufficient evidence.
2. **The working tree is a large, uncommitted feature mixture.** The tracked diff is about 1,514 insertions/260 deletions across 24 files, plus new dialogs, Bench, warp, and smart-shape files. `App.tsx`, `store.ts`, `commands.ts`, and `objects.ts` are shared edit hotspots between the Full GUI and embedded-sketch plans.
3. **The embedded-sketch plan has already changed the document schema in the working tree.** `src/domain/objects.ts:83-117,213-216` adds `SketchObject.weaveOwner`, `WeaveSketchContents`, and `WeaveObject.sketchContents`; `src/document/commands.ts:440-496` adds four command types. This contradicts the proposed no-schema-change definition of done unless the PM grants a separate, explicit schema exception with replay/migration evidence.
4. **The new smart-object work has broad validation requirements but no correspondingly named new focused test file in the current diff.** The plan requires conversion, atomicity, station, identity, per-wire solve, legacy compatibility, UI, and output coverage; those checks must be added before the feature can be accepted.
5. **`smartShapeWeave.ts` directly calls the legacy solver as its baseline** (`src/features/weave/engine/geometry/smartShapeWeave.ts:99`) and then substitutes fixed-station wefts. The v5 timeout is caused by the legacy test helper, not this new path, but both paths now need explicit performance budgets so a later solver change cannot silently dominate the gate.
6. **The command/document rebuild path is broad.** `applyCommand` now conditionally rebuilds an owned sketch after commands carrying `sketchId` (`src/document/commands.ts:1525-1544`), while the plan requires every geometry-mutating curve path to rebuild the parent weave. The missing-path audit is a correctness risk.
7. **Output consumers need an explicit embedded-sketch exclusion audit.** Cut lists, jig generation, SVG/DXF/STEP/interchange, clipboard, library, and object-tree consumers must not count embedded source curves as independent manufacturing wires.
8. **The build is green but large.** Main JS is 1,558.50 kB and 3D JS is 982.45 kB raw; Vite warns about >500 kB chunks. GUI dialog and Bench additions may increase startup/main-chunk cost unless lazy-loaded.
9. **The packaging path is currently broken by absent assets even though the Vite build passes.** `npm run build` does not validate electron-builder inputs.
10. **The Full GUI plan changes the user-visible contract broadly.** Menus, dialogs, assistant wording, Guide text, and shell layout need one coherent acceptance pass; isolated component work can otherwise produce internally inconsistent forms and empty states.

### Recommended sequencing to keep the tree green

#### Phase 0 — PM contract decision

- Approve or reject the embedded-sketch schema/command change as an explicit exception to the default no-schema-change contract.
- Freeze the visible GUI contract: no command dock, no `Ctrl+K`, direct typed commands from forms, assistant syntax hidden, no raw command text in ordinary UI.
- Assign one owner for shared hotspots (`App.tsx`, `store.ts`, `commands.ts`, `objects.ts`) or merge in strict order to avoid cross-worker overwrites.

#### Phase 1 — Restore a trustworthy green baseline

- Repair the six class-A tests against the new GUI, retaining equivalent behavior coverage.
- Recreate the two brand assets and wire an explicit reproducible generation step into package/CI.
- Reduce the class-D quadratic test cost while preserving its clearance assertion; benchmark the legacy solve separately from the test helper.
- Stabilize the class-E Guide test and establish a safe timeout margin.
- Rerun `npm run typecheck`, `npm test`, and `npm run build`; record zero failures and no suite stall.

This phase is sequenced before further feature slices because every later milestone depends on trustworthy regression detection.

#### Phase 2 — Land GUI foundations as one coherent milestone

- Finish the reusable dialog primitive, typed `DialogRequest`, menu integration, human-readable status presentation, and three-row shell.
- Land the corresponding tests and a dedicated GUI gate.
- Keep Bench, products/components/jigs, groups/relations/library, and the full manufacturing workflow as separately gated slices after the shared form infrastructure is stable.

#### Phase 3 — Land embedded-sketch geometry as pure, isolated slices

- Canonical contour resolution and validation.
- Deterministic warp evaluation.
- Fixed-station base/weft solving and actual edited-geometry validation.
- Legacy v5 behavior remains separately green after every slice.
- Add focused pure tests before wiring these functions into document commands or UI.

#### Phase 4 — PM-approved document contract and atomic conversion

- Land the optional schema and four command types as one reviewed contract slice, if approved.
- Prove one-command/one-undo conversion, byte-stable replay, owned-sketch deletion, identity stability, and failure atomicity.
- Do not mix this contract slice with unrelated GUI work.

#### Phase 5 — Embedded-sketch UI and output integration

- Add Weave/Sketch tabs, isolated 2D edit context, base/master target switching, and warp controls.
- Audit every export/cut-list/jig/tree consumer to exclude embedded source sketches and include only final strands.
- Run compatibility, UI, and output suites plus the full gate.

#### Phase 6 — Release evidence

- Package the Electron app after assets are restored; include electron-builder smoke evidence, not only Vite build evidence.
- Add a bundle-budget decision for the main and 3D chunks.
- Run desktop smoke flows at 1366 px and narrow width, including save/reload, undo/redo, export, and manufacturing evidence.

### Proposed definition of done for a work item in this repo

A work item is done only when all of the following are true:

1. `npm run typecheck` exits 0 with zero diagnostics.
2. Focused tests for the changed behavior pass, and the full `npm test` exits 0 with **0 failed** and no stalled worker. Timing-sensitive tests remain below the 5s limit with recorded headroom.
3. `npm run build` exits 0 and emits the production build. Any new warning is recorded and dispositioned; the current >500 kB chunk warning is a known baseline risk, not automatically accepted for new growth.
4. The work item's `docs/<work-item>-gate.md` is updated in the house style with exact commands/results, scope, defects, deviations, and honest status.
5. There are **no schema, IPC-channel, storage-key, app-identity, or file-compatibility changes**. Any contract change requires a separate PM-approved exception with explicit migration/replay evidence and cannot be hidden inside an unrelated UI milestone.
6. Document mutations remain atomic and deterministic: one command/one undo, valid replay, failed edits leave the previous valid project and command count unchanged.
7. Existing projects/autosaves remain loadable; no raw assistant/command syntax leaks into the ordinary GUI, and no new visible affordance depends on the removed command dock.
