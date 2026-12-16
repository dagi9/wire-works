# M1 functional-core gate — PASS

Status: **PASS.** Builder 1's focused M1 and compatibility evidence is green, including the post-fix assistant/GUI/split run at 60/60. Tracker 1's final independent verification recorded `npm run typecheck` PASS with zero diagnostics and the bounded full suite PASS: 78/78 files, 1,027/1,027 tests, 0 failed, 0 skipped, 408.51 s, with no collection stall, worker stall, or test timeout.

## What shipped

- The Library panel's **New entry…** journey creates a maker-owned preset, and **Insert** opens the selected entry's configuration form before adding content.
- The Edit menu exposes selection-wide **Select all** and **Delete**; the Bench menu exposes material, calibration, fixture, measurement, specimen, result and release workflows through the existing Bench forms.
- The Curve inspector splits a curve at an arbitrary position, and the Relations inspector edits an existing relation value.
- Project Settings, component fields, curve fields and relation fields commit one accepted numeric edit as one command and one undo.
- Invalid numeric input is rejected before dispatch, so neither the document nor the command count changes.
- User-facing README and assistant knowledge now describe menus, forms, panels and inspectors rather than command syntax or a command dock.
- The assistant's internal action dispatcher remains intact; only its user-facing description was changed.
- The workspace contains the explicit `#workspace-overlay-host` used by the wide Assistant and Help overlays.
- A1/A4/A5 compatibility evidence covers legacy projects and autosaves, deterministic replay, optional embedded-weave fields, owned-sketch deletion and embedded-source consumer exclusion.

## What deliberately did not change

- `PROJECT_SCHEMA` remains `wireworks.project/0.1`.
- The `{seq, command}` log envelope, storage keys, IPC channels, application identity and file compatibility are unchanged.
- The internal command parser and the assistant's internal tool implementation remain available.
- `src/app/commandLine.ts` and the assistant's internal action vocabulary were not banned or removed.
- No primitive UI library, light theme, full Weave information architecture redesign or `index.html` change was introduced.
- `clear-caches.bat` remains untouched as pre-existing untracked debris and is excluded from packaging/commit proposals.

## Scope completed

| ID | Work | Status | Note |
|---|---|---|---|
| F6 | `ProjectDialogs.tsx` command type import | PASS | Typecheck is green. |
| F1 | Reproducible brand generation with `build/` absent | PASS | Brand assets regenerate successfully from `npm run assets:brand`. |
| B1-M1-01 | Library custom-entry and configured Insert journeys | PASS | App-level focused journey test added. |
| B1-M1-02 | GUI-first ordinary documentation | PASS | README and all ten knowledge files scanned by a static regression test. |
| B1-M1-03 | Edit and Bench workflow completeness | PASS | Edit actions and all seven Bench entry workflows are covered at App level. |
| B1-M1-04 | Arbitrary split and editable relation values | PASS | Focused tests prove persistence and deterministic replay. |
| B1-M1-05 | One edit / one command / one undo and failure atomicity | PASS | Project Settings, Component and Curve cases are covered, including invalid input. |
| F7 | Workspace overlay host | PASS | Host is the last child of `.workspace`; focused containment test added. |
| B1-M4-01 | A1/A4/A5 compatibility and consumer-exclusion evidence | PASS | Focused compatibility file added; Tracker 1's final independent full gate is green. |

## Evidence

Builder 1 focused evidence, run without the bounded full suite or production build:

```text
npx vitest run tests/koko-m1-functional-core.test.tsx --maxWorkers=2 --testTimeout=5000
  -> 1/1 file passed; 9/9 tests passed; 0 failed; 16.23 s

npx vitest run tests/koko-m1-compatibility.test.tsx --maxWorkers=2 --testTimeout=5000
  -> 1/1 file passed; 6/6 tests passed; 0 failed; 13.55 s

npx vitest run tests/koko-m1-functional-core.test.tsx tests/koko-m1-compatibility.test.tsx --maxWorkers=2 --testTimeout=5000
  -> 2/2 files passed; 15/15 tests passed; 0 failed; 16.80 s

npm run typecheck
  -> exit 0; tsc --noEmit produced no diagnostics
```

Prior F1 focused evidence:

```text
npx vitest run tests/koko-brand.test.ts --maxWorkers=2 --testTimeout=5000
  -> 1/1 file passed; 4/4 tests passed; 0 failed
```

F1 generation proof:

```text
build/ deleted
npm run assets:brand
  -> exit 0
  -> build/icon.ico regenerated (22,726 bytes)
  -> build/icon.png regenerated (24,116 bytes; 512x512)
```

Tracker 1 independent stable-tree evidence (`.kilo/plans/tracker-a-gate-verification.md`):

```text
npm run typecheck
  -> PASS; exit 0; zero diagnostics.

Focused milestone suite
  -> PASS; 10/10 files, 79/79 tests, 0 failed, 0 skipped; 44.13 s.

npm run build
  -> PASS; exit 0; 1,812 modules transformed; Vite built in 56.83 s.

npm run desktop:pack
  -> PASS; completed within the 25-minute cutoff and produced release/win-unpacked.

npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> PASS; 78/78 files collected, 1,027/1,027 tests, 1,027 passed, 0 failed, 0 skipped; 408.51 s.
  -> No collection stall, worker stall or timeout.
```

