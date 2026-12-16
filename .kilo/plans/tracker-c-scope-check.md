# TRACKER-3 — scope / partition / process audit

Audit date: 2026-12-15. Read-only tree review; no source edit, test run, or commit. Snapshot is concurrent: Builder 2 has already begun M3 edits while M0/M2 remain closed.

## 1. PARTITION CHECK — FAIL (8 files outside the stated partition)

Partition-valid changes are Builder 1 (`App.tsx`, `CurveInspector`, `LibraryPanel`, `RelationPanel`, `SketchView`, `panels/libraryPanel`, `panels/registry`, `store`, `commands`, `actionPresentation`, `dialogs/**`, assigned `features/weave/**`, `geometry/**`, `package.json`) or Builder 2 (`styles.css`, `styles/**`, `weavePanel`, `AssistantPanel`, `HelpPanel`, `Viewport3D`, `splash.html`, visual/shell/Weave tests). `tests/koko-shell-layout.test.ts` and `tests/koko-workspace-ui.test.tsx` are PM-assigned to Builder 1 and are not violations. No diff exists for `index.html`, `vite.config.ts`, or `tests/setup.ts`.

Outside partition (owner unresolved; exact diff hunks):
- `src/ai/agent.ts`: `@@ -2,0 +3`, `@@ -24 +25`, `@@ -25,0 +27,4`, `@@ -133,0 +139`, `@@ -135,0 +142,2` — assistant tool/record wiring.
- `src/ai/tools.ts`: `@@ -2,0 +3`, `@@ -206,0 +208`, `@@ -208,2 +210,2`, `@@ -212 +214`, `@@ -216,0 +219`, `@@ -219 +222` — assistant tool execution/presentation.
- `src/app/ComponentInspector.tsx`: `@@ -66 +66`, `@@ -79 +79,4` — numeric draft/commit behavior.
- `src/app/GroupPanel.tsx`: `@@ -52,0 +53`, `@@ -63 +64`, `@@ -162,0 +164,14`, `@@ -177,9 +192,12` — group editing.
- `src/app/helpContent.ts`: `@@ -0,0 +1,2`; `@@ -10,4 +12,4`, `@@ -20 +22`, `@@ -36 +38`, `@@ -42,3 +44,3`, `@@ -60 +62,8`, `@@ -65 +74`, `@@ -70 +79,2`, `@@ -84 +94`, `@@ -89,5 +99,5`, `@@ -100,3 +110,3`;
  `@@ -109,3 +119,3`, `@@ -117 +127`, `@@ -119 +129`, `@@ -124 +134`, `@@ -126 +136`, `@@ -133,4 +143`, `@@ -141,6 +148,2`, `@@ -151 +154`, `@@ -153,6 +156`, `@@ -164,5 +162,5`, `@@ -175,4 +173`, `@@ -183,5 +178,2`;
  `@@ -192,5 +184,2`, `@@ -203,5 +192`, `@@ -212 +197`, `@@ -214,5 +199`, `@@ -224 +205`, `@@ -229 +210`, `@@ -235 +216`, `@@ -253,2 +234,2`, `@@ -268 +249`, `@@ -289 +270`, `@@ -307 +288`, `@@ -342,2 +323,2` — Guide copy/actions.
- `src/app/shapeOutline.ts`: `@@ -11,0 +12`, `@@ -14 +15,17`, `@@ -106,0 +124,508` — canonical outline/path geometry.
- `src/app/BenchWorkspace.tsx`: new file, `@@ -0,0 +1,184` — materials/calibration/measurement/specimen/result/release workflows.
- `clear-caches.bat`: new file, `@@ -0,0 +1,281` — unrelated destructive cache-cleaning utility; attribution unknown.

Ownership clarification is not scope approval: `src/features/weave/**` and `src/geometry/**` are Builder 1-owned, but their new geometry remains subject to the scope cap.

## 2. SCOPE-CAP CHECK — FAIL / HOLD

- No React primitive-library dependency (the `package.json` diff adds only `assets:brand`, `prebuild`, `prepack`) and no light-theme implementation.
- No new branch/tag/commit: HEAD remains `a92e73a` (2026-12-08), only `main`, pre-existing tags `v1.0.0`/`v2.0.0`, reflog only the 2026-12-09 clone.
- No evidence of a full Weave IA redesign; `weavePanel.tsx` is primarily the existing smart-object/atomic-edit surface.
- The integrated tree nevertheless contains out-of-scope feature work beyond A1/A4: new warp geometry (`src/geometry/sketchWarp.ts`, new 160 lines), 3D path/fixed-station weaving (`path3d.ts` `@@ -159,0 +160,42`; new `smartShapeWeave.ts`, 213 lines), 508-line outline expansion, convert/warp/base-sketch flow, and manufacturing Bench workflows. These appear pre-existing/in-flight rather than introduced by M0/M2, but ownership does not make them in-scope and their integration is not PM-approved as completed work.

