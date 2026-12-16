# TRACKER-3 — plan and roadmap

Recorded: 2026-12-15  
Target: `koko wire works` v2.0.0 working tree, including uncommitted full-GUI conversion.

## 1. Situation

- The full-GUI conversion is substantial but not shippable: packaging assets are missing and Library dialogs are disconnected.
- Typecheck and production build pass, but six stale no-CLI tests fail and two timing-sensitive tests are close to the 5s limit.
- Functional gaps remain in Edit/Bench actions, arbitrary curve splitting, relation editing, and numeric undo granularity.
- The visual foundation is credible but inconsistent: undefined control tokens, overlapping colour languages, weak borders, dense layout, and ~100 Weave inline styles.
- The tree is a large uncommitted feature mixture; shared hotspots require one-owner sequencing before the full suite is trustworthy.

## 2. Objectives

1. Restore a green baseline — `npm run typecheck`, `npm test`, and `npm run build` all exit 0 with zero failed/stalled tests.
2. Make every core maker workflow GUI-complete — File, Library, Create, Edit, Bench, Export, Weave, and Assistant expose the documented actions without CLI syntax.
3. Make numeric editing atomic and reversible — each committed numeric edit produces exactly one document command and one undo step.
4. Establish a coherent craft-tool visual system — all chrome uses semantic tokens, controls have >=3:1 borders, and no undefined CSS variable remains.
5. Make the shell usable and accessible — assistant/Help overlays are contained and focus-safe, menus/tabs are keyboard-complete, and narrow layouts remain operable.
6. Give empty, new, and feedback states clear next actions — first-run guidance, autosave/save status, severity, and accurate shortcuts are visible and tested.

## 3. Work streams

| id | name | why it matters to a jewellery maker | scope | effort S/M/L | dependencies | verification | owner |
|---|---|---|---|---|---|---|---|
| S0 | gate repair | A maker needs a packaged, trustworthy app before trusting design data | Run `scripts/prepare-brand-assets.ps1` to restore `build/icon.ico` + `build/icon.png`; repair the 6 stale no-CLI tests against current GUI/shell contracts | S | none | brand test; 6 focused repaired tests; typecheck/test/build; installer asset smoke | Builder 1 |
| S1 | Library openDialog wiring | Custom entries and configured insertion prevent unsafe default guesses | Pass `openDialog` through `panelContext` at `src/app/App.tsx:443-453` | S | S0 | focused Library tests: configure Insert; open/create custom entry | Builder 1 |
| S2 | visible-CLI purge | Raw command syntax breaks the no-CLI promise and confuses new makers | Remove visible CLI remnants from `SketchView.tsx:1337`, `App.tsx:346,401`, `README.md:39`, and `src/ai/knowledge/*.md` | S | S0 | source scan for prohibited user-facing syntax; README/knowledge review; UI tests | Builder 1 |
| S3 | GUI completeness | Makers need editing, release, and precise split operations without hidden commands | Edit menu Select all/Delete; Bench records+release; arbitrary numeric split at `CurveInspector.tsx:182-187`; relation value editing; one-edit-one-undo numeric fields | L | S0, S1 | focused menu/Bench/curve/relation tests; command-count and undo assertions | Builder 1 |
| S4 | visual system | A consistent bench UI reduces errors and makes states legible | Fix `--border`/`--input-bg` at `styles.css:483-528`; split styles into token/base/component/shell files; add semantic tokens; strengthen control borders; unify list rows; fix mojibake at `App.tsx:500-553,764,832`; correct splash wordmark; remove dead command-dock CSS at `styles.css:109-123` | L | S0; Builder 2 hot-file ownership | token/undefined-var scan; visual/DOM regression checks; contrast checks >=3:1; shell/brand/startup tests | Builder 2 |
| S5 | shell & layout | Dense or escaping panels obstruct the canvas and disrupt keyboard flow | Assistant overlay workspace-contained with focus trap; Help on shared overlay; 48px icon tool rail; responsive header; resizable panels | L | S4 | shell-layout tests; focus trap/restore tests; narrow/desktop smoke at 1366px and narrow width | Builder 2 |
| S6 | onboarding & feedback | Makers need to know what to do next and whether work is saved | Welcome/first-run; empty states with actions; severity-coded status; autosave indicator; accurate shortcut sheet | M | S3, S4 | onboarding/state tests; status/autosave assertions; shortcut documentation review | Builder 1 |
| S7 | performance & a11y | Slow checks and inaccessible controls interrupt precision design work | Shape-weave test budget; `menuitem` roles + Arrow/Home/End; tabs `aria-controls` + roving `tabindex` | M | S0, S3, S4 | shape-weave and Guide timing headroom; keyboard-only menu/tab tests; full gate | Builder 1 |
| S8 | Weave panel restructure (IN-ROUND: surface-only) | Weave is the densest maker surface; composed sections reduce errors and inspection effort | In-round: semantic classes/responsive sections and removal of high-value inline styles in `weavePanel.tsx` (~1900 lines, ~100 inline styles); defer full redesign | L | S4, S7 | Weave UI tests; narrow-width inspection; no regression in weave commands | Builder 2 |

**Deferred:** a general React primitive library (Button/Field/Tab/Menu/Badge) is **DEFERRED to the next round**. This round uses token-backed existing components plus shared overlay/menu/tab patterns; a broad library would expand the hot-file blast radius before the baseline is green. Revisit only after S0–S7 establish stable component contracts.

## 4. Milestones

