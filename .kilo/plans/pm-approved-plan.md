# PM APPROVED PLAN — koko wire works usability + craft-tool quality round

Decision date: 2026-12-15. PM: Lead PM (main).
Inputs: `.kilo/research/functional-ux-audit.md` (R1), `.kilo/research/visual-ui-audit.md` (R2),
`.kilo/plans/tracker-a-quality-gates.md` (T1), `.kilo/plans/tracker-b-plan-compliance.md` (T2),
`.kilo/plans/tracker-c-plan-and-roadmap.md` (T3).

## 1. Decision

**APPROVED with amendments.** Tracker C's plan is accepted as the round plan. Three amendments
follow (section 3). The React primitive library and light theme stay deferred; the Weave stream is
capped at surface cleanup.

## 2. Ratified objectives (PM owns these; trackers expand them into roadmap + todos)

**O1 — Trustworthy green baseline.** `npm run typecheck`, `npm test` and `npm run build` exit 0 with
zero failed tests, no stalled worker, no near-limit timeout, and reproducible packaging assets.

**O2 — GUI-complete maker workflows.** File, Library, Create, Edit, Bench, Export, Weave and Assistant
expose their documented actions with no command syntax visible anywhere in the ordinary UI.

**O3 — Atomic numeric editing.** Every committed numeric edit produces exactly one document command
and exactly one undo step; a failed edit leaves the document and command count unchanged.

**O4 — Coherent craft-tool visual system.** All chrome uses semantic tokens, no undefined CSS variable
remains, control boundaries reach >= 3:1 contrast, one colour has one meaning, and the dead
command-dock contract is gone.

**O5 — Accessible, operable shell.** Assistant and Help overlays are contained and focus-safe; menus
and tabs are keyboard-complete; narrow and 1366px layouts remain operable.

**O6 — Actionable states and feedback.** First-run guidance, empty states with a next action,
severity-coded status, autosave/save visibility, and an accurate shortcut sheet.

## 3. Amendments to the plan

**A1 — Schema exception (explicit and bounded).** The embedded-sketch work already in the working tree
adds `SketchObject.weaveOwner`, `WeaveSketchContents` and `WeaveObject.sketchContents`
(`src/domain/objects.ts:83-117,213-216`) plus four command types (`src/document/commands.ts:440-496`).
Those additive, optional, versioned fields are **accepted as an approved exception** to the default
no-schema-change rule, because they are already in flight and remain backward compatible. Conditions:
no further schema expansion this round; replay evidence and focused tests for the new fields are
required; the embedded-sketch plan is otherwise out of scope — this round must not break it.

**A2 — M0 is wider than the plan states.** M0 must also deliver: (a) reproducible brand-asset
generation — `scripts/prepare-brand-assets.ps1` wired into a package script/CI step so the deleted
`build/icon.ico` + `build/icon.png` cannot silently recur; (b) the class-D shape-weave test budget fix
(4.083s under contention, 600x600 pairwise sampling) and the class-E Guide timeout margin — the gate
is only trustworthy once the suite is deterministic. No unexplained timeout inflation.

**A3 — Ownership clarification for parallel work.** Mojibake repair (`src/app/App.tsx:500-553,764,832`)
and the `run:` / CLI-remnant strings in `App.tsx` and `SketchView.tsx` belong to **Builder 1** (App.tsx
owner). Builder 2 may start S4 immediately after M0 lands because `styles.css` is exclusively Builder 2's,
but Builder 2 must not edit `App.tsx`, `store.ts` or `commands.ts`; it proposes bounded patches instead.
The corrected shell contract (three rows; NO `--shell-commandbar-h`; `.assistant-overlay` workspace-
contained) is the agreed target for both builders and for the shell test.

## 4. Ratified milestone sequence and gates

