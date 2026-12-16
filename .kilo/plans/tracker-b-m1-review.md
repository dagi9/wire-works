# TRACKER-2 — M1 functional-core diff/contract review

Review date: 2026-12-15. Read-only static diff review; no test suite, source edit, or commit.

## Verdict

**ACCEPT WITH FIXES.** The direction is sound, but M1 cannot close: one O3 invalid-edit violation, an incomplete no-CLI purge, and missing focused proof for every B1-M1 todo remain.

## Per-todo coverage

- **B1-M1-01 — PARTIAL.** Wiring is real: `openDialog` is defined (`src/app/App.tsx:85`), passed in `panelContext` (`:484-495`), typed in `src/app/panels/registry.ts:33-37`, and forwarded by `src/app/panels/libraryPanel.tsx:15-19`. Insert now routes to a configuration dialog (`src/app/LibraryPanel.tsx:142-166`; `src/app/dialogs/WorkspaceDialogs.tsx:28-35`; `src/app/dialogs/LibraryDialogs.tsx:10-28`), and New entry is enabled when the callback exists (`src/app/LibraryPanel.tsx:232-239`; `src/app/dialogs/LibraryDialogs.tsx:39-73`). No App-level focused test proves these journeys.
- **B1-M1-02 — PARTIAL.** Rendered shell syntax is gone (`src/app/SketchView.tsx:1334-1340`; `tests/koko-workspace-ui.test.tsx:134-147`), and internal grammar remains intact (`src/app/store.ts:165-171`; `src/app/actionPresentation.ts:130-137`; `src/app/assistantStore.ts:48-51`). But maker-facing README still teaches command syntax and a command dock (`README.md:28-38`, especially `:39`), while assistant knowledge still teaches exact commands/command bar (`src/ai/knowledge/01-workflow.md:67-85`; `02-commands.md:1-124`; `04-techniques.md:8-9`; `08-troubleshooting.md:7-9,22`; `09-the-app.md:40-43`; `10-boundaries.md:10-13,26`). No static scan covers README/knowledge.
- **B1-M1-03 — PARTIAL.** Edit exposes Select all/Delete (`src/app/App.tsx:555-566`) and Bench exposes all seven requested actions (`:594-605`). They reuse `selectAll`/`deleteSelection` (`:445-482`) and `BenchWorkspace`’s existing dialog state/forms (`src/app/BenchWorkspace.tsx:16-183`), without duplicated business logic. No focused test asserts discoverability or dispatch.
- **B1-M1-04 — PARTIAL.** Numeric split position is implemented (`src/app/CurveInspector.tsx:97-98,183-212`; reducer validation `src/document/commands.ts:1815-1837`). Existing wrap/tangent/offset values can be edited via one `relation.update` (`src/app/RelationPanel.tsx:52-130,274-290`; reducer `src/document/commands.ts:1659-1689`). No focused test proves persistence/reopen/replay for either path.
- **B1-M1-05 — PARTIAL.** Component and curve numeric fields draft and commit on blur/Enter (`src/app/ComponentInspector.tsx:46-87,320-377`; `src/app/CurveInspector.tsx:52-77,155-158`); relation fields do the same (`src/app/RelationPanel.tsx:77-130`); Weave uses `AtomicNumberInput` (`src/app/panels/weavePanel.tsx:305-370,1383-1533`; report-only, Builder 2 owned); Project Settings emits one `project.updateSettings` (`src/app/dialogs/ProjectDialogs.tsx:33-60`); Library insert/custom forms emit one command (`src/app/dialogs/LibraryDialogs.tsx:10-28,39-73`). No numeric field still dispatches per keystroke. However arc radius is silently clamped to `0.05` (`src/app/CurveInspector.tsx:45`), so an invalid negative radius **changes the document**, violating O3. Focused one-command/one-undo/failure tests are missing except Weave.

## Atomicity (O3)

- Failure atomicity is structurally sound: `applyCommand` runs before the envelope is appended (`src/document/store.ts:24-28`); a throw is caught without replacing the document (`src/app/store.ts:149-162`). One command therefore adds one log entry/undo step.
- Component invalid values return before dispatch (`src/app/ComponentInspector.tsx:54-66`); Weave invalid values return/reset before dispatch (`src/app/panels/weavePanel.tsx:327-348`). Relation invalid values also return before dispatch (`src/app/RelationPanel.tsx:90-106`).
- **Violation:** Curve arc radius uses `Math.max(0.05, v)` (`src/app/CurveInspector.tsx:45`); negative/zero input becomes a successful `curve.setSegments`, despite the reducer requiring positive radius (`src/document/commands.ts:962-965`). A failed edit therefore changes the document and command count.
- Project Settings and Library insert each submit exactly one command; neither emits two commands. Text-only Component fields still dispatch per keystroke (`src/app/ComponentInspector.tsx:247-252,344-347`), but numeric fields are draft/commit.

