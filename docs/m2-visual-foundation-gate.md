# M2 visual foundation gate — PASS (scoped criteria)

Status: **PASS (scoped M2 criteria).** Tracker 1 independently proved the integrated tree typechecks, the focused visual/shell/startup/brand suite passes, the production build succeeds, and the final bounded global suite passes: 78/78 files, 1,027/1,027 tests, 0 failed, 0 skipped, 408.51 s, with no collection stall, worker stall, or test timeout. The old missing-`Command` typecheck blocker is superseded, and the independently verified M2 visual criteria are green.

## What shipped

- A semantic dark-theme token system split into `src/app/styles/tokens.css`, `base.css`, `components.css`, and `shell.css`, with `src/app/styles.css` retained as the single ordered entry point.
- The undefined `--border` reference was removed and `--input-bg` now resolves to `--color-input-bg`; the visual-foundation test proves that every referenced CSS variable has a definition.
- Control boundaries now use `--border-control`/`--color-border-strong`, with measured contrast above 3:1 against input, surface-1, and surface-2 backgrounds.
- The dead command-dock contract was removed: no `--shell-commandbar-h`, `.commandbar`, or `.command-input` remains in the Builder 2 stylesheet.
- List-like surfaces share the compact row primitive and the existing relation, group, library, health, jig, and tree variants.
- The splash wordmark now matches the protected `koko <span>wire works</span>` markup and keeps `aria-live="polite"`.
- F3 theme drift is fixed: `Viewport3D.tsx` reads canvas/grid/selection/material colours from CSS semantic tokens and contains no hardcoded six-digit hex colour; the 3D handle stroke uses the solid `--color-border-strong` boundary token.
- M3 shell work traps focus in the wide assistant and Help overlays, restores focus to the opener, closes on Escape, contains overlays in the workspace, keeps the protected assistant/guide names, and keeps the shell at three rows without a command-row token.
- B2-M1-01 Weave numeric fields use draft/commit inputs: one committed edit dispatches one command and one undo; invalid input dispatches nothing and restores the prior value.

## What deliberately did not change

- `index.html`, product/app identity, package metadata, protected brand source assets, IPC channels, storage keys, project/file compatibility, and domain schema were not changed by Builder 2.
- `src/app/App.tsx`, `src/app/SketchView.tsx`, `src/app/store.ts`, and `src/document/commands.ts` were not edited by Builder 2.
- No light theme, React primitive library, full Weave information-architecture redesign, geometry expansion, manufacturing workflow change, or bundle-reduction work was added.
- No git commit, branch, release, or installer was created.

## Scope completed

| ID | Work | Status | Note |
|---|---|---|---|
| M2-S4-01 | Semantic token split | DONE | One ordered entry point; 104 token declarations; legacy aliases retained. |
| M2-S4-02 | Undefined-variable repair | DONE | `var(--border)` is absent; `--input-bg` resolves to `--color-input-bg`; static test reports zero undefined variables. |
| M2-S4-03 | Control-boundary contrast | DONE | Strong border ratios are 3.700:1 on input, 3.276:1 on surface-2, and 3.618:1 on surface-1. |
| M2-S4-04 | Unified list rows | DONE | Compact rows share one primitive with existing row variants. |
| M2-S4-05 | Splash wordmark | DONE | Protected exact markup and live region retained; obsolete first/rest selectors removed. |
| M2-S4-06 | Dead command-dock CSS | DONE | Static scan reports zero matches for the token and both command-dock selectors. |
| F3 | Theme-drift fix | DONE | 3D viewport reads semantic CSS tokens; hardcoded hex count is zero; handle stroke is solid `--color-border-strong`. |
| F4 | M2 gate document | DONE | This builder-evidence document is present; Tracker 1's independent typecheck/build verification supersedes the old blocker. |
| B2-M1-01 | Atomic Weave numeric edits | DONE | Recipe, placement, strand move, and strand pull fields commit on blur/Enter; invalid input changes nothing. |
| B2-M3-01 | Wide assistant focus/containment | PASS | Trap/restore, protected names, CSS containment and the explicit Builder 1 workspace overlay host are implemented and independently focused-tested. |
| B2-M3-02 | Help focus/containment | DONE | Trap/restore, Escape close, workspace containment, and protected heading are tested. |
| B2-M3-03 | 2D/3D canvas harmony | DONE | Builder 1's approved `SketchView.tsx` patch is present; 2D/3D use canvas/grid tokens and selection is amber in both. |
| B2-M3-04 | 1366px/narrow shell | PASS | Three rows remain; drawers/overlays use the workspace containing block; no command-row token. The explicit workspace overlay host is mounted and independently focused-tested. |

