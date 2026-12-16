# M4 Weave release-ready gate — PASS

Status: **PASS — WAVE 5 CLOSURE VERIFICATION (numeric-input legibility fix).** After Builder 2 fixed the maker-visible numeric-input defect that Researcher 1's re-audit raised (blank `Start X` / `Start Y` / `End X` / `End Y` values in the inspector, `.kilo/plans/researcher-1-maker-flow-audit.md:78`), the current tree is green end to end: `npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000` passed 79/79 files and 1,049/1,049 tests, 0 failed, 0 skipped, in 335.24 s; typecheck, production build, current-tree desktop packaging, the real Electron click-through journey (17/17 steps, numeric-edit legibility step green in both wide and narrow inspector widths), the fresh packaged-app launch/close smoke, and the protected-contract checks all pass. The new PNG evidence visibly shows the edited value `-8.75` in the inspector, so the defect is closed by observation, not only by DOM state. The Wave 3 timeout, the Wave 4 closure round, and the Researcher 1 re-audit FAIL remain recorded below as history. Residual non-blocking release observations are the unpacked app-update ENOENT, unsigned package, known >500 kB chunk warning, and low C: free-disk headroom (~791 MB at the end of this round after cache cleanup; it had fallen to 39 MB mid-round).

## What shipped

- B2-M4-01: `src/app/panels/weavePanel.tsx` now has zero inline `style=` occurrences, down from 80 before the M4 surface pass. Every former fixed width, colour, margin, alignment, cursor, and flex rule moved to semantic Weave classes in `src/app/styles/components.css`.
- The Weave panel is composed of responsive presentation subsections for overview, placement, editing, physical test, output, and checks. Existing headings, controls, labels, accessible names, order, and command handlers remain; this is surface cleanup, not an information-architecture redesign.
- Numeric and multi-field rows now use responsive field grids. Placement, strand move/pull, shape tools, and paired recipe fields remain usable in the 322 px inspector and collapse to narrower columns at the 360 px breakpoint.
- A fixed editing-script oracle was added to `tests/weave-v5-shape-ui.test.tsx`: station click, shifted station run, numeric base-wire commit, crossing change, and interlacement flip must produce the same ordered eight-command sequence.
- B2-M4-02: the shell, splash, controls, and Weave stylesheet audit reports zero undefined CSS variables, zero non-token hardcoded colours outside `tokens.css`, control-boundary contrast of 3.70:1 on inputs and at least 3.28:1 on the other required surfaces, and no dead command-dock CSS or `--shell-commandbar-h` contract.
- The protected splash markup `koko <span>wire works</span>` and `aria-live="polite"` remain intact. `git diff --exit-code -- public/brand` reports no protected brand-PNG change.
- Builder 1's workspace overlay host is now present at `src/app/App.tsx:1278`; Builder 2 did not alter the `App.tsx` contract.
- Wave 3 adds `tests/koko-app-journey.test.tsx`, an App-level in-process journey suite covering create/edit/save/reload/undo/redo/export/release; after Builder 1's timing split it runs six focused cases and is green in the authoritative bounded suite, with its report at `.kilo/plans/builder-1-app-journey-test.md`.
- Wave 3 adds `scripts/ui-smoke/electron-journey.cjs`, a Route A driver that launches the real Electron app and controls the production renderer over CDP, with its report at `.kilo/plans/builder-2-electron-journey.md` and captured evidence under `.kilo/evidence/`.
- Wave 5 fixes the maker-visible numeric-input defect: `src/app/styles/components.css:219-267` gives `.num-field` a flexible label column, restores `color: var(--color-text)` and `opacity: 1` on the input, and removes the number-spinner chrome that consumed the field width, so the committed coordinate value renders instead of appearing blank. `scripts/ui-smoke/electron-journey.cjs:194-252` now asserts rendered legibility (non-zero box, non-transparent colour, non-empty value, no scroll clipping, and measured text width within the usable width) for the edited field in both the wide and narrow inspector.

## What deliberately did not change

- No Weave feature, control, label, accessible name, command type, command payload, dispatch order, or event handler was removed, renamed, or intentionally changed.
- The Weave information architecture, feature order, command vocabulary, and creation/edit workflows were not redesigned.
- No schema, IPC channel, storage key, app identity, file compatibility, project format, or command-envelope change was made by Builder 2.
- `src/app/App.tsx`, `src/app/SketchView.tsx`, `src/app/store.ts`, `src/document/commands.ts`, `src/domain/objects.ts`, `src/app/panels/**` other than `weavePanel.tsx`, dialogs, `README.md`, `src/ai/knowledge/**`, `package.json`, `vite.config.ts`, `tests/setup.ts`, `index.html`, `tests/koko-shell-layout.test.tsx`, and `tests/koko-workspace-ui.test.tsx` were not edited by Builder 2.
- No light theme, React primitive library, shell-column redesign, geometry expansion, manufacturing workflow change, embedded-sketch completion, or bundle-reduction work was added.
- No git commit, branch, tag, release, push, or installer was created.

## Scope completed

