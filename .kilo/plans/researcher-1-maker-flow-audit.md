# Researcher 1 — M4 maker-flow re-audit

**Date:** 2026-12-16  
**Current closure-audit verdict: M4 PASS.** The five prior maker-flow blockers remain closed, the real Electron journey is reproducible, and the Wave 4 visible numeric-input defect is independently confirmed fixed in the wide and narrow inspector and after reload. The earlier Wave 4 FAIL verdict below is retained as history and is superseded by the Wave 5 closure audit at the end of this report.

## Independent verification

- `npm run typecheck` -> **PASS**, zero diagnostics.
- Focused suite: `npx vitest run tests/e29-assistant-ui.test.tsx tests/e29-assistant.test.ts tests/koko-workspace-ui.test.tsx tests/koko-m1-functional-core.test.tsx tests/koko-shell-layout.test.ts tests/koko-visual-foundation.test.ts tests/koko-m1-compatibility.test.tsx tests/koko-brand.test.ts --maxWorkers=2 --testTimeout=5000` -> **PASS, 8/8 files, 101/101 tests**.
- `git diff --check` -> **PASS** (line-ending notices only).
- Current `src/app/assistantText.ts` was bundled with esbuild and `sanitizeAssistantText` was called directly; the rendered-panel regression was also exercised by the focused UI test.
- Current `src/ai/tools.ts` `list_commands` output and `src/ai/prompt.ts` system prompt were bundled and probed directly.

## Per-item result

| # | Blocker | Result | Current-tree evidence |
|---|---|---|---|
| 1 | Persisted release label | **PASS** | Selected feature confidence resolves at `src/app/App.tsx:187-201`; the header renders the persisted value at `src/app/App.tsx:579-587`. Release-label dispatch/promotion: `src/app/BenchWorkspace.tsx:149-164`; persistence in document state: `src/document/commands.ts:2933-2936`. GUI proof: `tests/koko-m1-functional-core.test.tsx:552-569`. |
| 2 | Assistant grammar leak | **PASS** | Allow-listed command shapes and anchored matching: `src/app/assistantText.ts:3-58,65-116`; rendered assistant messages pass through it: `src/app/AssistantPanel.tsx:76-83`. Quoted-command and benign-prose render regressions: `tests/e29-assistant-ui.test.tsx:108-165`. No raw grammar remains in the live AI path: `src/ai/tools.ts:95-104,135-136` and `src/ai/prompt.ts:16-31`; direct `list_commands`/prompt probe found zero raw-grammar matches. |
| 3 | Atomic `strand.fromSelection` | **PASS** | The UI dispatches exactly one command: `src/app/makeStrand.ts:9-26`. Additive command shape/normalization: `src/document/commands.ts:354-364,866-877`. Validation precedes the single pure project return: `src/document/commands.ts:2188-2262`. One-command/one-undo and rollback proofs: `tests/koko-m1-functional-core.test.tsx:502-550`. |
| 4 | Actionable empties + severity/save-autosave footer | **PASS** | Actionable empties: `src/app/App.tsx:807,824,943`; library recovery action: `src/app/LibraryPanel.tsx:243-256`. Footer severity mapping: `src/app/App.tsx:67-74`; save/autosave markup: `src/app/App.tsx:1330-1342`; semantic states: `src/app/styles/shell.css:638-704`. GUI/CSS proofs: `tests/koko-m1-functional-core.test.tsx:571-590`; `tests/koko-visual-foundation.test.ts:112-117`. |
| 5 | Narrow drawer usability | **PASS** | At `<=940px`, drawers are bounded overlays and closed drawers disappear: `src/app/styles/shell.css:768-815`; floating controls remain above drawer z-index: `src/app/styles/shell.css:798-805`. Static contracts: `tests/koko-shell-layout.test.ts:37-58`. Prior fresh 1366 px and 900 px renders observed no overlap and reachable controls; the scoped assistant edits did not alter this surface. |

## Blocker 2 probe: before -> after

The previous direct probe against the broken sanitizer produced:

```text
strand "Main strand" -> strand "Main strand"
sketch "Earring"    -> sketch "Earring"
The material batch is ready for the ring. -> The Assistant action — ... Nothing ran..
The jig is ready. -> The Generate a jig — is ready · sampled jig.
```