## Semantic token inventory

The inventory below is the exact `src/app/styles/tokens.css` declaration set introduced for the M2 visual foundation.

```text
--color-canvas: #0a0e10
--color-surface-0: #101517
--color-surface-1: #161c1f
--color-surface-2: #1d2528
--color-surface-3: #273135
--color-border: #334044
--color-border-strong: #64767a
--color-border-subtle: #20292c
--color-text: #f3f6f4
--color-text-muted: #b6c2bf
--color-text-subtle: #8e9c98
--color-accent: #50d3c1
--color-accent-hover: #38b7a7
--color-accent-pressed: #259889
--color-accent-soft: rgba(80, 211, 193, .12)
--color-brand-pink: #f06c87
--color-brand-pink-soft: rgba(240, 108, 135, .12)
--color-selection: #f4c95d
--color-selection-soft: rgba(244, 201, 93, .12)
--color-success: #72d894
--color-warning: #f2c14e
--color-danger: #ff7380
--color-info: #65b9d1
--color-success-soft: rgba(114, 216, 148, .10)
--color-warning-soft: rgba(242, 193, 78, .10)
--color-danger-soft: rgba(255, 115, 128, .10)
--color-input-bg: #131a1d
--color-input-bg-hover: #192225
--color-focus: #7deedd
--color-scrim: rgba(4, 7, 8, .72)
--color-grid-minor: #202b2e
--color-grid-major: #334145
--color-grid-axis: #4d827c
--color-material-copper: #c77843
--color-material-brass: #d7b35c
--color-material-silver: #b8c4c9
--color-material-steel: #879fa8
--color-material-resin: #79c8d1
--color-material-stone: #d7dce8
--color-text-on-accent: #062019
--font-sans: "Inter Variable", Inter, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif
--font-mono: "Cascadia Mono", Consolas, ui-monospace, monospace
--text-2xs: 10px/14px
--text-xs: 11px/16px
--text-sm: 12px/18px
--text-md: 13px/20px
--text-lg: 16px/24px
--text-xl: 20px/28px
--text-2xl: 24px/32px
--text-3xl: 32px/40px
--weight-regular: 400
--weight-medium: 500
--weight-semibold: 600
--weight-bold: 700
--space-1: 4px
--space-2: 8px
--space-3: 12px
--space-4: 16px
--space-5: 20px
--space-6: 24px
--space-7: 28px
--space-8: 32px
--space-10: 40px
--space-12: 48px
--control-height-compact: 28px
--control-height: 32px
--control-height-comfortable: 36px
--radius-xs: 4px
--radius-sm: 6px
--radius-md: 8px
--radius-lg: 12px
--radius-xl: 16px
--radius-pill: 999px
--elevation-1: 0 1px 2px rgba(0, 0, 0, .28)
--elevation-2: 0 8px 24px rgba(0, 0, 0, .34)
--elevation-3: 0 24px 64px rgba(0, 0, 0, .52)
--duration-fast: 80ms
--duration-normal: 140ms
--duration-slow: 220ms
--ease-standard: cubic-bezier(.2, 0, 0, 1)
--bg: var(--color-surface-0)
--surface: var(--color-surface-1)
--surface-raised: var(--color-surface-2)
--surface-hover: var(--color-surface-3)
--line: var(--color-border)
--text: var(--color-text)
--muted: var(--color-text-muted)
--accent: var(--color-accent)
--accent-strong: var(--color-accent-hover)
--pink: var(--color-brand-pink)
--danger: var(--color-danger)
--warning: var(--color-warning)
--success: var(--color-success)
--selection: var(--color-selection)
--info: var(--color-info)
--panel: var(--surface)
--panel-2: var(--surface-raised)
--border-control: var(--color-border-strong)
--input-bg: var(--color-input-bg)
--dialog-surface: var(--color-surface-1)
--shadow-overlay: var(--elevation-3)
--radius: var(--radius-md)
--shell-header-h: 64px
--shell-footer-h: 32px
```