| ID | Work | Status | Note |
|---|---|---|---|
| B2-M4-01 | Weave surface-only cleanup | DONE | 80 inline-style occurrences removed; responsive semantic subsections and fields added; controls and handlers preserved. |
| B2-M4-01 verification | Fixed-script command equivalence | PASS | Tracker 1's stable-tree focused milestone suite passed 10/10 files and 79/79 tests, including the fixed eight-command Weave oracle. |
| B2-M4-02 | Final token/contrast/dead-CSS/splash/brand audit | DONE | Current-tree static audit is clean; see exact evidence below. |
| B1-M4-01 | A1/A4/A5 replay and compatibility evidence | PASS | Builder 1's `tests/koko-m1-compatibility.test.tsx` covers legacy load, deterministic replay, optional embedded-weave fields, owned-sketch deletion and embedded-source consumer exclusion. |
| B1-M4-02 | Release maker flow | PASS | The five Researcher 1 closure blockers are re-verified closed by targeted regressions: persisted release label, assistant grammar sanitisation, atomic strand creation, actionable/severity/autosave feedback, and narrow drawer usability. |
| W3-M4-01 | App-level in-process journey suite | PASS | `tests/koko-app-journey.test.tsx` covers create/edit/save/reload/undo/redo/export/release across six focused cases after Builder 1's timing split; the file is green inside the authoritative bounded full suite. |
| W3-M4-02 | Real Electron click-through journey | PASS | Route A drove the production renderer over CDP through create, numeric edit, save, real reload, exact undo/redo, export, release refusal, and `ManufacturingValidated` promotion; all 17 recorded steps passed with no visible raw command syntax. |
| W5-M4-01 | Maker-visible numeric-input legibility | PASS | Builder 2's `.num-field` CSS fix plus the hardened legibility assertion in the CDP driver; the edited value `-8.75` is now visible in the inspector in both wide and narrow widths, confirmed in the new PNG evidence. |
| T1-M4 | Independent gate, packaging, and warning disposition | PASS | Typecheck, bounded full suite (79/79 files, 1,049/1,049 tests), build, packaging, Electron journey, fresh-app launch/close, and protected contracts are all green on the current tree. |

## Evidence

### Current-tree Builder 2 static audit

```text
grep -n "style=" src/app/panels/weavePanel.tsx
  -> PASS; 0 matches. Baseline before B2-M4-01 was 80 matches.

node CSS variable-set audit over src/app/styles.css, public/splash.html, and src/app/styles/*.css
  -> PASS; 6 files audited, 0 undefined var(--x) references, 0 missing definitions.

node WCAG relative-luminance audit using the token values
  -> PASS; --color-border-strong vs --color-input-bg = 3.70:1.
  -> PASS; --color-border-strong vs --color-surface-1 = 3.62:1.
  -> PASS; --color-border-strong vs --color-surface-2 = 3.28:1.

grep for --shell-commandbar-h, .commandbar, and .command-input in src/app/styles.css and src/app/styles/**
  -> PASS; 0 matches.

grep for #hex, rgb(), rgba(), hsl(), and hsla() in base.css, components.css, and shell.css
  -> PASS; 0 matches. All theme literals remain centralized in tokens.css.

git diff --exit-code -- public/brand
  -> PASS; exit 0. Protected brand PNGs are unchanged.

grep for workspace-overlay-host in src/app/App.tsx
  -> PASS; Builder 1's host is present at src/app/App.tsx:1278.

grep for protected splash markup and aria-live in public/splash.html
  -> PASS; `koko <span>wire works</span>` and aria-live="polite" are unchanged.
```

### Builder 2 focused run made during the cleanup

```text
npx vitest run tests/weave-v5-shape-ui.test.tsx tests/weave-v4-ui.test.tsx --maxWorkers=2 --testTimeout=5000
  -> INCONCLUSIVE for the final tree; 2 files ran, 17/18 tests passed and the new fixed-script oracle failed only because its expected flipCell state was `D` while the unchanged pre-existing implementation produced `U`.
  -> The expectation was corrected to `U`; no product implementation or dispatch code was changed to satisfy it.
  -> The Weave source and test changed again before Tracker 1's stable-tree rerun, so this result is not final M4 evidence.

npm run typecheck
  -> PASS during an intermediate save, exit 0 with zero diagnostics.
  -> INCONCLUSIVE for the final tree because Weave wrapper edits followed that run; Tracker 1 must rerun after the tree is stable.
```

### Tracker 1 independent stable-tree evidence

```text
npm run typecheck
  -> PASS; exit 0; zero diagnostics.

Focused milestone suite
  -> PASS; 10/10 files, 79/79 tests, 0 failed, 0 skipped; 44.13 s.
  -> Includes the fixed eight-command Weave oracle.

npm run build
  -> PASS; exit 0; 1,812 modules transformed; Vite built in 56.83 s.
  -> Index JS 1,564.56 kB raw / 459.68 kB gzip; Viewport3D JS 982.94 kB raw / 262.50 kB gzip.
  -> Bundle warning disposition: known baseline risk retained; only Vite's >500 kB chunk warning category appeared and no new category was introduced.

npm run desktop:pack
  -> PASS; completed within the 25-minute cutoff and produced release/win-unpacked with `koko wire works.exe` present.
  -> Packaging note: no code-signing certificate was configured, so signing was skipped.

npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> PASS; 78/78 files collected, 1,027/1,027 tests, 1,027 passed, 0 failed, 0 skipped; 408.51 s.
  -> No collection stall, worker stall or timeout.
```

Builder 1's A1/A4/A5 evidence is recorded in `docs/m1-functional-core-gate.md` and `tests/koko-m1-compatibility.test.tsx`. Builder 1's post-fix assistant/GUI/split focused run passed 3/3 files and 60/60 tests in 17.78 s. Tracker 1's final bounded full-suite verification is green.

### Tracker 1 M4 closure-round evidence

