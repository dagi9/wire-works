# TRACKER-2 — M0 + M2 diff/contract review

Review date: 2026-12-15. Read-only diff/static review; no test suite, source edit, or commit.

## Verdicts
- **M0 / Builder 1: ACCEPT WITH FIXES.** Direction and repaired contracts are sound, but ownership attestation, reproducible-asset robustness, integrated-tree schema compliance, and gate evidence remain blockers.
- **M2 / Builder 2: ACCEPT WITH FIXES.** Token split/no-CLI/protected-contract work is substantive, but two theme-drift defects and missing gate evidence remain blockers.
- Neither milestone can be **PASS** while its required gate document is absent.

## 1. Ownership / partition
- **M0 violation:** Builder 1 edited Builder 2-owned shell test `tests/koko-shell-layout.test.ts` (diff hunks `@@ -1,19 +1,11 @@`, `@@ -23,36 +15,29 @@`; current lines 5-43), contrary to PM plan section 5, Builder 2 owns shell tests (`.kilo/plans/pm-approved-plan.md:78-80`).
- **M0 violation:** Builder 1 edited Builder 2-owned Weave test `tests/koko-weave-ui.test.tsx` (diff hunk `@@ -153,9 +153,26 @@`; current lines 153-176), contrary to the same partition.
- No recorded board ASK/PM waiver assigns either test to Builder 1. Required: PM explicitly reassigns/waives these two hunks, or Builder 2 re-lands them.
- M0's other changed files are partition-valid: `package.json:11-13`, `src/app/SketchView.tsx:1037,1094,1112,1194`, and functional/brand/guide tests.
- **M2 ownership: CLEAR.** Its files (`src/app/styles.css`, `src/app/styles/**`, `public/splash.html`, `src/app/Viewport3D.tsx`, `tests/koko-visual-foundation.test.ts`) are Builder 2-owned.
- The SketchView token patch is exactly applied: canvas `fill="var(--color-canvas)"` at `src/app/SketchView.tsx:1037`; selection uses `var(--color-selection)` at `:1094,:1112,:1194`; no `#ffd166` remains in those changed strokes.

## 2. Protected contracts
- **Brand preserved:** PNG SHA-256 values equal the protected constants in `tests/koko-brand.test.ts:20-23`; ICO is type 0 with 7 PNG frames `[16,24,32,48,64,128,256]`, matching `tests/koko-brand.test.ts:25-50`. `build/icon.ico` and `build/icon.png` are tracked and have no diff.
- **Identity preserved:** product/installer naming remains `electron-builder.yml:1-3,33,36`; test locks appId/product/shortcut/artifact at `tests/koko-brand.test.ts:55-69`. `index.html:6` remains `<title>koko wire works</title>`; package description remains `package.json:5`.
- **Guide preserved:** heading remains `Learn koko wire works in five minutes` at `src/app/HelpPanel.tsx:149` and is asserted at `tests/koko-brand.test.ts:71-76`.
- **Assistant preserved:** `role="dialog" aria-label="Bench assistant"` at `src/app/AssistantPanel.tsx:376`; labels `Open the assistant wide`/`Close the wide assistant` at `:396,:379`; assertions at `tests/koko-workspace-ui.test.tsx:125-132`.
- **Splash preserved:** exact `koko <span>wire works</span>` and `aria-live="polite"` at `public/splash.html:49,51`; locked by `tests/koko-visual-foundation.test.ts:112-118`.
- **Workspace classes preserved:** `left-closed`/`right-closed` at `src/app/App.tsx:676`, `src/app/styles/shell.css:172-180`, asserted at `tests/koko-workspace-ui.test.tsx:165-176`.
- **Accessible names preserved:** tab/tool/dialog/menu assertions remain at `tests/koko-workspace-ui.test.tsx:62-84,114-132,149-163`; no protected name drift found.

## 3. No CLI leak / dead contract
- Static scan of `src/app/styles.css` and `src/app/styles/**`: no `--shell-commandbar-h`, `.commandbar`, or `.command-input` reference/rule remains.
- Shell contract is now three rows: `src/app/styles/shell.css:1-4`; workspace-contained assistant uses absolute `inset:12px` at `:583-595`; tests lock both at `tests/koko-shell-layout.test.ts:21-35`.
- No-CLI coverage is stronger, not weakened: no dock/Run/Ctrl+K/focus/command mutation and no visible syntax at `tests/koko-workspace-ui.test.tsx:134-147`; Guide forbids command text and asserts structured actions at `tests/e19-guide.test.tsx:32-42`; shell test explicitly rejects the stale token at `tests/koko-shell-layout.test.ts:34`.
- Internal assistant prompt still mentions “command line” (`tests/koko-brand.test.ts:76`), but it is not ordinary UI and does not violate the visible-CLI contract.