The current bundled implementation produced:

```text
strand "Main strand" -> Create a strand — Main strand
sketch "Earring"    -> Create a sketch — Earring
The material batch is ready for the ring. -> The material batch is ready for the ring.
Add a calibration set and a fixture before the specimen. -> unchanged
The jig is ready. -> The jig is ready.
The recipe is ready. -> The recipe is ready.
The material is copper, the calibration is valid, the fixture is ready, and the specimen is complete. -> unchanged
Use a material batch and a calibration set before recording the specimen. -> unchanged
Run: sketch Earring -> Run: Create a sketch — Earring
Use `circle 0 0 12` to make it. -> Use Add a wire path to make it.
```

The live `list_commands` result was human-readable action prose with **zero** raw-grammar pattern matches. The live system prompt likewise produced **zero** raw-grammar matches. The raw `COMMAND_REFERENCE` block has been removed from `src/ai/tools.ts`.

## Remaining residuals

1. Full interactive create -> edit -> save/reload -> undo/redo -> export -> release click-through: **NOT OBSERVED** at the time of the blocker-2 audit; **superseded by the independently reproduced Wave 4 Electron journey recorded below**.
2. Tracker-recorded packaging residuals remain outside this audit: unpacked update-check `app-update.yml` ENOENT and unsigned package.
3. The sanitizer rewrites only unambiguous command positions (line/list start, explicit `run:`/`command:`, or backticks); canonical-like verbs used as ordinary mid-sentence nouns remain intentionally untouched.

## Final verdict

**M4 PASS (historical blocker-2 re-audit; superseded by the Wave 4 closure verdict below).** Blocker 2 is closed by direct implementation probes and rendered-panel regressions; no raw grammar remains in the maker-visible AI path. Items 1, 3, 4, and 5 remain closed, and 101/101 focused tests plus typecheck pass on the current tree.

## Wave 4 closure audit — click-through evidence and gate honesty

**Audit result: M4 FAIL.** The driver genuinely drives the real Electron application and the journey is reproducible, but the numeric-edit step can pass while the edited value is not visually legible. This contradicts the evidence report's “visible in the inspector” claim and leaves a release-visible defect in the inspected window.

### Audit questions

| Question | Result | Evidence and finding |
|---|---|---|
| 1. Does the CDP driver drive the real app, and can a step pass without visible UI work? | **FAIL** | Real-app trace **passes**: the driver spawns the repository Electron binary with `.` and an isolated profile (`scripts/ui-smoke/electron-journey.cjs:352-367`); `package.json:8` selects `electron/main.cjs`; the main process creates a `BrowserWindow` and loads `dist/index.html` (`electron/main.cjs:484-539`); the driver requires that production target URL and attaches CDP (`scripts/ui-smoke/electron-journey.cjs:369-397`). It clicks visible accessible controls and waits on visible DOM text/fields (`:118-190,321-350`). Errors propagate to a failed step and non-zero exit (`:265-278,599-617`). **Defect:** the numeric-edit step checks `input.value` directly (`:483-498`), not whether the value is visibly rendered; the saved screenshot shows the inspector input blank. |
| 2. Do the saved artefacts match the claimed states? | **FAIL** | The saved run JSON is genuine and complete (`.kilo/evidence/builder-2-electron-journey-2026-12-16T05-59-31-522Z.json:1-168`): 17/17 steps passed, production `dist/index.html` target, numeric edit `-10 -> -8.75`, exact undo/redo and reload recovery, refusal, promotion, export, and per-step raw-marker scans. The export payload contains `Start X = -8.75` and `ManufacturingValidated` (`.kilo/evidence/builder-2-electron-journey-2026-12-16T05-59-31-522Z-export.json:75-89,226-242`). Opened PNGs show the created pendant, recovered state, visible `MANUFACTURINGVALIDATED` badge, and no visible raw command syntax. **Mismatch:** `...-04-curve-edited.png` and `...-06-reload-recovered.png` show visually blank `Start X`/`Start Y`/`End X`/`End Y` inputs, so the claimed edited numeric value is not visually present. |
| 3. Is the App-level journey suite meaningful, and is the timing split honest? | **PASS** | The split release cases use real forms/dialogs: refusal at `tests/koko-app-journey.test.tsx:377-391`, the complete Bench evidence chain at `:393-446`, and promotion/header persistence at `:448-462`; navigation and form firing are at `:221-225`. Direct commands are confined to prerequisite setup (`:130-189`). The independent run `npx vitest run tests/koko-app-journey.test.tsx --maxWorkers=2 --testTimeout=5000 --reporter=verbose` passed **6/6** with durations 963/788/377/203/1030/188 ms; no timeout inflation or weakened assertion was found. |
| 4. Is `docs/m4-weave-release-ready-gate.md` honest, with history retained? | **PASS for the gate document** | The document preserves the Wave 3 timeout and earlier counts (`docs/m4-weave-release-ready-gate.md:103-118,162-176`) and records the Wave 4 run (`:212-256`). Replacing the click-through residual with **OBSERVED** is supported (`:234-242,363-377`). Its edit claim is supported by the DOM/state payload, though it should not be read as proof that the value is visually legible; the overstatement is in `.kilo/plans/builder-2-electron-journey.md:77` (“visible in the inspector”). The 79/79/1,048 full-suite count was not rerun here and remains Tracker-attested: **NOT OBSERVED** by Researcher 1. |
| 5. Is the journey reproducible, and does failure exit non-zero? | **PASS** | Exact Builder 2 command `node scripts\ui-smoke\electron-journey.cjs` -> **exit 0**, 17/17 passed; new evidence: `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-14-02-710Z.json:1-168`. Failure path verified without changing tracked files by forcing CDP discovery to fail (`KOKO_CDP_PORT=65535`): **exit 1**, failed step JSON `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-16-22-018Z.json:1-35`. Note: the prompt's `npx electron ...` spelling is not the exact command recorded by Builder 2 or the gate document; the audited invocation is the recorded `node ...` command. |