## 3. A1/A4 CHECK — FAIL (two additional persisted command schemas)

- Accepted and unchanged in shape: `src/domain/objects.ts:83-117,213-216`; the four accepted commands are now `src/document/commands.ts:468-518`; A4 `shapeSemanticsVersion?: 2` is at `recipe.ts:93-94`, omitted from defaults and gated by `=== 2`, so absent values retain the legacy solver path.
- Other persisted additions exist outside A1: `RelationChanges` plus `project.updateSettings` (`commands.ts:87-106`) and `relation.update` (`commands.ts:148-154`). Command types are replayed/persisted, so these are schema expansion unless PM expressly admits them.
- No other IPC-channel, storage-key, app-identity, or file-compatibility diff was found; `package.json` description and identity files are unchanged.
- Required A1/A4 replay/legacy evidence is absent: no focused test mentions the four weave commands, `weaveOwner`, `sketchContents`, or `shapeSemanticsVersion`.

## 4. HOT-FILE / OVERWRITE CHECK — CLEAR of overwrite; integration still blocked

- `App.tsx` has one coherent `App`, current menu/dialog/Bench/overlay code, and matching diff hunks; no duplicated or reverted block. The requested workspace-overlay host is not yet applied.
- `store.ts` has one coherent store; weave-sketch edit state and status presentation match its diff, with no duplication/lost undo/autosave path.
- `commands.ts` has unique `normalizeCommand`/`applyCommand` blocks and unique command cases; diff additions are coherent with A1/A4 and M1 command work.
- `styles.css` is intentionally reduced to four imports and the four `styles/**` files exist; no duplicated CSS/reverted split. No overwrite evidence, but unresolved owner requests remain (App host and `ProjectDialogs.tsx` missing `Command` import; current typecheck is blocked).

## 5. MILESTONE EVIDENCE CHECK — M0/M2 CLOSED

- `docs/m0-green-baseline-gate.md` exists and claims PASS: reproducible PNG/7-frame ICO, focused 41/41, bounded full 76/76 files and 1000/1000 tests in 344.71 s, zero type diagnostics, build PASS, shape 224 ms and Guide 426 ms headroom, and recorded chunk warning. It admits unbounded `npm test` can stall and `desktop:pack` timed out at 15 min with no `release/win-unpacked`.
- M0 still needs: F1 fix/proof for `scripts/prepare-brand-assets.ps1:16-21` with `build/` absent; current integrated-tree typecheck fix; A1/A4 replay/legacy/owned-sketch-deletion evidence; then Tracker 1's independent non-concurrent re-run and PASS record. The packaging timeout itself does **not** defeat M0's reproducible asset-smoke criterion, but it blocks an M4 installer/release claim.
- `docs/m2-visual-foundation-gate.md` is absent. Theme-drift fixes now appear present in `Viewport3D.tsx` and `styles/shell.css`; Builder 2 reports the latest full run found 2 obsolete `weave-v4-ui` expectations, then focused Weave tests passed 17/17. M2 still needs its house-style gate doc, the Builder 1 typecheck fix, and Tracker 1's independent focused/full re-run.

## 6. PM PAUSE-TRIGGER STATUS

1. **Test determinism — TRIGGERED:** the M0 doc admits unbounded `npm test` stalls; a bounded green run and builder timing repairs do not yet prove the required independent run.
2. **Contract/schema drift — TRIGGERED:** `project.updateSettings` and `relation.update` are persisted additions outside A1/A4.
3. **Scope-cap breach — TRIGGERED for integrated-tree acceptance:** new geometry, embedded-sketch completion, and manufacturing workflows are present beyond the bounded exception; attribution is unresolved.
4. **Hot-file/process conflict — TRIGGERED:** unresolved `App.tsx`/`ProjectDialogs.tsx` patch requests and early M3 work while M0/M2 are closed; no overwrite proof.
5. **Release-evidence failure — NOT TRIGGERED now:** no M4 release claim is made; packaging timeout is a future M4 blocker, while missing M2 gate evidence blocks M2 PASS only.