## 4. Token integrity
- Every referenced variable is defined; static set difference returned **undefined=none**.
- Used variables (all defined): `--accent,--accent-strong,--bg,--border-control,--color-accent,--color-accent-hover,--color-accent-pressed,--color-accent-soft,--color-border,--color-border-strong,--color-brand-pink,--color-brand-pink-soft,--color-canvas,--color-danger,--color-danger-soft,--color-focus,--color-grid-axis,--color-grid-major,--color-grid-minor,--color-info,--color-input-bg,--color-input-bg-hover,--color-material-brass,--color-material-resin,--color-material-silver,--color-scrim,--color-selection,--color-success,--color-surface-0,--color-surface-1,--color-surface-2,--color-surface-3,--color-text,--color-text-muted,--color-text-on-accent,--color-text-subtle,--color-warning,--color-warning-soft,--control-height,--control-height-compact,--danger,--dialog-surface,--duration-fast,--ease-standard,--elevation-3,--font-mono,--font-sans,--info,--input-bg,--line,--muted,--panel,--pink,--radius,--radius-lg,--radius-md,--radius-pill,--radius-sm,--radius-xs,--shadow-overlay,--shell-footer-h,--shell-header-h,--space-1,--space-2,--space-3,--space-4,--space-5,--space-6,--success,--surface,--surface-raised,--text,--text-2xs,--text-lg,--text-md,--text-sm,--text-xl,--text-xs,--warning,--weight-bold,--weight-medium,--weight-semibold`.
- Definitions live in `src/app/styles/tokens.css:3-106`; `--input-bg` is now defined at `:101`; no `var(--border)` survives.
- All required legacy names resolve: `--bg,--surface,--surface-raised,--line,--text,--muted,--accent,--accent-strong,--pink,--danger,--radius-sm,--radius,--radius-lg,--shell-header-h,--shell-footer-h` (`src/app/styles/tokens.css:83-106`).
- **M2 defect — theme drift:** `src/app/Viewport3D.tsx:58-64` duplicates seven token hexes as JS fallbacks, while emissive colours remain hardcoded at `:329,:429`; CSS token changes can silently diverge. Centralize/fallback from one semantic source and tokenize emissive values.
- **M2 defect — token misuse:** `src/app/styles/shell.css:392-396` uses translucent `--color-brand-pink-soft` as the handle stroke, weakening the former solid boundary. Use a solid semantic boundary token.

## 5. Test quality
- Shape timing fix is real algorithm work, not timeout inflation: `tests/weave-v5-shape-weave.test.ts:74-105` replaces 600x600 pairwise distance with spatial-hash neighbour cells; the clearance assertion remains at `:150-156`. Sampling count is still 600, but pairwise cost falls materially.
- Guide fix removes command-parser work and uses stable `afterEach(cleanup)` at `tests/e19-guide.test.tsx:1-13`; no timeout was increased. It is re-specified to structured GUI actions and no-mutation behaviour at `:32-57`.
- No reviewed test was deleted or weakened to pass. Workspace/Weave tests now assert one command/one undo and actual form submission (`tests/koko-workspace-ui.test.tsx:86-112`; `tests/koko-weave-ui.test.tsx:153-176`).
- `tests/koko-visual-foundation.test.ts` is meaningful: it checks entry ordering (`:38-43`), all referenced tokens (`:45-49`), exact palette/legacy aliases (`:51-82`), measured >=3:1 borders (`:84-92`), unified rows (`:94-102`), dead contract removal (`:104-110`), and splash markup (`:112-119`).

## 6. Contract drift
- The domain/command additions remain within accepted A1 lines (`src/domain/objects.ts:83-117,213-216`; `src/document/commands.ts:440-496`). No IPC, storage-key, app-identity, project-schema (`wireworks.project/0.1`), or file-format diff was found.
- **Integrated-tree blocker beyond A1:** `src/features/weave/engine/recipe.ts:93-94` adds persisted `WeaveRecipeParams.shapeSemanticsVersion?: 2`, outside A1's enumerated fields. This is not introduced by M0/M2, but violates “no further schema expansion” until removed or explicitly added to A1 by PM.
- No focused tests mentioning the four A1 command types or `weaveOwner`/`sketchContents` were found under `tests/`; A1's required replay/round-trip evidence remains absent.

## 7. Gate docs and exact required fixes
- `docs/m0-green-baseline-gate.md`: **MISSING**. `docs/m2-visual-foundation-gate.md`: **MISSING**. Therefore **M0 and M2 cannot be PASS**.
- **M0 fixes:** (1) PM ownership ruling for the two Builder 2-owned test hunks; (2) make `scripts/prepare-brand-assets.ps1:16-21` create/resolve `build/` before `Resolve-Path`, then prove `npm run assets:brand` works with the output directory absent and reproduces PNG/ICO evidence; (3) remove or explicitly approve `recipe.ts:93-94`; (4) add focused A1 round-trip/replay coverage; (5) write `docs/m0-green-baseline-gate.md` with exact commands/counts, class-D/E headroom, packaging smoke, warnings/deviations and protected checks.
- **M2 fixes:** (1) eliminate `Viewport3D.tsx:58-64,329,429` theme drift and fix `shell.css:392-396` stroke semantics; (2) write `docs/m2-visual-foundation-gate.md` with exact token/contrast/visual results and warnings/deviations.
- Tracker 1 must independently run/record each gate after builder contention stops; builder claims alone are not gate PASS evidence.