```text
npm run typecheck
  -> PASS; exit 0; zero diagnostics.

npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> PASS; started 01:04:49; 78/78 files collected and passed, 1,039/1,039 tests passed, 0 failed, 0 skipped; 288.50 s.
  -> No collection stall, worker stall, or test timeout.

npm run build
  -> PASS; exit 0; 1,813 modules transformed; Vite built in 56.51 s.
  -> Index JS 1,566.37 kB raw / 460.07 kB gzip; Viewport3D JS 982.94 kB raw / 262.50 kB gzip; CSS 35.97 kB raw / 7.49 kB gzip.
  -> Bundle warning disposition: only Vite's known >500 kB chunk warning category appeared; no new warning category.

npm run desktop:pack
  -> PASS; the command completed and electron-builder 26.18.0 / Electron 45.6.1 produced the current-tree release/win-unpacked directory.
  -> Internal Vite build completed in 49.77 s; electron-builder did not report a separate duration.
  -> Fresh `release/win-unpacked/koko wire works.exe` is 250,806,784 bytes (timestamp 2026-12-16 01:15:14).
  -> Packaging note: no code-signing certificate was configured, so signing was skipped.

Fresh packaged-application observation
  -> PASS; the launcher returned while the Electron main process and its GPU, network, and renderer children remained alive (4 packaged-app processes total).
  -> After 10 s, the main process (PID 13876) was Responding=True with MainWindowHandle=2229256 and title `koko wire works`.
  -> Startup output: `Checking for update`; then `Error: ENOENT ... resources\app-update.yml` from the unpacked directory's update-check path.
  -> CloseMainWindow returned True; after 5 s, 0 packaged-app processes remained.

Protected contracts
  -> PASS; build/icon.ico (22,726 bytes) and build/icon.png (24,116 bytes) are present.
  -> PASS; index.html title remains `koko wire works`.
  -> PASS; package name `wire-works-cad`, appId `com.dagi9.wireworks`, productName `koko wire works`, shortcutName `koko wire works`, and artifactName `koko-wire-works-Setup-${version}-${arch}.${ext}` remain unchanged.
```

### Tracker 1 assistant-sanitiser fix-round final verification

```text
npm run typecheck
  -> PASS; exit 0; zero diagnostics.

npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> PASS; started 01:56:50; 78/78 files collected and passed, 1,042/1,042 tests passed, 0 failed, 0 skipped; 304.75 s.
  -> No collection stall, worker stall, or test timeout.

npm run build
  -> PASS; exit 0; Vite 7.3.8; 1,813 modules transformed; built in 1m 4s.
  -> Index JS 1,569.84 kB raw / 460.80 kB gzip; Viewport3D JS 982.94 kB raw / 262.50 kB gzip; CSS 35.97 kB raw / 7.49 kB gzip; OpenCASCADE WASM 65,864.04 kB raw / 13,979.34 kB gzip.
  -> Bundle warning disposition: only Vite's known >500 kB chunk warning category appeared; no new warning category.

Packaging and launch
  -> Not rerun in this fix round because the fresh build passed; the earlier current-tree desktop:pack and fresh packaged-app launch/close evidence above remains valid and is retained.
```

### Tracker 1 Wave 3 final verification

```text
npm run typecheck
  -> PASS; exit 0; zero diagnostics.

npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> FAIL; started 08:00:31; 78/79 files passed, 1 failed; 1,045/1,046 tests passed, 1 failed, 0 skipped; 402.69 s.
  -> Sole failure: `tests/koko-app-journey.test.tsx:255` — `TestTimeoutError: Test timed out in 5000ms` in `refuses unsupported release, then records bench evidence and persists ManufacturingValidated`.
  -> No collection stall or worker stall; the bounded gate is red because one test exceeded the fixed 5 s limit.

Focused failure diagnosis
  -> `npx vitest run tests/koko-app-journey.test.tsx --maxWorkers=1 --reporter=verbose --testTimeout=5000`
  -> PASS; 1/1 file, 4/4 tests, 0 failed, 0 skipped; 20.58 s; per-test durations 2,078 / 1,662 / 550 / 2,128 ms.
  -> This confirms the failed case passes alone, but an isolated green run does not override the authoritative bounded-suite failure.

npm run build
  -> PASS; exit 0; Vite 7.3.8; 1,813 modules transformed; built in 1m 6s.
  -> Index JS 1,569.84 kB raw / 460.80 kB gzip; Viewport3D JS 982.94 kB raw / 262.50 kB gzip; CSS 35.97 kB raw / 7.49 kB gzip; OpenCASCADE WASM 65,864.04 kB raw / 13,979.34 kB gzip.
  -> Bundle warning disposition: only Vite's known >500 kB chunk warning category appeared; no new warning category.

npm run desktop:pack
  -> First attempt: FAIL; electron-builder 26.18.0 / Electron 45.6.1 reached packaging but failed with `ENOSPC: no space left on device, write`.
  -> Remediation: removed only the stale generated `release/win-unpacked` output, then reran the same command; no product source, tests, or user data were changed.
  -> Retry: PASS; internal Vite build 59.93 s; electron-builder produced a fresh `release/win-unpacked`.
  -> Fresh executable: 250,806,784 bytes, timestamp 2026-12-16 08:20:57; fresh app.asar: 213,785,903 bytes, timestamp 2026-12-16 08:20:41.
  -> Packaging note: no code-signing certificate was configured, so signing was skipped.

Real Electron click-through driver
  -> Command: `node scripts\ui-smoke\electron-journey.cjs` (the exact command recorded in `.kilo/plans/builder-2-electron-journey.md`).
  -> PASS; exit 0; completed in 21.291 s; result JSON status `passed`, route `A`, all 17 steps `passed`.
  -> The driver attached to the real production renderer target `file:///C:/Users/mahea/Documents/wire-works/dist/index.html` over CDP.
  -> Observed journey: named project/bench evidence/pendant creation, numeric `Start X` edit -10 -> -8.75, save, exact undo and redo, real `Page.reload` recovery, pre-result `ManufacturingValidated` refusal, accepted physical specimen/result, final `ManufacturingValidated` promotion, and audited project JSON export.
  -> Every step recorded `visibleRawCommandMarkers: []`; no raw command syntax was rendered.
  -> Step JSON: `.kilo/evidence/builder-2-electron-journey-2026-12-16T05-12-22-221Z.json` (6,372 bytes).
  -> Export payload: `.kilo/evidence/builder-2-electron-journey-2026-12-16T05-12-22-221Z-export.json` (14,725 bytes).
  -> 11 PNG screenshots share the same run id and range from 91,027 to 168,487 bytes; all exist and are non-empty.