### New defect

- **Visible numeric-edit feedback is missing.** `CurveInspector` renders the edited field through `NumberField` (`src/app/CurveInspector.tsx:53-83,162-170`), while the two-column grid gives the label a fixed 78 px and the input only the remaining width (`src/app/styles/components.css:219-248`). Repro: run `node scripts\ui-smoke\electron-journey.cjs`, then open `.kilo/evidence/builder-2-electron-journey-<run>-04-curve-edited.png` or the reload screenshot; the four coordinate inputs appear blank although the DOM value is `-8.75` and the exported curve is `-8.75`. The driver therefore passes on state alone while the maker cannot read the edited value in the inspected panel. No fix was applied.

### Honest scope of the click-through

It proves that the real Electron renderer accepts the journey's DOM clicks, updates production state, persists it, recovers it after a renderer reload, refuses unsupported release, promotes with accepted batch evidence, and produces the export payload. It does **not** prove native OS download completion (the export hook intercepts the blob/anchor), OS-level pointer input, packaged-app behaviour, or that every edited value is visibly legible. The raw-syntax scan is bounded to the five markers listed at `scripts/ui-smoke/electron-journey.cjs:16-22`.

### Wave 4 final verdict (historical; superseded by Wave 5)

**M4 FAIL.** The prior five blockers remain closed, the real-app journey is independently reproducible, and the gate document's historical accounting is honest. However, the new closure evidence exposes a maker-visible numeric-edit defect and the Builder 2 evidence report overstates that the edited value was visible. Closure required correcting the inspector rendering/evidence assertion and rerunning the focused journey and Electron journey; no fix was made in that audit.

## Wave 5 closure audit — numeric-input legibility and M4 honesty

**Audit result: M4 PASS.** The maker-visible numeric-input defect is genuinely fixed. The edited coordinate is visibly rendered at the checked wide and narrow inspector widths and after a real renderer reload; the hardened assertion fails and exits non-zero when the value is made illegible. No new defect was found.

### Per-item result