Builder 1 post-fix focused evidence:

```text
npx vitest run tests/e29-assistant.test.ts tests/koko-m1-functional-core.test.tsx tests/e14-pen.test.tsx --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> PASS; 3/3 files, 60/60 tests, 0 failed, 0 skipped; 17.78 s.
```

The final bounded full-suite verification is complete: 78/78 files and 1,027/1,027 tests passed, with 0 failed and 0 skipped.

## Tests added

- `tests/koko-m1-functional-core.test.tsx`
  - Library custom-entry and configured Insert journey.
  - Static no-command-syntax scan over `README.md` and every `src/ai/knowledge/*.md` file.
  - Edit Select all/Delete and all seven Bench workflow entries.
  - Arbitrary split persistence/replay.
  - Invalid GUI split positions (`0`, `1`, negative, greater than `1`, non-numeric) are rejected without changing the document or command count.
  - Relation value persistence/replay and invalid no-change.
  - Curve, Component and Project Settings one-command/one-undo and invalid no-change.
  - Workspace overlay-host containment and protected Assistant names.
- `tests/e29-assistant.test.ts`
  - Representative command parsing includes the no-position and explicit-position split forms.
  - The GUI-first knowledge assertion now checks the current inspector split contract instead of requiring obsolete CLI syntax.
  - Assistant execution proves the default split at `0.5`, an explicit split at `0.25`, and rejection of invalid positions without document or command mutation.
- `tests/koko-m1-compatibility.test.tsx`
  - Legacy project load without newer relation/library records.
  - Existing autosave key and old-log round-trip.
  - A5 `relation.update` and `project.updateSettings` deterministic replay.
  - Four accepted weave commands, `weaveOwner`, `sketchContents` and optional `shapeSemanticsVersion` round-trip.
  - Owned master/base sketch deletion with the weave.
  - Embedded-source exclusion from clipboard, cut list, jig, SVG/DXF/STEP/STL, object tree and strand selection.

## Defects found and fixed

- `CurveInspector.tsx` clamped an invalid arc radius to `0.05` and committed it. The clamp was removed; a non-finite or non-positive radius is rejected before dispatch and leaves the document and command count unchanged.
- Numeric Enter handling in Component, Curve and Relation fields could rely on a synthetic blur event. Enter now commits the draft directly, while blur remains the other commit path.
- README and assistant knowledge still described command syntax and the old command surface. The ordinary maker guidance is now GUI-first, and the static scan covers every knowledge file.
- Embedded owned sketches could be found by clipboard and cut-list consumers. Clipboard collection/owner lookup and cut-list lookup now skip `weaveOwner` sketches; strand selection uses top-level sketch objects only.
- `ProjectDialogs.tsx` was missing the `Command` type import, and the brand script resolved `build/` before creating it. Both were repaired and proven.

## Deviations from the plan

- **A5:** `project.updateSettings` and `relation.update` are the only additional persisted command vocabulary in this work. They use the existing `{seq, command}` envelope and are covered by deterministic replay tests. No schema, storage, IPC, identity or file-format change accompanies them.
- **A1/A4:** The embedded-sketch fields and four weave command types remain the PM-approved bounded exception. `shapeSemanticsVersion` stays optional and defaults to legacy behavior when absent; no other recipe or persistence surface changed.
- Builder 1 deliberately did not run the bounded full suite or production build because Tracker 1 owns that independent sequence. Tracker 1's final independent suite covered 78 files / 1,027 tests with 0 failed and 0 skipped in 408.51 s, supporting the PASS status.

## Exit criteria

- [x] F6 typecheck repair landed.
- [x] F1 absent-`build/` brand-generation proof landed.
- [x] B1-M1-01 through B1-M1-05 implemented with focused App-level evidence.
- [x] M1-FIX-1 invalid arc radius rejected without document or command mutation.
- [x] M1-FIX-2 README/knowledge GUI-first purge and static regression scan landed.
- [x] M1-FIX-3 focused Library, Edit/Bench, split/relation and numeric atomicity evidence landed.
- [x] F7 workspace overlay host landed and answered.
- [x] B1-M4-01 A1/A4/A5 focused compatibility/replay/consumer evidence landed.
- [x] Builder focused tests pass with 0 failures.
- [x] Current-tree `npm run typecheck` passes with 0 diagnostics.
- [x] Tracker 1 records a current-tree production build with exit 0.
- [x] Tracker 1 records a successful current-tree desktop packaging smoke with `release/win-unpacked`.
- [x] Tracker 1 records the final bounded full suite with 0 failures and no stall: 78/78 files, 1,027/1,027 tests, 0 failed, 0 skipped, 408.51 s.
- [x] Tracker 1 independently marks the M1 gate PASS.