Fresh packaged-application observation
  -> PASS for the newly packaged executable: 4 packaged-app processes were alive; after 10 s the main process (PID 80) was Responding=True with MainWindowHandle=1967336 and title `koko wire works`.
  -> Startup output: `Checking for update`; then `Error: ENOENT ... resources\app-update.yml` from the unpacked directory's update-check path.
  -> CloseMainWindow returned True; after 5 s, 0 packaged-app processes remained.

Protected contracts
  -> PASS; build/icon.ico (22,726 bytes) and build/icon.png (24,116 bytes) are present.
  -> PASS; index.html title remains `koko wire works`.
  -> PASS; package name `wire-works-cad`, appId `com.dagi9.wireworks`, productName `koko wire works`, shortcutName `koko wire works`, and artifactName `koko-wire-works-Setup-${version}-${arch}.${ext}` remain unchanged.
  -> PASS; Guide retains `koko wire works guide` / `Learn koko wire works in five minutes` and `.help-panel`; Assistant retains `.assistant-panel` and portals to `#workspace-overlay-host`; splash retains `koko <span>wire works</span>` and `aria-live="polite"`; workspace retains `.workspace-overlay-host`.
```

### Tracker 1 Wave 4 final verification (after Builder 1's App-journey timing fix)

```text
npm run typecheck
  -> PASS; exit 0; zero diagnostics.

npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> PASS; 79/79 files collected and passed, 1,048/1,048 tests passed, 0 failed, 0 skipped; 336.65 s.
  -> No collection stall, worker stall, or test timeout. The Wave 3 Bench-release timeout is superseded: Builder 1 split the slow case into focused App-journey tests, and the file stays green inside the authoritative bounded run with the fixed 5 s limit.

npm run build
  -> PASS; exit 0; Vite 7.3.8; 1,813 modules transformed; built in 1m 1s.
  -> Index JS 1,569.84 kB raw / 460.80 kB gzip; Viewport3D JS 982.94 kB raw / 262.50 kB gzip; CSS 35.97 kB raw / 7.49 kB gzip; OpenCASCADE WASM 65,864.04 kB raw / 13,979.34 kB gzip.
  -> Bundle warning disposition: only Vite's known >500 kB chunk warning category appeared; no new warning category.

npm run desktop:pack
  -> PASS; electron-builder 26.18.0 / Electron 45.6.1 produced a fresh release/win-unpacked from the current tree.
  -> Internal Vite build completed in 47.09 s.
  -> Fresh executable: 250,806,784 bytes; fresh app.asar: 213,785,903 bytes.
  -> Pre-pack disk hygiene: C: free space was 435.53 MB before packaging, so only the stale generated `release/win-unpacked` output was removed first (free space recovered to 1,059.99 MB); no product source, tests, or user data were changed.
  -> Packaging note: no code-signing certificate was configured, so signing was skipped.

Real Electron click-through driver
  -> Command: `node scripts\ui-smoke\electron-journey.cjs` (the exact command recorded in `.kilo/plans/builder-2-electron-journey.md`).
  -> PASS; exit 0; result JSON status `passed`, route `A`, all 17 steps `passed`; started 05:59:31Z and completed 05:59:46Z.
  -> The driver attached to the real production renderer target `file:///C:/Users/mahea/Documents/wire-works/dist/index.html` over CDP.
  -> Observed journey: named project/bench evidence/pendant creation, numeric `Start X` edit -10 -> -8.75, save, exact undo and redo, real `Page.reload` recovery, pre-result `ManufacturingValidated` refusal, accepted physical specimen/result, final `ManufacturingValidated` promotion, and audited project JSON export.
  -> Every step recorded `visibleRawCommandMarkers: []`; no raw command syntax was rendered.
  -> Step JSON: `.kilo/evidence/builder-2-electron-journey-2026-12-16T05-59-31-522Z.json` (6,362 bytes).
  -> Export payload: `.kilo/evidence/builder-2-electron-journey-2026-12-16T05-59-31-522Z-export.json` (14,725 bytes).
  -> 11 PNG screenshots share the same run id and range from 91,027 to 168,448 bytes; all exist and are non-empty.

Fresh packaged-application observation
  -> PASS for the newly packaged executable: 4 packaged-app processes were alive; the main process (PID 13944) was Responding=True with MainWindowHandle=1770582 and title `koko wire works`.
  -> Startup output: `Checking for update`; then `Error: ENOENT ... resources\app-update.yml` from the unpacked directory's update-check path, captured from the redirected stdout/stderr logs.
  -> CloseMainWindow returned True on the visible main window; the main process exited and 0 packaged-app processes remained.
  -> Note on the close probe: an earlier launch attempt in this round closed the splash window (it shares the `koko wire works` title), so the app stayed up until the visible main window was closed; that final close exited the process tree cleanly with 0 leftovers.

