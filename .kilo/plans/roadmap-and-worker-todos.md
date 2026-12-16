# Roadmap and per-worker todos

Status: PM-approved execution plan, 2026-12-15. Binding source: `.kilo/plans/pm-approved-plan.md`.
Scope: O1-O6 and M0-M4 only; no commits, releases, schema expansion, primitive library, light theme, or full Weave IA redesign.

## 1. Roadmap

| milestone | objectives | streams | owners | entry criteria | exit gate: commands and pass criteria | parallel work | gate doc |
|---|---|---|---|---|---|---|---|
| M0 | O1 | S0 | Builder 1; T1/T2/T3; R1/R2 | PM plan approved; nine failures triaged | `npm run brand:prepare; npm run typecheck; npm test; npm run build; npm run desktop:pack` -> reproducible PNG/7-frame ICO, zero failed tests/stalls, class-D/E below 5s with margin, zero diagnostics, build/package assets present | Builder 2 may prepare S4 only; no shared-file edits | `docs/m0-green-baseline-gate.md` |
| M1 | O2, O3 | S1-S3 | Builder 1; Builder 2 for owned Weave numeric UI; R1; T1/T2/T3 | M0 gate PASS; ownership partition frozen | `npx vitest run tests/koko-workspace-ui.test.tsx tests/koko-weave-ui.test.tsx; npm run typecheck; npm test; npm run build` -> dialogs/actions usable, no ordinary-UI CLI, every committed numeric edit is one command/one undo, failed edit changes nothing | M1/M2 parallel after M0; hot-file requests only | `docs/m1-functional-core-gate.md` |
| M2 | O4 | S4 | Builder 2; R2; T1/T2/T3 | M0 gate PASS; `styles.css` and styles/** remain Builder 2-owned | `npx vitest run tests/koko-shell-layout.test.ts tests/koko-startup.test.ts tests/koko-brand.test.ts; npm run typecheck; npm test; npm run build` -> zero undefined vars, control boundaries >=3:1, unified rows, splash/mojibake fixed, no dead command-dock CSS | M1/M2 parallel after M0; no App/store/commands edits | `docs/m2-visual-foundation-gate.md` |
| M3 | O5, O6 | S5-S7 | Builder 1 functional feedback/a11y; Builder 2 shell/visual; R1/R2; T1/T2/T3 | M1 and M2 integrated; their gates PASS | `npx vitest run tests/koko-shell-layout.test.ts tests/e29-assistant-ui.test.tsx tests/koko-workspace-ui.test.tsx; npm run typecheck; npm test; npm run build` -> contained/focus-safe overlays, keyboard-complete menu/tabs, actionable first-run/empty/status/autosave states, 1366px and narrow smoke PASS | Builder 1 and 2 parallel only on disjoint owned files | `docs/m3-shell-onboarding-accessibility-gate.md` |
| M4 | O1-O6 | S8 | Builder 1 release/maker flow; Builder 2 Weave surface; R1/R2; T1/T2/T3 | M3 gate PASS; A1 replay evidence present | `npx vitest run tests/weave-v5-shape-ui.test.tsx tests/weave-v5-shape-document.test.ts tests/weave-v4-smart-object.test.ts; npm run typecheck; npm test; npm run build; npm run desktop:pack` -> surface-only Weave cleanup, A1 compatibility/replay, full gate, packaging and maker-flow smoke, checklist PASS | Integration milestone; no parallel hot-file edits | `docs/m4-weave-release-ready-gate.md` |

Mandatory gate-doc format is `.kilo/plans/tracker-a-quality-gates.md` section 2; PASS requires exact evidence, honest defects/deviations, and all protected-contract checks.

## 2. Per-worker todo lists

### Builder 1 — functional
- [ ] **B1-M1-01** `src/app/App.tsx`, `src/app/LibraryPanel.tsx`, `src/app/panels/libraryPanel.tsx`, `tests/koko-workspace-ui.test.tsx` — pass `openDialog` through `panelContext`; enable configured Insert and New entry forms; acceptance: Library custom-entry/Insert journeys complete without defaults/disabled action; verify `npx vitest run tests/koko-workspace-ui.test.tsx`.
- [ ] **B1-M1-02** `src/app/App.tsx`, `src/app/SketchView.tsx`, `README.md`, `src/ai/knowledge/**`, focused UI tests — remove `run:`, command examples, Ctrl+K/Command line teaching and other ordinary-UI CLI remnants; acceptance: no visible CLI syntax and docs describe GUI workflows; verify `rg -n "run:|sketch Earring|circle 0 0 12|Ctrl\\+K|Command line" src README.md` plus `npx vitest run tests/koko-workspace-ui.test.tsx`.
- [ ] **B1-M1-03** `src/app/App.tsx`, `src/app/Menu.tsx`, `src/app/panels/BenchWorkspace.tsx`, `tests/koko-workspace-ui.test.tsx` — expose Edit Select all/Delete and Bench material/calibration/fixture/measurement/specimen/result/release actions in menus; acceptance: each documented action is discoverable and executes its existing workflow; verify `npx vitest run tests/koko-workspace-ui.test.tsx`.
- [ ] **B1-M1-04** `src/app/CurveInspector.tsx`, `src/app/RelationPanel.tsx`, `src/document/commands.ts`, `src/app/store.ts`, focused curve/relation tests — add arbitrary numeric split and edit existing relation values; acceptance: position/value persists after reopen and replay; verify `npx vitest run tests/weave-v5-shape-document.test.ts tests/koko-workspace-ui.test.tsx`.
- [ ] **B1-M1-05** `src/app/panels/ComponentInspector.tsx`, numeric form panels, `src/app/store.ts`, `src/document/commands.ts`, focused functional tests — draft numeric changes and commit on blur/Enter; acceptance: one committed edit adds one command and one undo, invalid edit leaves document/command count unchanged; verify `npx vitest run tests/koko-workspace-ui.test.tsx tests/weave-v5-shape-document.test.ts`.
- [ ] **B1-M3-01** `src/app/App.tsx`, `src/app/store.ts`, first-run/empty panels, `src/ai/knowledge/**`, focused UI tests — add first-run guidance, one-action empty states, severity-coded status, save/autosave visibility and accurate shortcut sheet; acceptance: every empty state names its next action and status exposes severity/save state; verify `npx vitest run tests/koko-workspace-ui.test.tsx tests/e19-guide.test.tsx`.
- [ ] **B1-M3-02** `src/app/Menu.tsx`, `src/app/App.tsx`, focused UI tests — add `menuitem` roles, Arrow/Home/End navigation and tab `aria-controls`/roving `tabindex`; acceptance: menu/tabs are fully keyboard-operable with stable focus; verify `npx vitest run tests/koko-workspace-ui.test.tsx`.
- [ ] **B1-M4-01** `src/document/commands.ts`, `src/domain/objects.ts` (review only), `tests/weave-v4-smart-object.test.ts`, `tests/weave-v5-shape-document.test.ts` — preserve the approved A1 additive fields/commands, add replay and focused compatibility coverage, and make no further schema change; acceptance: old projects load and A1 commands replay deterministically; verify `npx vitest run tests/weave-v4-smart-object.test.ts tests/weave-v5-shape-document.test.ts`.
- [ ] **B1-M4-02** `src/app/App.tsx`, `src/app/store.ts`, `src/app/panels/**`, maker-flow tests — close release maker flows (create, edit, save/reload, undo/redo, export) without exposing syntax; acceptance: desktop/narrow maker flow completes and persists; verify `npx vitest run tests/koko-workspace-ui.test.tsx tests/koko-weave-ui.test.tsx`.

### Builder 2 — visual/shell
- [ ] **B2-M1-01** `src/app/panels/weavePanel.tsx`, Weave UI tests — draft/commit Weave numeric fields through the Builder 1 command path; acceptance: one committed Weave edit adds one command/one undo, invalid input changes nothing; verify `npx vitest run tests/weave-v5-shape-ui.test.tsx`.
- [ ] **B2-M3-01** `src/app/AssistantPanel.tsx`, `src/app/styles.css`, `src/app/styles/**`, `tests/e29-assistant-ui.test.tsx` — make `.assistant-overlay` workspace-contained with trap/restore focus while preserving `Bench assistant` and wide-assistant labels; acceptance: focus never escapes to the page and returns to the opener; verify `npx vitest run tests/e29-assistant-ui.test.tsx tests/koko-shell-layout.test.ts`.
- [ ] **B2-M3-02** `src/app/HelpPanel.tsx`, `src/app/styles.css`, `src/app/styles/**`, `tests/e19-guide.test.tsx` — move Help onto the shared overlay behavior with trap/restore and keep the protected Guide heading; acceptance: Help is contained, Escape closes, focus restores, heading unchanged; verify `npx vitest run tests/e19-guide.test.tsx`.
- [ ] **B2-M3-03** `src/app/styles.css`, `src/app/styles/**`, `src/app/Viewport3D.tsx`, visual tests — harmonize 2D/3D canvas background/grid and use amber for selection consistently; acceptance: one colour has one meaning across 2D/3D and no protected brand asset changes; verify `npx vitest run tests/koko-shell-layout.test.ts tests/weave-v5-shape-ui.test.tsx`.
- [ ] **B2-M3-04** `src/app/styles.css`, `src/app/styles/**`, `src/app/Viewport3D.tsx`, shell tests — keep header/workspace/footer shell operable at 1366px and narrow widths; acceptance: three rows remain, no `--shell-commandbar-h`, and drawers/overlays stay in `.workspace`; verify `npx vitest run tests/koko-shell-layout.test.ts`.
- [ ] **B2-M4-01** `src/app/panels/weavePanel.tsx`, `src/app/styles.css`, `src/app/styles/**`, Weave visual tests — convert high-value inline styles/fixed widths to semantic responsive sections; acceptance: surface cleanup only, no Weave IA redesign/command regression, narrow layout remains usable; verify `npx vitest run tests/weave-v5-shape-ui.test.tsx tests/weave-v4-ui.test.tsx`.
- [ ] **B2-M4-02** `src/app/styles.css`, `src/app/styles/**`, `public/splash.html`, brand/startup tests — final visual-regression pass across shell, splash, controls and Weave; acceptance: protected splash markup/brand hashes and >=3:1 control borders remain; verify `npx vitest run tests/koko-brand.test.ts tests/koko-startup.test.ts tests/koko-shell-layout.test.ts`.

### Researcher 1 — visible-CLI and maker-flow audit
- [ ] **R1-M0** `src/app/**`, `src/ai/knowledge/**`, `README.md` — baseline visible-CLI inventory and maker-flow map; acceptance: report separates ordinary UI, help/knowledge and internal implementation, with no false positive used to weaken coverage; verify `rg -n "run:|sketch Earring|circle 0 0 12|Ctrl\\+K|Command line" src README.md`.
- [ ] **R1-M1** `src/app/App.tsx`, `src/app/SketchView.tsx`, `src/app/LibraryPanel.tsx`, `src/app/RelationPanel.tsx`, `src/app/CurveInspector.tsx`, `src/ai/knowledge/**`, `README.md` — purge scan plus File/Library/Create/Edit/Bench/Export/Weave/Assistant maker-flow audit; acceptance: zero ordinary-UI CLI and every documented GUI action has a signal; verify the R1-M0 scan and `npx vitest run tests/koko-workspace-ui.test.tsx tests/koko-weave-ui.test.tsx`.
- [ ] **R1-M2** `src/app/**`, `README.md`, `src/ai/knowledge/**` — regression scan after visual changes; acceptance: no CLI syntax reintroduced by shell/visual work; verify the R1-M0 scan and `npx vitest run tests/koko-workspace-ui.test.tsx`.
- [ ] **R1-M3** `src/app/App.tsx`, `src/app/Menu.tsx`, first-run/empty panels, `src/ai/knowledge/**` — keyboard maker-flow audit; acceptance: a maker can create/edit/save/undo without a command prompt and receives an actionable next step; verify `npx vitest run tests/koko-workspace-ui.test.tsx tests/e19-guide.test.tsx`.
- [ ] **R1-M4** `src/app/**`, `README.md`, `src/ai/knowledge/**` — release maker-flow audit across create/edit/save/reload/undo/export; acceptance: flow completes at desktop/narrow widths with no syntax exposure; verify the R1-M0 scan and `npx vitest run tests/koko-workspace-ui.test.tsx tests/koko-weave-ui.test.tsx`.

### Researcher 2 — token, contrast, visual regression, canvas colours
- [ ] **R2-M0** `src/app/styles.css`, `src/app/styles/**`, `public/splash.html` — baseline undefined-token/contrast inventory; acceptance: every `var(--x)` resolves and control boundaries have measured ratios with a >=3:1 target list; verify `rg -n "var\\(--" src/app/styles.css src/app/styles` plus `npx vitest run tests/koko-shell-layout.test.ts`.
- [ ] **R2-M1** `src/app/**`, `src/app/styles.css` — verify functional UI changes do not introduce hardcoded colour/token drift; acceptance: no undefined var, no new colour meaning and controls remain >=3:1; verify the R2-M0 scan and `npx vitest run tests/koko-workspace-ui.test.tsx`.
- [ ] **R2-M2** `src/app/styles.css`, `src/app/styles/**`, `src/app/App.tsx`, `src/app/panels/weavePanel.tsx`, `public/splash.html` — token/contrast/visual-regression audit; acceptance: zero undefined vars, >=3:1 control borders, unified list rows, clean splash and no dead command-dock contract; verify the R2-M0 scan and `npx vitest run tests/koko-shell-layout.test.ts tests/koko-startup.test.ts`.
- [ ] **R2-M3** `src/app/SketchView.tsx`, `src/app/Viewport3D.tsx`, `src/app/styles.css`, `src/app/styles/**` — canvas colour harmonisation and narrow/1366px visual-regression check; acceptance: matching canvas/grid intent, amber selection meaning, and operable layouts with recorded images/measurements; verify `rg -n "#0c0e12|#050707|#ffd166|grid" src/app/SketchView.tsx src/app/Viewport3D.tsx src/app/styles.css` plus `npx vitest run tests/koko-shell-layout.test.ts`.
- [ ] **R2-M4** `src/app/panels/weavePanel.tsx`, `src/app/styles.css`, `src/app/styles/**`, `public/splash.html` — final token/contrast/canvas/Weave visual-regression audit; acceptance: no regression, undefined var or weak control boundary and Weave is surface-clean; verify the R2-M0 scan and `npx vitest run tests/weave-v5-shape-ui.test.tsx tests/koko-shell-layout.test.ts`.

### Tracker 1 — gate runs
- [ ] **T1-M0** `docs/m0-green-baseline-gate.md`, `scripts/prepare-brand-assets.ps1`, `package.json` — run/record reproducible assets, focused timing tests, typecheck, full test, build and package smoke; acceptance: PASS only with 0 failures/stalls, <5s timing margin and package assets; verify `npm run brand:prepare; npm run typecheck; npm test; npm run build; npm run desktop:pack`.
- [ ] **T1-M1** `docs/m1-functional-core-gate.md` — run focused maker-flow tests plus full gate; acceptance: PASS proves GUI completeness, CLI purge and one-edit/one-undo/failure-atomicity; verify `npx vitest run tests/koko-workspace-ui.test.tsx tests/koko-weave-ui.test.tsx; npm run typecheck; npm test; npm run build`.
- [ ] **T1-M2** `docs/m2-visual-foundation-gate.md` — run focused visual/startup/brand tests plus full gate; acceptance: PASS proves token, contrast, row, splash/mojibake and dead-CSS criteria; verify `npx vitest run tests/koko-shell-layout.test.ts tests/koko-startup.test.ts tests/koko-brand.test.ts; npm run typecheck; npm test; npm run build`.
- [ ] **T1-M3** `docs/m3-shell-onboarding-accessibility-gate.md` — run focused overlay/menu/tab tests plus full gate; acceptance: PASS proves focus safety, keyboard completeness, actionable feedback and desktop/narrow smoke; verify `npx vitest run tests/koko-shell-layout.test.ts tests/e29-assistant-ui.test.tsx tests/koko-workspace-ui.test.tsx; npm run typecheck; npm test; npm run build`.
- [ ] **T1-M4** `docs/m4-weave-release-ready-gate.md` — run Weave/replay focused tests, full gate, packaging and maker-flow smoke; acceptance: PASS includes A1 evidence, zero failures/stalls and shippable-increment checklist; verify `npx vitest run tests/weave-v5-shape-ui.test.tsx tests/weave-v5-shape-document.test.ts tests/weave-v4-smart-object.test.ts; npm run typecheck; npm test; npm run build; npm run desktop:pack`.

### Tracker 2 — plan compliance and diff review
- [ ] **T2-M0** M0 changed-file diff and `docs/m0-green-baseline-gate.md` — review asset script/wiring, six stale-test repairs, class-D/E fixes and scope; acceptance: only approved files/contracts changed and timing fixes are not timeout waivers; verify `git diff -- src/app/App.tsx src/app/SketchView.tsx src/app/store.ts src/document/commands.ts scripts/prepare-brand-assets.ps1 package.json tests/`.
- [ ] **T2-M1** M1 functional diff and `docs/m1-functional-core-gate.md` — review O2/O3, file ownership, one-command/one-undo and failure atomicity; acceptance: no owner violation, CLI leak or atomicity regression; verify `git diff -- src/app/App.tsx src/app/SketchView.tsx src/app/CurveInspector.tsx src/app/RelationPanel.tsx src/app/LibraryPanel.tsx src/app/Menu.tsx src/app/dialogs src/app/panels src/app/store.ts src/document/commands.ts tests/`.
- [ ] **T2-M2** M2 visual diff and `docs/m2-visual-foundation-gate.md` — review O4, protected contracts and CSS ownership; acceptance: no undefined token, weak required border, dead dock, brand/splash drift or unauthorized App/store/commands edit; verify `git diff -- src/app/styles.css src/app/styles src/app/panels/weavePanel.tsx src/app/AssistantPanel.tsx src/app/HelpPanel.tsx src/app/Viewport3D.tsx public/splash.html tests/`.
- [ ] **T2-M3** M3 shell/onboarding diff and `docs/m3-shell-onboarding-accessibility-gate.md` — review O5/O6, protected names/classes and A1 non-expansion; acceptance: keyboard/focus/state acceptance is demonstrated and protected contracts are unchanged; verify `git diff -- src/app/App.tsx src/app/Menu.tsx src/app/panels src/app/AssistantPanel.tsx src/app/HelpPanel.tsx src/app/styles.css src/app/styles tests/`.
- [ ] **T2-M4** M4 Weave/release diff and `docs/m4-weave-release-ready-gate.md` — review O1-O6, S8 surface-only cap and A1 replay/backward compatibility; acceptance: no full IA redesign, new schema, CLI regression or release-contract drift; verify `git diff -- src/app/panels/weavePanel.tsx src/app/styles.css src/app/styles src/app/App.tsx src/app/store.ts src/document/commands.ts src/domain/objects.ts tests/`.

### Tracker 3 — scope and process
- [ ] **T3-M0** `.kilo/plans/roadmap-and-worker-todos.md`, M0 status/diff — check partition, M0 wider exit gate and gate-doc completeness; acceptance: no scope/owner ambiguity and PM receives owner/roster status; verify `git status --short; git diff --name-only`.
- [ ] **T3-M1** `.kilo/plans/roadmap-and-worker-todos.md`, M1 status/diff — check S1-S3 deliverable completion, hot-file requests and report cadence; acceptance: each M1 item closes with evidence and no deferred work is silently added; verify `git status --short; git diff --name-only`.
- [ ] **T3-M2** `.kilo/plans/roadmap-and-worker-todos.md`, M2 status/diff — check S4 cap, parallel M1/M2 boundaries and protected-contract evidence; acceptance: visual work does not absorb functional scope or edit Builder 1 hot files; verify `git status --short; git diff --name-only`.
- [ ] **T3-M3** `.kilo/plans/roadmap-and-worker-todos.md`, M3 status/diff — check S5-S7 integration, accessibility evidence and watch-list status; acceptance: M3 closes only after M1/M2 integration and all O5/O6 signals; verify `git status --short; git diff --name-only`.
- [ ] **T3-M4** `.kilo/plans/roadmap-and-worker-todos.md`, M4 status/diff — check S8 surface-only cap, shippable-increment checklist and explicit out-of-scope list; acceptance: release increment is reviewed without commits/releases or scope growth; verify `git status --short; git diff --name-only`.

## 3. Worker brief template

```text
Milestone/stream: M# / S# — name; objective ids: O#
Owner/files: exact owned files; hot-file changes forbidden unless this worker owns them
Outcome: one maker-visible result
Acceptance: measurable test/UX signal, including failure behavior where relevant
Dependencies: completed milestone/streams and prior owner state
Protected contracts: brand hashes/ICO frames, product/installer naming, index/package identity,
  Guide/Assistant names, splash markup, left-closed/right-closed, accessible menu/tab/tool/dialog names
Verification: focused Vitest command; npm run typecheck; npm test; npm run build;
  npm run desktop:pack and maker smoke where affected
Non-goals: explicit exclusions from the approved plan
Handoff: gate doc path, exact results/counts, changed-file list, warnings, timing headroom, defects/deviations
```

## 4. Diff review checklist

- [ ] Only partition-owned files changed; App.tsx/store.ts/commands.ts remain Builder 1-only and styles.css Builder 2-only.
- [ ] No schema/IPC/storage-key/app-identity/file-compatibility change; A1 changes are limited to the accepted additive fields/commands and include replay/focused evidence.
- [ ] No ordinary-UI CLI syntax, hidden affordance or dead command-dock contract.
- [ ] One committed numeric edit = one command = one undo; failed edit changes neither document nor command count.
- [ ] Semantic tokens are defined before use; no undefined vars, new hardcoded theme drift or required control boundary below 3:1.
- [ ] Menu/tab keyboard path, focus trap/restore, ARIA relationships, reduced motion, 1366px and narrow behavior are checked.
- [ ] Protected brand hashes/ICO frame set, exact accessible names, splash markup and shell class names are unchanged.
- [ ] Focused tests, typecheck, full test and build pass; timing headroom, warnings, packaging and smoke evidence are recorded.
- [ ] Scope remains within S0-S8; no primitive library, light theme, full Weave IA, geometry, manufacturing or embedded-sketch completion work.

## 5. Tracker milestone duty roster

| milestone | T1 gates | T2 diff/contract review | T3 scope/process | required PM report |
|---|---|---|---|---|
| M0 | run/record M0 gate; status PASS/FAIL/BLOCKED | asset/test/schema/protected-contract diff | owner and file-partition check | exact command counts, timing margin, packaging result, defects, owner blockers |
| M1 | run/record functional/full gate | O2/O3, ownership, atomicity diff | deliverable/scope and request log | CLI scan, maker flows, command/undo evidence, deviations, blockers |
| M2 | run/record visual/full gate | O4/token/contrast/protected-contract diff | S4 cap and parallel-boundary check | undefined vars, contrast ratios, visual regressions, warnings, blockers |
| M3 | run/record a11y/full and smoke gate | O5/O6, focus/ARIA/contract diff | integration and watch-list check | focus/keyboard/overlay/narrow evidence, state coverage, blockers |
| M4 | run/record Weave/full/package/maker gate | O1-O6, A1 replay, S8 cap diff | final scope and shippable-increment check | PASS/FAIL/BLOCKED, full evidence, A1 status, residual risks, explicit release recommendation |

Researchers report audit evidence to the PM and affected owner; they do not self-approve a gate. T1 owns gate status, T2 owns contract findings, T3 owns scope/process findings.

## 6. Dependency and conflict map

- Integration order: **M0 -> M1/M2 -> M3 -> M4**; M1 and M2 may run concurrently only on disjoint owned files.
- Hot files: `src/app/App.tsx`, `src/app/store.ts`, `src/document/commands.ts` are Builder 1-only; `src/app/styles.css` is Builder 2-only. `src/app/styles/**` is Builder 2-only.
- Non-owner needing a hot-file edit posts `board_post` type **ASK**, to **ALL**, with owner, file, exact old/new text or bounded diff, reason and affected test; the owner applies/reviews it. The requester must not edit the hot file while the request is pending.
- Non-hot conflicts are resolved by ownership first; the other worker proposes the same bounded ASK format and waits for the current owner state before applying non-hot changes.
- Functional dependency: B2-M1-01 needs Builder 1's approved atomic command/store path; B1-M3 canvas items need Builder 2 tokens; M3 needs M1+M2 integrated; M4 needs M3 PASS.

## 7. Risk watch list

1. **Test determinism failure:** a focused or full suite stalls, fails nondeterministically, or class-D/E lacks honest margin below 5s; PM pauses the round until fixed or explicitly budgeted.
2. **Protected-contract/contract drift:** a change requires altering brand hashes/ICO frames, identity, IPC/storage/file compatibility, accessible names, splash markup, shell classes, or expanding schema beyond the A1 exception; PM pauses.
3. **Scope-cap breach:** S8 becomes a full Weave IA redesign, or primitive library, light theme, new geometry/manufacturing, embedded-sketch completion, or release work enters the round; PM pauses.
4. **Hot-file conflict/overwrite:** App.tsx/store.ts/commands.ts/styles.css has concurrent edits, an unresolved patch request, or evidence that owner state was overwritten; PM pauses affected milestone.
5. **Release-evidence failure:** assets/package smoke, full gate, maker flow, protected-contract check, or required warning disposition cannot be evidenced; PM pauses the release-ready claim, not merely the affected feature.