| milestone | objective | entry criteria | exit criteria (gates) | can-run-in-parallel |
|---|---|---|---|---|
| M0 | Green baseline | Plan approved; current failures triaged | Assets restored reproducibly; 6 stale tests repaired; typecheck/test/build all pass; timing-sensitive tests have recorded headroom | No |
| M1 | Functional core | M0 green | S1–S3 complete; no visible CLI; core maker journeys pass; numeric edits are one command/one undo | No; Builder 1 only on functional paths |
| M2 | Visual foundation | M0 green; Builder 2 owns `styles.css` | S4 complete; semantic token audit clean; contrast/control/list/splash/mojibake checks pass | Yes with M1 after M0, except hot-file coordination |
| M3 | Shell, onboarding, accessibility | M1 and M2 integrated | S5–S7 complete; overlays focus-safe; menu/tab keyboard complete; desktop/narrow smoke passes | Yes across Builder 1 feedback/a11y and Builder 2 shell, after integration |
| M4 | Weave surface and release-ready increment | M3 green | S8 in-round scope complete; full gate green; packaging smoke and maker-flow smoke pass; shippable-increment checklist complete | No; integration milestone |

## 5. Builder file partition

**Builder 1 owns:** `src/app/App.tsx`; `src/app/SketchView.tsx`; `src/app/CurveInspector.tsx`; `src/app/RelationPanel.tsx`; `src/app/LibraryPanel.tsx`; `src/app/Menu.tsx`; `src/app/dialogs/**`; `src/app/panels/**` except `weavePanel.tsx`; `src/app/store.ts`; `src/document/commands.ts`; `README.md`; `src/ai/knowledge/**`; affected functional/accessibility tests.

**Builder 2 owns:** `src/app/styles.css`; new `src/app/styles/{tokens,base,components,shell}.css` (or equivalent established import layout); `src/app/panels/weavePanel.tsx`; `src/app/AssistantPanel.tsx`; `src/app/HelpPanel.tsx`; `src/app/Viewport3D.tsx`; `public/splash.html`; affected visual/shell/Weave tests.

**Single-owner hot files:** Builder 1 owns `src/app/App.tsx`, `src/app/store.ts`, and `src/document/commands.ts`; Builder 2 owns `src/app/styles.css`.

**Rule:** only the listed owner edits a hot file; the other builder proposes a bounded patch request and does not edit that file. Builders never edit the same file, review the latest owner state before applying non-hot changes, and integrate in M0 → M1/M2 → M3 → M4 order.

## 6. Risks

1. **Red inherited suite masks regressions** — S0 repairs stale assertions without weakening coverage; full-suite and focused evidence are both required.
2. **Hot-file overwrites erase work** — one owner per hot file, serialized integration, and diff review after every handoff.
3. **Visual refactor changes protected contracts** — preserve brand hashes, semantic names, splash markup, and shell invariants; update tests deliberately.
4. **Scope growth in S3/S5/S8 causes unstable slices** — cap S8 to surface cleanup, defer the primitive library, and require milestone gates.
5. **Timing and packaging pass on development only** — measure shape-weave/Guide headroom, run electron-builder smoke, and test installed-package assets.

## 7. Out of scope this round

- General React primitive library and full light theme.
- Full Weave information-architecture redesign, saved workspace layouts, and density preferences.
- New domain geometry, embedded-sketch schema expansion, or manufacturing workflow changes.
- Schema, IPC, storage-key, app-identity, or file-compatibility changes.
- Bundle-size reduction beyond recording and dispositioning existing warnings.
- Automatic OS light mode, bundled variable font, and consistent icon-set rollout.
- Git commits, branches, merge requests, or releases unless the user explicitly requests them.

## 8. Roadmap and templates

### Milestone table

| order | milestone | streams | proof |
|---:|---|---|---|
| 1 | M0 | S0 | green baseline + restored package assets |
| 2 | M1 | S1, S2, S3 | complete maker workflows + atomic undo |
| 3 | M2 | S4 | semantic, accessible craft-tool visual foundation |
| 4 | M3 | S5, S6, S7 | usable shell, onboarding, keyboard access, stable timing |
| 5 | M4 | S8 | coherent Weave surface + release-ready increment |

### Worker brief template

```text
Milestone/stream: S# — name
Owner/files: exact owned files; hot-file changes forbidden unless owner
Outcome: one maker-visible result
Acceptance: measurable test/UX signal
Dependencies: completed streams
Verification: focused tests; typecheck; full test; build; packaging/smoke if affected
Non-goals: explicit exclusions
Handoff: gate evidence, changed-file list, known warnings, risks
```

### Diff review checklist

- Owned files only; no schema/IPC/storage/app-identity/file-compatibility drift.
- No user-facing CLI syntax, hidden affordance, or dead command-dock contract.
- One numeric edit = one command = one undo; failed edit changes nothing.
- Semantic tokens defined before use; no undefined vars, hardcoded theme drift, or control contrast below 3:1.
- Keyboard path, focus restore, ARIA relationship, reduced motion, and narrow-width behavior checked.
- Protected brand hashes, exact accessible names, splash markup, and shell invariants preserved.
- Focused tests plus typecheck/full test/build pass; warnings and timing headroom recorded.

### Prioritisation model

Score `1–5` each: maker value, release blocking, confidence, effort inverse; subtract 2 per hot-file or protected-contract touch. Order by `(value + blocking + confidence) / effort`, then lower risk first. P0 release blockers outrank P1 workflow gaps; accessibility and one-edit-one-undo are release acceptance, not backlog.

### Definition of “shippable increment”

A work item is shippable when its acceptance signal and diff-review checklist pass, focused tests and the mandatory full gate are green with recorded timing/warning evidence, packaging assets and installer smoke are valid where affected, and the maker flow works at desktop and narrow widths. With the tree intentionally uncommitted, a shippable increment is a reviewed working-tree change plus gate evidence—not a Git commit, branch, merge request, or release. Commits occur only on explicit user request.