## A5 compliance

- **Static compliance; no A5 violation found.** New vocabulary is additive only: `project.updateSettings` (`src/document/commands.ts:101-107`, applied `:1584-1594`) and `relation.update` (`:149-154`, applied `:1659-1689`).
- Envelope remains `{seq,command}` (`src/document/store.ts:24-28`); `PROJECT_SCHEMA` remains `wireworks.project/0.1` (`src/domain/project.ts:7`); storage-key, IPC, `electron-builder.yml`, `index.html`, and identity files have no diff. `package.json:11-13` adds only brand scripts; description/name are unchanged (`:2-5`).
- Old-project load and old-log replay paths remain intact (`src/document/store.ts:51-74`). Focused A5 replay/legacy-load evidence is absent, but PM R3 defers it to M4, not M1.

## Library and menus

- Library wiring/configuration/custom-entry: **CLEAR**, subject to the missing focused journey test above (`src/app/App.tsx:484-495`; `src/app/LibraryPanel.tsx:142-166,232-239`; `src/app/panels/libraryPanel.tsx:15-19`).
- Edit/Bench completeness and workflow reuse: **CLEAR**, subject to the missing focused menu test (`src/app/App.tsx:555-566,594-605`; `src/app/BenchWorkspace.tsx:162-183`).

## Protected contracts

- **No drift found.** Brand hashes/7-frame ICO assertions unchanged (`tests/koko-brand.test.ts:19-51`); product/installer identity unchanged (`:54-69`); package description unchanged (`package.json:5`); title unchanged (`index.html:6`); Guide heading unchanged (`src/app/HelpPanel.tsx:223`); Assistant dialog/labels unchanged (`src/app/AssistantPanel.tsx:442-445,484`); splash markup unchanged (`public/splash.html:49-53`); `left-closed`/`right-closed` unchanged (`src/app/App.tsx:728`; test `tests/koko-workspace-ui.test.tsx:165-176`). Existing accessible menu/tab/tool/dialog assertions remain.

## Test quality

- Strong: no-dock/no-Ctrl+K DOM assertion (`tests/koko-workspace-ui.test.tsx:134-147`); ring one-command/one-undo (`:86-112`); Weave no-command-on-change, one-command/one-undo, and invalid-no-change (`tests/weave-v5-shape-ui.test.tsx:84-117`); assistant hides raw syntax (`tests/e29-assistant-ui.test.tsx:94-118`).
- Weak/incomplete: Component test checks only the last command type, not command count/undo (`tests/e21-components-ui.test.tsx:140-155`), and invalid test checks project values but not command count (`:157-172`). Library tests instantiate the panel without the new callbacks, so they exercise fallback insertion and cannot catch missing wiring (`tests/e26-library-ui.test.tsx:100-140`). No focused tests cover Library App wiring, Edit/Bench menus, numeric split, relation update, or Project Settings.
- No reviewed M1 test was deleted or weakened; Guide’s parser test was correctly re-specified as structured GUI actions (`tests/e19-guide.test.tsx:32-57`).

## Blockers and required fixes

1. **BLOCKING — invalid Curve edit mutates O3 state.** Remove the radius clamp; reject non-finite/non-positive radius before dispatch; add a test asserting invalid input leaves document and command count unchanged (`src/app/CurveInspector.tsx:45,52-77`).
2. **BLOCKING — B1-M1-02 purge incomplete.** Rewrite README historical CLI/dock text and maker-facing knowledge to GUI workflows; remove exact command examples from `src/ai/knowledge/**`. Keep `src/app/commandLine.ts` and the assistant tool parser internal, but rewrite `src/ai/tools.ts:47` so it no longer says the maker types in a command bar. Add a static scan for README/knowledge.
3. **BLOCKING — focused M1 acceptance evidence missing.** Add App-level tests for: Library Insert/custom-entry configuration and command count; Edit/Bench action discoverability and existing-workflow dispatch; arbitrary split persistence/replay; relation update persistence/replay and invalid no-change; Project Settings one-command/one-undo and invalid no-change; Component/Curve one-command/one-undo and invalid no-change.
4. **BLOCKING for milestone close — gate evidence absent.** Write `docs/m1-functional-core-gate.md` with Builder 1’s exact focused/full results, warnings, deviations, and protected-contract checks; Tracker 1 must independently run the bounded gate.

## Non-blocking findings

- Relation edit ignores a reducer rejection’s return value, so a rejected value leaves the document unchanged but shows no field error (`src/app/RelationPanel.tsx:90-106`); improve feedback later without weakening atomicity.
- A5 replay/legacy evidence is deferred to M4 by PM R3; record it there. Menu keyboard semantics remain M3, not M1.