| Item | Result | Evidence |
|---|---|---|
| 1. Independent driver reproduction and non-zero failure path | **PASS** | Exact command `node scripts\ui-smoke\electron-journey.cjs` -> **exit 0**, 17/17 steps; independent evidence `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-39-36-744Z.json:1-242`. The guard computes non-zero box/client size, opacity/colour alpha, non-empty value, scroll clipping, and measured text fit (`scripts/ui-smoke/electron-journey.cjs:194-238`); edit and reload fail unless it passes (`:542-547,585-586`). Using an in-memory-only temporary probe that forced the field to zero usable width, without changing any tracked file, the edit step failed and the driver exited **1**: `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-43-36-935Z.json:88-97`. |
| 2. Saved and fresh PNG legibility, including reload | **PASS** | Opened Builder 2's `...-07-16-03-559Z-04-curve-edited.png`, `...-04b-curve-edited-narrow.png`, and `...-06-reload-recovered.png`: `Start X = -8.75` is visibly rendered in both layouts and after reload, alongside readable `Start Y = -20`, `End X = 10`, and `End Y = -20`. The independent run records the same visible geometry and green verdicts at `...-07-39-36-744Z.json:88-145,156-189`; the exported curve also carries `-8.75` at `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-16-03-559Z-export.json:75-89`. |
| 3. Real CSS fix and regression guard | **PASS** | The root cause was a two-column outer grid plus fixed-width label/flex input, which left the pre-fix input only 7 px of usable text width (`.kilo/plans/builder-2-electron-journey.md:19-35`). The replacement uses a responsive `auto-fit` outer grid, a bounded label track, a `minmax(4.5rem, 1fr)` input track, a 72 px minimum input, semantic opaque text colour, and hidden number spinners (`src/app/styles/components.css:219-267`). These rules give the measured 70 px client width/52 px usable width in the wide inspector and 157/139 px in the narrow layout, enough for 29.04 px of text. `tests/koko-visual-foundation.test.ts:147-158` pins the exact root-cause contracts; independent focused run -> **12/12 PASS**. The guard would catch reintroduction of the two-column/flex-input/min-width/colour/opacity regression, though it is a static contract rather than a complete rendered-layout oracle. |
| 4. Other numeric surfaces | **PASS for regression isolation; live Component/Weave narrow renders NOT OBSERVED** | The changed selectors are `.num-grid`/`.num-field` and are used by `CurveInspector` (`src/app/CurveInspector.tsx:162-170`). Component inspector numeric fields use independent `.row` markup (`src/app/ComponentInspector.tsx:46-88`; `src/app/styles/components.css:86-97`). Weave uses `.weave-field`/`.weave-fields` with its own responsive rules (`src/app/panels/weavePanel.tsx:442-451,779-786`; `src/app/styles/components.css:1319-1364`). Bench forms use `.form-grid`/`.form-field` and `NumberInput` (`src/app/styles/components.css:618-633`; `src/app/dialogs/formControls.tsx:26-35`). Fresh journey PNGs show Bench numeric relation fields and the curve coordinates readable. No new visual defect was observed; live narrow Component-inspector and Weave-panel screenshots were not created, so that visual sub-check remains **NOT OBSERVED** rather than passed. |
| 5. Gate-document honesty and history | **PASS** | The gate records the defect/fix/evidence and attribution to Tracker 1 (`docs/m4-weave-release-ready-gate.md:260-305,338-342,366-375`), retains the Wave 3 timeout and Wave 4 closure history (`:103-118,162-176,373-389`), and states the visible-value closure with the actual wide/narrow/reload observations (`:429-443`). Its 79/79/1,049 full-suite, build, package, and packaged-launch claims are explicitly Tracker-attested; I did not rerun the full suite, so those are **NOT OBSERVED** by Researcher 1 rather than independently re-verified. |

### Honest scope

Wave 5 independently proves the curve-coordinate value is visible and readable in the checked inspector layouts, survives a real renderer reload, and is guarded by a failure-producing measured assertion. It does not convert the CDP journey into an OS-level pointer test, native-download proof, or a visual audit of every unrelated numeric surface. The prior five M4 blockers remain closed by the earlier Wave 3/4 evidence.

### Wave 5 final verdict

**M4 PASS.** The Wave 4 maker-visible defect is closed by a real CSS repair, visible wide/narrow/reload screenshots, an independently reproduced 17/17 journey, and a verified non-zero legibility-failure path. No new defect was found, and the M4 gate's accounting and history are honest.