Protected contracts
  -> PASS; build/icon.ico (22,726 bytes) and build/icon.png (24,116 bytes) are present.
  -> PASS; index.html title remains `koko wire works`.
  -> PASS; package name `wire-works-cad`, appId `com.dagi9.wireworks`, productName `koko wire works`, shortcutName `koko wire works`, and artifactName `koko-wire-works-Setup-${version}-${arch}.${ext}` remain unchanged.
  -> PASS; Guide retains `koko wire works guide` / `Learn koko wire works in five minutes` and `.help-panel`; Assistant retains `.assistant-panel` and portals to `#workspace-overlay-host`; splash retains `koko <span>wire works</span>` and `aria-live="polite"`; workspace retains `.workspace-overlay-host` at `src/app/App.tsx:1327`.
  -> PASS; `git diff --exit-code -- public/brand` reports no protected brand-PNG change.
```

### Tracker 1 Wave 5 final verification (after Builder 2's numeric-input legibility fix)

```text
npm run typecheck
  -> PASS; exit 0; zero diagnostics.

npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> PASS; exit 0; 79/79 files collected and passed, 1,049/1,049 tests passed, 0 failed, 0 skipped; 335.24 s.
  -> Started 09:53:38 local; no collection stall, worker stall, or test timeout.
  -> The suite now includes the numeric-field legibility contract in `tests/koko-visual-foundation.test.ts` ("keeps inspector numeric values wide enough to render legibly").

npm run build
  -> PASS; exit 0; Vite 7.3.8; 1,813 modules transformed; built in 1m 8s.
  -> Index JS 1,569.84 kB raw / 460.80 kB gzip; Viewport3D JS 982.94 kB raw / 262.50 kB gzip; CSS 36.40 kB raw / 7.58 kB gzip (35.97 kB before the `.num-field` fix); OpenCASCADE WASM 65,864.04 kB raw / 13,979.34 kB gzip.
  -> Bundle warning disposition: only Vite's known >500 kB chunk warning category appeared; no new warning category.

npm run desktop:pack
  -> First attempt: INCOMPLETE — C: free space had fallen to 39.21 MB after the build, electron-builder stopped after "duplicate dependency references" without renaming the executable (the output still held `electron.exe` instead of `koko wire works.exe`).
  -> Remediation: removed only the stale generated `release/win-unpacked` output and the regenerable npm cache (`npm cache clean --force`); no product source, tests, or user data were changed. Free space recovered to 1,448.54 MB.
  -> Retry: PASS; exit 0; internal Vite build 54.48 s; electron-builder 26.18.0 / Electron 45.6.1 reported "updating asar integrity executable resource" and "no code signing certificate configured, signing is skipped".
  -> Fresh executable: 250,806,784 bytes (timestamp 2026-12-16 10:15:19); fresh app.asar: 213,786,331 bytes (timestamp 2026-12-16 10:15:02), 428 bytes larger than the Wave 4 package because of the `.num-field` CSS fix.

Real Electron click-through driver
  -> Command: `node scripts\ui-smoke\electron-journey.cjs` (the exact command recorded in `.kilo/plans/builder-2-electron-journey.md`).
  -> PASS; exit 0; result JSON status `passed`, route `A`, all 17 steps `passed`; started 07:16:03Z and completed 07:16:18Z.
  -> The driver attached to the real production renderer target `file:///C:/Users/mahea/Documents/wire-works/dist/index.html` over CDP.
  -> Numeric-edit legibility step: PASS in both widths. Wide inspector `Start X` = `-8.75`, clientWidth 70, usable width 52, measured text width 29.04, maximum readable characters 8, `scrollClipped: false`, `valueClipped: false`, colour `rgb(243, 246, 244)` at alpha 1, opacity 1. Narrow inspector: clientWidth 157, usable width 139, maximum readable characters 23, also not clipped.
  -> Reload-recovery step: PASS with `recoveredEditedValue: -8.75` and the same legibility verdict.
  -> Every step recorded `visibleRawCommandMarkers: []`; no raw command syntax was rendered.
  -> Step JSON: `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-16-03-559Z.json` (8,418 bytes).
  -> Export payload: `.kilo/evidence/builder-2-electron-journey-2026-12-16T07-16-03-559Z-export.json` (14,725 bytes).
  -> 12 PNG screenshots share the same run id (01 new project, 02 material batch, 03 pendant created, 04 curve edited, 04b curve edited narrow, 05 undo/redo, 06 reload recovered, 07 release refused, 08 physical result, 09 manufacturing validated, 10 exported json, 11 final), 91,027 to 170,161 bytes; all exist and are non-empty.
  -> Visual inspection of `-04-curve-edited.png` and `-06-reload-recovered.png` confirms the maker can read the committed value: the inspector shows `Start X  -8.75`, `Start Y  -20`, `End X  10`, `End Y  -20` instead of the blank fields recorded in the Researcher 1 re-audit.

Fresh packaged-application observation
  -> PASS for the newly packaged executable: 4 packaged-app processes were alive; the main process (PID 13388) was Responding=True with MainWindowHandle=787778 and title `koko wire works`.
  -> Startup output: `Checking for update`; then `Error: ENOENT ... resources\app-update.yml` from the unpacked directory's update-check path, captured from the redirected stdout/stderr logs.
  -> CloseMainWindow returned True on the visible main window; the process exited and 0 packaged-app processes remained.