| milestone | objective | exit gate |
|---|---|---|
| M0 | Green baseline (S0) | assets restored reproducibly; 6 stale tests repaired to the GUI contract; timing tests green with headroom; typecheck/test/build all green; packaging asset smoke |
| M1 | Functional core (S1-S3) | Library dialogs wired; no visible CLI; Edit/Bench menus complete; arbitrary split; relation editing; one-edit-one-undo |
| M2 | Visual foundation (S4) | token audit clean (no undefined vars); >=3:1 control borders; unified list rows; splash + mojibake fixed; dead CSS removed |
| M3 | Shell, onboarding, accessibility (S5-S7) | overlays contained + focus-safe; menu/tab keyboard complete; desktop + narrow smoke green |
| M4 | Weave surface + release-ready increment (S8) | Weave surface cleanup; full gate green; packaging + maker-flow smoke; shippable-increment checklist complete |

M1 and M2 run in parallel after M0. M3 and M4 follow integration.

## 5. Builder file partition (binding)

**Builder 1 (functional)** owns: `src/app/App.tsx`, `src/app/SketchView.tsx`, `src/app/CurveInspector.tsx`,
`src/app/RelationPanel.tsx`, `src/app/LibraryPanel.tsx`, `src/app/Menu.tsx`, `src/app/dialogs/**`,
`src/app/panels/**` except `weavePanel.tsx`, `src/app/store.ts`, `src/document/commands.ts`,
`README.md`, `src/ai/knowledge/**`, functional/accessibility tests, `scripts/prepare-brand-assets.ps1`
wiring, `package.json` scripts.

**Builder 2 (visual/shell)** owns: `src/app/styles.css`, new `src/app/styles/**` split files,
`src/app/panels/weavePanel.tsx`, `src/app/AssistantPanel.tsx`, `src/app/HelpPanel.tsx`,
`src/app/Viewport3D.tsx`, `public/splash.html`, visual/shell/Weave tests.

**Hot-file rule:** Builder 1 exclusively owns `App.tsx`, `store.ts`, `commands.ts`; Builder 2
exclusively owns `styles.css`. A builder needing the other owner's hot file proposes a bounded patch
request in the board rather than editing it.

## 6. Ratified definition of done (from T1) and gate contract

1. `npm run typecheck` exits 0, zero diagnostics.
2. Focused tests for changed behaviour pass; full `npm test` exits 0 with 0 failed and no stalled
   worker; timing-sensitive tests keep recorded headroom below 5s.
3. `npm run build` exits 0; new warnings dispositioned (the existing >500 kB chunk warning is a known
   baseline risk, not automatically accepted for new growth).
4. A gate doc in the house style (`docs/<work-item>-gate.md`) with exact commands/results, scope,
   defects, deviations and an honest status.
5. No schema, IPC-channel, storage-key, app-identity or file-compatibility changes — except the
   bounded exception in A1, whose evidence must be recorded explicitly.
6. Document mutations stay atomic and deterministic: one command/one undo, valid replay, failed edits
   change nothing.
7. Existing projects/autosaves remain loadable; no raw assistant/command syntax leaks into the GUI.

Gate doc format is fixed in `.kilo/plans/tracker-a-quality-gates.md` section 2.

## 7. Protected contracts (do not break)

- Brand PNG hashes and ICO frame set (`tests/koko-brand.test.ts`), product/installer naming,
  `index.html` title, package description.
- Guide heading `Learn koko wire works in five minutes`; assistant `role="dialog"` name
  `Bench assistant`; labels `Open the assistant wide` / `Close the wide assistant`.
- Splash markup `koko <span>wire works</span>` and `aria-live="polite"`.
- Workspace class names `left-closed` / `right-closed`.
- Accessible menu, tab, tool and dialog names already asserted by the UI tests.

## 8. Out of scope this round

General React primitive library; light theme; full Weave IA redesign; saved workspace layouts and
density preferences; new domain geometry; embedded-sketch feature completion; manufacturing workflow
changes; bundle-size reduction beyond recording and dispositioning; bundled font; icon-set rollout;
git commits/branches/releases unless the user explicitly asks.

## 9. Execution order

M0 (Builder 1) + S4 start (Builder 2) in parallel → M1 + M2 → M3 → M4.
Trackers verify each milestone gate; researchers verify the CLI-purge scan and the token/contrast
audit. Nothing is committed to git without explicit user instruction.