### Undefined-variable repair

- Removed: `var(--border)`.
- Added and resolved: `--input-bg: var(--color-input-bg)`.
- `tests/koko-visual-foundation.test.ts` computes the referenced/declared set difference and expects it to be empty.

### Measured control-border contrast

The ratios use the WCAG relative-luminance formula against the exact token values.

| Foreground | Background | Ratio | Result |
|---|---|---:|---|
| `--color-border-strong` `#64767a` | `--color-input-bg` `#131a1d` | 3.700:1 | PASS, >=3:1 |
| `--color-border-strong` `#64767a` | `--color-surface-2` `#1d2528` | 3.276:1 | PASS, >=3:1 |
| `--color-border-strong` `#64767a` | `--color-surface-1` `#161c1f` | 3.618:1 | PASS, >=3:1 |
| `--color-selection` `#f4c95d` | `--color-canvas` `#0a0e10` | 12.333:1 | PASS, selection remains distinct |
| `--color-accent` `#50d3c1` | `--color-canvas` `#0a0e10` | 10.551:1 | PASS, accent remains distinct |

## Evidence

```text
npx vitest run tests/koko-visual-foundation.test.ts tests/koko-shell-layout.test.ts tests/koko-startup.test.ts tests/koko-brand.test.ts tests/e19-guide.test.tsx tests/e29-assistant-ui.test.tsx tests/weave-v5-shape-ui.test.tsx --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> PASS; 7/7 files, 53/53 tests, 0 failed, 0 skipped; 29.31 s.
  -> Existing React act() warnings remain in tests/e29-assistant-ui.test.tsx's settings test; they are warnings, not failures.

npx vitest run tests/weave-v4-ui.test.tsx tests/weave-v5-shape-ui.test.tsx --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> PASS; 2/2 files, 17/17 tests, 0 failed; 19.77 s.

npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> Tracker 1 final independent run: PASS; 78/78 files collected, 1,027/1,027 tests, 1,027 passed, 0 failed, 0 skipped; 408.51 s.
  -> No collection stall, worker stall or timeout.
  -> Builder 1 post-fix focused assistant/GUI/split run: PASS; 3/3 files, 60/60 tests, 0 failed, 0 skipped; 17.78 s.

npm run typecheck
  -> Tracker 1 independent stable-tree run: PASS; exit 0; zero diagnostics.

npm run build
  -> Tracker 1 independent stable-tree run: PASS; exit 0; 1,812 modules transformed; Vite built in 56.83 s.
  -> Only known warning category: Vite chunks larger than 500 kB after minification.

node static scans across src/app/styles.css and src/app/styles/*.css
  -> dead-contract scan: 0 matches for --shell-commandbar-h, .commandbar, .command-input, and var(--border).

node hardcoded-hex scan of src/app/Viewport3D.tsx
  -> Viewport3D hardcoded hex scan: 0 matches.

node canvas/selection audit
  -> SketchView.tsx:1037 uses var(--color-canvas); selected strokes at 1094, 1104, 1115, and 1194 use var(--color-selection).
  -> Viewport3D.tsx:58-64 reads --color-canvas, --color-grid-major, --color-grid-minor, --color-selection, and material tokens.
  -> shell.css grid rules use --color-grid-minor, --color-grid-major, and --color-grid-axis.
```

## Tests added or changed

