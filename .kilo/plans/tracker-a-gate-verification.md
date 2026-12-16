# Tracker A independent gate verification — stable current tree

Date: 2026-12-15. Authority: Tracker 1 current-tree runs; no builder test runs were concurrent.

## 1. Typecheck
```text
npm run typecheck
-> PASS; exit 0; `tsc --noEmit` produced zero diagnostics.
```

## 2. Brand reproducibility proof
```text
build/ deleted (confirmed absent)
npm run assets:brand
-> PASS; exit 0; regenerated build/icon.ico (22,726 bytes) and build/icon.png (24,116 bytes).
npx vitest run tests/koko-brand.test.ts --maxWorkers=2 --reporter=verbose --testTimeout=5000
-> PASS; 1/1 file, 4/4 tests, 0 failed, 0 skipped; 5.10 s.
```
The brand test verified the PNG-backed ICO frame set 16/24/32/48/64/128/256 and the 512x512 PNG.
```text
SHA256 public/brand/koko-main-logo.png  DC546901B5DA72A6679B13A6A9312ED57F469418CD82DA2E83CEE964473789C2
SHA256 public/brand/koko-mark.png        4322B5027FDC6C96AFD0328B41DE028B66B68590F388EB73EB48A8A308E275B7
SHA256 build/icon.ico                    04AF1DA412E0FEC177CDF674055EF4D19B2D23800CD1969C3C75E3B998500702
SHA256 build/icon.png                    CC2A87363AEF3DB9FB851FED93212E97949609DB69C4D7CE355181A2DD2A9D72
```
Both protected source hashes match the values pinned in `tests/koko-brand.test.ts`.

## 3. Focused milestone suites
```text
npx vitest run tests/koko-brand.test.ts tests/koko-shell-layout.test.ts tests/koko-startup.test.ts tests/koko-visual-foundation.test.ts tests/koko-workspace-ui.test.tsx tests/koko-weave-ui.test.tsx tests/e19-guide.test.tsx tests/weave-v5-shape-weave.test.ts tests/koko-m1-functional-core.test.tsx tests/weave-v5-shape-ui.test.tsx --maxWorkers=2 --reporter=verbose --testTimeout=5000
-> PASS; 10/10 files, 79/79 tests, 0 failed, 0 skipped; 44.13 s.
```
- Shape-weave clearance (`keeps the wires apart where the weaving wire crosses them`): 59 ms; 4,941 ms headroom.
- Guide quick-start (`walks through the quick start without changing the document`): 671 ms; 4,329 ms headroom.
- M1 focused file: 9/9 green. Ordinary GUI no-command-syntax, no command dock/Ctrl+K, one-command/one-undo, and invalid-edit-no-change assertions passed. Visual tests verified every referenced CSS variable defined, control boundaries >=3:1, unified rows, protected splash markup, semantic viewport colors, and workspace containment.

## 4. Production build
```text
npm run build
-> PASS; exit 0; 1,812 modules transformed; Vite built in 56.83 s.
-> index JS: 1,564.56 kB raw / 459.68 kB gzip.
-> Viewport3D JS: 982.94 kB raw / 262.50 kB gzip.
-> CSS: 34.25 kB raw / 7.26 kB gzip.
-> opencascade.wasm: 65,864.04 kB raw / 13,979.34 kB gzip.
```
Only warning category: Vite chunks larger than 500 kB after minification. No new warning category appeared. Disposition: known baseline risk retained; main JS is 4.62 kB above the M0 doc's 1,559.94 kB, with no bundle-reduction work in scope.

## 5. Bounded full suite (gate invocation)
```text
npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000
-> FAIL; 78 files total: 77 passed, 1 failed; 1,022 tests total: 1,021 passed, 1 failed, 0 skipped; 323.74 s.
-> No collection stall, no worker stall, no timeout.
-> FAIL tests/e29-assistant.test.ts > E29 — the knowledge of the app > lists every verb of the command line
   expected the knowledge text to contain `curve split`.
```
The unbounded `npm test` e29-assistant collection stall was not re-litigated; the bounded command above is the gate. The sole failure is a stale CLI-era knowledge assertion after the approved GUI-first knowledge rewrite.

## 6. Desktop packaging smoke
```text
npm run desktop:pack
-> COMPLETED successfully within the 25-minute cutoff.
-> Packaging phase build: 1 m 20 s; electron-builder 26.18.0, Electron 45.6.1, win32/x64.
-> release/win-unpacked produced; 18 top-level entries; `koko wire works.exe` present (250,806,784 bytes).
-> Only packaging note: no code-signing certificate configured, so signing was skipped.
```
An earlier tracked attempt was terminated by the process monitor's 10-minute cap, not the required 25-minute cutoff; it is not counted as the successful smoke.

## Gate verdicts
- **M0 — FAIL.** Typecheck, absent-build brand reproduction, build, and packaging-asset smoke pass, but the bounded suite has 1 failed test. Remaining requirement: reconcile the stale `tests/e29-assistant.test.ts` knowledge assertion with the approved GUI-first contract and rerun the bounded command to 0 failed/no stall.
- **M1 — PASS (scoped criteria).** Focused M1 file 9/9 green; no visible-CLI regression assertions pass; one-edit/one-undo and invalid-edit-no-change pass; `docs/m1-functional-core-gate.md` is present. Its own document remains BLOCKED pending a green global suite, which is still red.
- **M2 — PASS.** Typecheck is green; visual/shell/startup/brand focused tests pass; undefined-token, >=3:1 control-boundary, unified-row, semantic-viewport, dead-CSS and protected-splash criteria pass; `docs/m2-visual-foundation-gate.md` is present.
- **M4 — FAIL.** Build and packaging smoke pass, A1/A4/A5 compatibility evidence is present in Builder 1's M1 record and its compatibility tests passed in the bounded run, and bundle-warning disposition is recorded here; the bounded suite still has 1 failed test. Remaining requirement: make the bounded suite green. The M4 doc's separate desktop/narrow maker-flow smoke also remains unevidenced.

## Builder-claim mismatches
- `docs/m0-green-baseline-gate.md` says PASS at 76 files/1,000 tests and reports packaging timeout with no `release/win-unpacked`; current evidence is 78 files/1,022 tests with one failure and successful packaged output. Its PASS claim is unsupported.
- Builder counts 76/76, 76/76, and inherited 76/76 are stale; current is 78/1,022.
- `docs/m2-visual-foundation-gate.md` says BLOCKED on typecheck/build; both are now green and the focused criteria pass, so its old blocker is superseded.
- `docs/m4-weave-release-ready-gate.md` says A1/A4/A5 evidence is absent and packaging is outstanding; Builder 1's M1 record now includes that evidence and packaging produced `release/win-unpacked`. M4 remains blocked only by the red bounded suite (and its separate unrun maker-flow smoke).