Protected contracts
  -> PASS; build/icon.ico (22,726 bytes) and build/icon.png (24,116 bytes) are present.
  -> PASS; index.html title remains `koko wire works`.
  -> PASS; package name `wire-works-cad`, appId `com.dagi9.wireworks`, productName `koko wire works`, shortcutName `koko wire works`, and artifactName `koko-wire-works-Setup-${version}-${arch}.${ext}` remain unchanged.
  -> PASS; Guide retains `koko wire works guide` / `Learn koko wire works in five minutes` and `.help-panel`; Assistant retains `.assistant-panel` and portals to `#workspace-overlay-host`; splash retains `koko <span>wire works</span>` and `aria-live="polite"`; workspace retains `.workspace-overlay-host` at `src/app/App.tsx:1327`.
  -> PASS; `git diff --exit-code -- public/brand` reports no protected brand-PNG change.
```

### Researcher 1 audit and closure status

```text
.kilo/plans/researcher-1-maker-flow-audit.md
  -> Original audit FAIL is preserved as the blocking baseline: release label, assistant grammar leak, non-atomic strand, actionable/severity/autosave feedback, and narrow-drawer usability.
  -> Builder 1's focused M1 evidence PASS 30/30 and Builder 2's focused visual/shell/assistant/Weave evidence PASS 38/38 remain recorded.
  -> Tracker 1 closure-round typecheck, bounded full suite, build, packaging, and launch smoke are all green; the 1,039-test suite includes the closure regressions below.

Persisted release label — CLOSED
  -> `tests/koko-m1-functional-core.test.tsx:552` sets `ManufacturingValidated`, then verifies the selected feature badge text and `data-release-label`, plus persisted feature state.

Assistant grammar leak — CLOSED
  -> `tests/e29-assistant-ui.test.tsx:80` verifies raw command grammar is rewritten to plain language.
  -> `tests/e29-assistant-ui.test.tsx:90` verifies raw command grammar is not rendered in assistant answers.
  -> Post-re-audit regressions at `tests/e29-assistant-ui.test.tsx:108` verify quoted canonical commands are rendered as readable actions.
  -> `tests/e29-assistant-ui.test.tsx:127` and `tests/e29-assistant-ui.test.tsx:150` verify benign material/calibration/fixture/jig/recipe wording and mid-sentence nouns remain unchanged.
  -> The 1,042-test final suite includes these sanitiser regressions; Builder 1 also removed the raw `COMMAND_REFERENCE` grammar from the AI tool path.

Atomic strand creation — CLOSED
  -> `tests/koko-m1-functional-core.test.tsx:502` verifies one command, one undo, preserved source sketch, and serialized-project integrity.
  -> `tests/koko-m1-functional-core.test.tsx:529` verifies invalid input throws without partial project state.

Actionable/severity/autosave feedback — CLOSED
  -> `tests/koko-m1-functional-core.test.tsx:571` verifies neutral/danger severity, saved and autosave-saved states, actionable empty states, and actionable no-match recovery.
  -> `tests/koko-visual-foundation.test.ts:112` verifies the corresponding severity and save-state CSS contracts.

Narrow drawer usability — CLOSED
  -> `tests/koko-shell-layout.test.ts:37` verifies narrow drawers are absolute, avoid floating controls, and use the bounded drawer width.
  -> `tests/koko-shell-layout.test.ts:48` verifies closed narrow drawers leave no canvas overlay.
  -> `tests/koko-shell-layout.test.ts:54` verifies usable canvas remains at 900 px and 678 px viewport widths.

Visible numeric-edit feedback — CLOSED in Wave 5
  -> Researcher 1's re-audit (`.kilo/plans/researcher-1-maker-flow-audit.md:78`) recorded M4 FAIL because the edited coordinate was blank in the inspector even though the DOM value and the export payload carried `-8.75`.
  -> Builder 2's fix is CSS-only in `src/app/styles/components.css:219-267`; the hardened legibility assertion lives in the CDP driver at `scripts/ui-smoke/electron-journey.cjs:194-252`.
  -> Tracker 1's Wave 5 run observes the value in the rendered screenshots for the wide and narrow inspector and after a real renderer reload, so the defect is closed by observation as well as by assertion.
```

### Packaged application launch observation

```text
Command: release/win-unpacked/koko wire works.exe
  -> The launcher process returned, while the Electron main process and its GPU, network, and renderer children remained alive.
  -> Startup output: `Checking for update`; then `Error: ENOENT ... resources\app-update.yml` from the unpacked directory's update-check path.
  -> After 10 s, the main process (PID 12332) was Responding=True with MainWindowHandle=329022 and title `koko wire works`.
  -> CloseMainWindow returned True; after 5 s, 0 packaged-app processes remained.
  -> PASS for the earlier packaged artifact: a responsive window stayed alive and closed cleanly.
  -> This observation predates the M4 closure fixes and is retained as historical evidence; the fresh current-tree package and launch observation are recorded in the closure-round section above.