- `tests/koko-visual-foundation.test.ts` — added semantic 3D/handle-boundary assertions and shared workspace-overlay containment assertions; retained token, undefined-variable, contrast, row, dead-CSS, and splash checks.
- `tests/e19-guide.test.tsx` — added a real Help focus-trap, Escape-close, and focus-restore test while retaining the protected guide heading assertion.
- `tests/e29-assistant-ui.test.tsx` — added a real wide-assistant focus-trap, Escape-close, and focus-restore test while retaining `role="dialog"`, `Bench assistant`, and the protected wide-assistant labels.
- `tests/weave-v5-shape-ui.test.tsx` — added one-command/one-undo and invalid-input/no-command coverage for Weave numeric fields.
- `tests/weave-v4-ui.test.tsx` — updated placement and strand-move assertions to the new draft/blur-or-Enter commit contract; each edit still proves exactly one command.

## Defects found and fixed

- F3 theme drift: removed duplicated 3D colour fallbacks and hardcoded emissives by reading semantic CSS tokens; the viewport now has zero hardcoded six-digit hex colours.
- F3 token misuse: changed the translucent handle boundary to the solid `--color-border-strong` semantic boundary.
- Undefined `--border` reference: removed; `--input-bg` now resolves through `--color-input-bg`.
- Weak control boundary: changed controls to `--border-control`; the lowest required measured ratio is 3.276:1.
- Dead command-dock contract: removed the command-row token and selectors.
- Unified list-row styling: applied one compact row primitive across the affected surfaces.
- Splash wordmark: aligned CSS with the protected exact markup.
- Weave numeric undo noise: converted recipe, placement, strand move, and strand pull numeric fields to one committed edit/one command/one undo; invalid input changes nothing.
- Stale Weave UI expectations: two full-suite failures expected per-change dispatch; the tests now assert draft then commit.

## Deviations from the plan

- The full-suite evidence uses the bounded command `npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000` rather than unbounded `npm test`, following the M0 gate's deterministic execution pattern.
- Tracker 1's final independent bounded suite covered 78 files and 1,027 tests, with 1,027 passed, 0 failed, and 0 skipped in 408.51 s. Builder 1's post-fix focused run also passed 60/60.
- Builder 2 could not add the explicit `.workspace-overlay-host` mount because `src/app/App.tsx` is Builder 1-owned. Builder 1 has since applied the host, and Tracker 1's focused workspace/containment suite passed.
- The Builder 1-owned `ProjectDialogs.tsx` type error was repaired; the latest independent integrated-tree typecheck and production build both pass.
- The known Vite >500 kB chunk warning remains a recorded baseline risk; Tracker 1's independent build reported no new warning category.

## PATCH REQUESTs

Both former Builder 1 requests are resolved: the workspace overlay host is mounted in `src/app/App.tsx`, and `src/app/dialogs/ProjectDialogs.tsx` imports the `Command` type. Tracker 1's independent typecheck, focused containment suite and production build are green. No cross-owner patch request remains for M2.


## Exit criteria

- [x] Every referenced CSS variable is defined.
- [x] Required control boundaries measure at least 3:1 against their own surfaces.
- [x] One colour has one semantic meaning; 2D/3D canvas, grid, and selection colours use shared tokens.
- [x] Unified compact list rows are present.
- [x] Protected splash markup and live region are retained.
- [x] Dead command-dock CSS/token contract is absent.
- [x] Wide assistant and Help trap/restore focus, close on Escape, and retain protected names/heading.
- [x] Shell remains three rows and uses `.workspace` as drawer/overlay containing block.
- [x] One committed Weave numeric edit is one command/one undo; invalid input changes nothing.
- [x] Focused M2/M3 tests pass 53/53 in Builder 2's run and Tracker 1's superseding focused milestone run passes 79/79.
- [x] Tracker 1 records the final bounded full-suite pass: 78/78 files, 1,027/1,027 tests, 0 failed, 0 skipped, 408.51 s, with no stall or timeout.
- [x] `npm run typecheck` exits 0 in the integrated tree.
- [x] `npm run build` exits 0 and emits production output in the integrated tree.
- [x] Tracker 1 independently reran and recorded the scoped M2 gate PASS.