```

## Tests added or changed

- `tests/weave-v5-shape-ui.test.tsx` — added a fixed editing-script oracle covering a station click, shifted station run, numeric commit, crossing change, and interlacement flip. It expects the ordered eight-command sequence and catches accidental command dispatch or ordering changes during surface cleanup.
- `tests/koko-app-journey.test.tsx` — added six App-level in-process journeys covering one-command creation/edit, atomic relation edit with undo/redo, autosave restoration, production export payload/reopen, guarded `ManufacturingValidated` refusal, the complete bench evidence chain, and final `ManufacturingValidated` promotion with the persisted header label. The original four-case version passed 4/4 alone but its Bench-release case timed out in the Wave 3 bounded full suite; Builder 1's split into focused cases removed that instability and the file is green in the Wave 4 bounded run.
- `tests/koko-visual-foundation.test.ts` — Wave 5 regression "keeps inspector numeric values wide enough to render legibly" pins the `.num-field` layout contract that the CSS fix restores.
- `scripts/ui-smoke/electron-journey.cjs` — Wave 5 adds a measured legibility verdict (box size, colour alpha, opacity, non-empty value, scroll clipping, and measured text width against the usable width) for the edited field in the wide and narrow inspector; no timeout or assertion was weakened.
- `tests/e29-assistant-ui.test.tsx` — added rendered-panel regressions proving quoted canonical commands are sanitised while benign domain wording and mid-sentence nouns remain unchanged.
- `tests/e29-assistant.test.ts` and `tests/koko-m1-functional-core.test.tsx` — extended the assistant grammar-shape checks across tool output, prompt text, and the plain-language action contract; `tests/koko-brand.test.ts` no longer requires a raw command reference.
- No existing Weave control, label, accessible name, or command assertion was removed.

## Defects found and fixed

- Weave surface density and fixed sizing: replaced 80 inline style occurrences with semantic, responsive classes.
- Narrow-inspector multi-field overflow: placement, strand movement, pull, and shape-tool fields now use responsive grids rather than a single fixed horizontal row.
- Selection drift in the Weave picker/station surface: active picker and station states now use the shared amber `--color-selection` token, matching selected objects and list rows without changing their meaning or interaction.
- Fixed-script oracle fixture: the newly added test initially expected the wrong pre-existing `flipCell` state; the oracle now records the unchanged `U` state.
- Assistant sanitiser regression: the first closure sanitiser left quoted canonical commands visible and rewrote benign domain prose. Builder 2 replaced the broad matching with an allow-listed command-position rewrite, Builder 1 removed the raw AI command reference, and the new rendered-panel regressions verify both correction directions.
- Wave 3 bounded-suite timing defect — CLOSED in Wave 4: the new App-level Bench-release journey exceeded the 5 s limit in the full bounded run despite passing in isolation. Builder 1 split the slow case into focused App-journey tests (no timeout was raised and no assertion was weakened), and the authoritative bounded rerun is green at 1,048/1,048 tests.
- Maker-visible numeric-input defect — CLOSED in Wave 5: the inspector rendered the edited coordinate blank (Researcher 1 re-audit, `.kilo/plans/researcher-1-maker-flow-audit.md:78`), so the maker could not read the committed value. Builder 2 corrected the `.num-field` layout, colour, opacity, and number-input chrome in `src/app/styles/components.css:219-267`; the CDP driver now measures rendered legibility; and Tracker 1 observed `-8.75` in the Wave 5 screenshots at both inspector widths and after reload.

## Deviations from the plan

- **S8 surface-only cap:** the cleanup intentionally stops at presentation. It adds no Weave section feature, no control, no command, and no information-architecture change. Responsive subsection wrappers are presentational and preserve the existing order and labels.
- The deterministic full-suite gate uses the PM-adjudicated bounded invocation `npx vitest run --maxWorkers=2 --testTimeout=5000`, not unbounded `npm test`, because the unbounded collection stall is an inherited suite property.
- Builder 2's earlier focused/typecheck attempts overlapped Tracker 1's verification and were inconclusive for the final tree. Tracker 1's later stable-tree focused suite, typecheck and production build are green.
- The known Vite >500 kB main and 3D chunk warnings are retained as a recorded baseline risk; Tracker 1's independent build reported no new warning category.
- The M0 `npm run desktop:pack` timeout claim is superseded. Tracker 1's independent packaging smoke completed and produced `release/win-unpacked`.
- Tracker 1's post-fix closure-round bounded global run covered 78 files / 1,039 tests, with 1,039 passed, 0 failed, and 0 skipped in 288.50 s. The current-tree build, desktop package, and fresh-app launch/close smoke also pass.
- Tracker 1's post-sanitiser-fix final run covered 78 files / 1,042 tests, with 1,042 passed, 0 failed, and 0 skipped in 304.75 s; the fresh build passed in 1m 4s with only the known >500 kB chunk warning.
- Wave 3's first packaging attempt hit `ENOSPC`; only the stale generated `release/win-unpacked` output was removed and the identical packaging command then passed. The first bounded-suite run was not retried wholesale after the isolated green diagnostic because the authoritative gate had already recorded a timeout; that failure is superseded by the Wave 4 rerun.
- Wave 4 packaging was preceded by the same generated-output hygiene rather than an `ENOSPC` failure: C: free space was 435.53 MB before packaging, so the stale generated `release/win-unpacked` was removed first (free space recovered to 1,059.99 MB) and `npm run desktop:pack` then passed without incident.
- Wave 5 packaging ran out of disk mid-run: after the build, C: free space was 39.21 MB and electron-builder stopped before renaming the executable, leaving `electron.exe` in `release/win-unpacked`. Tracker 1 removed only the stale generated package output and the regenerable npm cache, then reran the identical command, which completed with exit 0. No source file, test, or user data was deleted; the npm cache is re-downloaded on demand.
- The Wave 3 click-through used `node scripts\ui-smoke\electron-journey.cjs`, the exact command in Builder 2's report, rather than `npx electron`; the script itself launches the real Electron executable and drives the production renderer over CDP.

## Exit criteria

### Weave

- [x] Surface-only cleanup: inline styles and fixed widths reduced, no Weave IA redesign.
- [x] Weave commands and behaviour unchanged: fixed-script sequence verified in Tracker 1's stable-tree focused suite.
- [x] One committed Weave numeric edit = one command = one undo.

### A1 compatibility

- [x] Old projects and autosaves load unchanged — Builder 1 compatibility evidence passes.
- [x] Convert / warp / base-edit commands replay deterministically — Builder 1 compatibility evidence passes.
- [x] Owned embedded sketches are deleted with their weave and excluded from cut lists, jig, exports, and the object tree — Builder 1 compatibility evidence passes.
- [x] No schema expansion beyond the accepted additive fields — Builder 1 compatibility evidence passes.

### Release evidence

- [x] Pre-Wave-3 closure-round re-verification after the Builder 1/2 M4 fixes: typecheck, bounded full suite, production build, and desktop packaging were green.
- [x] Installer smoke on the current tree: protected icon assets are present, the freshly packaged app launches with a responsive `koko wire works` window, and it closes cleanly. The protected brand PNG byte-integrity contract also passes in the suite.
- [x] Maker-flow closure: the five Researcher 1 blockers are re-verified closed by targeted regressions, and Wave 3 observed the real Electron create→edit→save/reload→undo/redo→export→release journey with no raw command grammar rendered.
- [x] Bundle warning disposition recorded (main chunk 1.57 MB raw, 3D chunk 982 kB raw, both >500 kB): known baseline risk retained; no new warning category.
- [x] No commits, tags, releases, or pushes — the tree remains a reviewed working-tree change.

### Researcher 1 closure blockers

- [x] Persisted release label: the selected feature shows its persisted release state outside the release dialog.
- [x] Assistant grammar leak: answer prose and tool output do not expose raw command grammar.
- [x] Atomic strand creation: “Make strand from selection” is one command/one undo with failure rollback.
- [x] Actionable and severity-coded feedback: empty states provide next actions; status and save/autosave state are visible and severity-coded.
- [x] Narrow drawer usability: narrow drawers avoid floating controls, close without leaving an overlay, and preserve a usable canvas at the checked widths.

### Wave 3 closure evidence

- [x] App-level journey artefact exists with create/edit/save/reload/undo/redo/export/release coverage across six focused cases, and is green inside the authoritative bounded run.
- [x] Bounded full suite is fully green: 79/79 files and 1,048/1,048 tests passed, 0 failed, 0 skipped, in 336.65 s after Builder 1's timing split.
- [x] Real Electron click-through: the production renderer completed all 17 steps, including real reload, exact undo/redo, export, release refusal/promotion, and the no-raw-syntax scan; evidence files exist and are non-empty.
- [x] Fresh current-tree package and launch: packaging passed after generated-output cleanup, the new executable opened a responsive window, closed cleanly, and left no processes.
- [x] Protected contracts: icons, package/appId/product/shortcut/installer names, index title, Guide/Assistant/splash/workspace classes, and brand integrity remain intact.

### Wave 5 closure evidence (numeric-input legibility)

- [x] The edited coordinate is visible in the inspector: the Wave 5 screenshots show `Start X  -8.75` in both the wide and narrow inspector and after a real renderer reload, closing the Researcher 1 re-audit defect.
- [x] The legibility assertion is hardened and green: the driver's measured-legibility verdict is `legible: true` for the edited field in both widths, with no scroll or value clipping.
- [x] Bounded full suite is fully green: 79/79 files and 1,049/1,049 tests passed, 0 failed, 0 skipped, in 335.24 s.
- [x] Fresh current-tree package and launch: repackaging passed after disk remediation, the new executable opened a responsive window, closed cleanly, and left no processes.
- [x] Protected contracts: icons, product/installer naming, index title, Guide/Assistant/splash/workspace classes, and brand integrity remain intact.

## Outstanding items disposition

No blocking M4 items remain open. The authoritative bounded full suite is green after Builder 1's App-journey timing split and Builder 2's numeric-input legibility fix: 79/79 files and 1,049/1,049 tests passed, 0 failed, 0 skipped, in 335.24 s. The Wave 3 timeout and the Wave 4 closure round remain recorded above as history and are superseded by this run.

The full interactive create→edit→save/reload→undo/redo→export→release click-through is **OBSERVED** in the real Electron renderer, and the edited numeric value is now **VISIBLE** to the maker: Route A exited 0, all 17 steps passed, the legibility assertion is green in the wide and narrow inspector, and the step JSON, exported payload, and 12 non-empty PNG screenshots are recorded above.

Remaining non-blocking observations for release operations: the unpacked app logs an `app-update.yml` ENOENT during its update check; the package is unsigned because no signing certificate is configured; and Vite retains the known >500 kB chunk warning. Disk headroom is the operational risk: C: free space fell to 39.21 MB mid-round and packaging only completed after the stale generated package output and the regenerable npm cache were cleared; about 791 MB of C: free space remained at the end of this round.

## Open PATCH REQUESTs

**CLOSED — Builder 1 timing follow-up:** `tests/koko-app-journey.test.tsx` now runs six focused cases and regains deterministic margin under `npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000`; the Wave 4 bounded run passed 79/79 files and 1,048/1,048 tests in 336.65 s. No cross-owner product-source patch was required.

**CLOSED — Maker-visible numeric-input defect (Researcher 1 re-audit):** Builder 2's `.num-field` CSS fix in `src/app/styles/components.css:219-267` and the hardened legibility assertion in `scripts/ui-smoke/electron-journey.cjs:194-252` close the blank-inspector-value defect. Tracker 1's Wave 5 run observed `-8.75` rendered in the inspector at both widths and after reload, with a green 1,049-test bounded suite, a fresh package, and a clean packaged-app launch/close.
