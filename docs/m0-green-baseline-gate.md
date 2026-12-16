# M0 green baseline gate — PASS

Status: **PASS.** Tracker 1's final independent verification recorded `npm run typecheck` PASS with zero diagnostics and the bounded full suite PASS: 78/78 files, 1,027/1,027 tests, 0 failed, 0 skipped, 408.51 s, with no collection stall, worker stall, or test timeout. The reproducible brand assets, production build, and desktop packaging evidence remain green.

## What shipped

- Reproducible packaging-icon generation through `npm run assets:brand`; `prebuild` and `prepack` invoke the same producer, so `npm run build` and package preparation cannot silently omit the assets.
- A PNG-backed seven-frame `build/icon.ico` (16, 24, 32, 48, 64, 128, 256 px) and a 512 × 512 `build/icon.png`, generated without modifying the protected source logos.
- The six stale GUI tests now assert the current no-CLI contract: Weave and Ring forms submit typed commands; current `New project…` labels are used; one Ring generation produces one `product.generate` and one undo; a negative test proves that no command dock, Ctrl+K focus path, or ordinary-UI command syntax exists; and the shell test asserts the three-row workspace contract without `--shell-commandbar-h`.
- Deterministic timing repairs: the shape-weave clearance test retains a meaningful clearance assertion without the former 600 × 600 quadratic scan, and the Guide interaction remains below the 5 s per-test limit without timeout inflation.
- The approved canvas/selection token alignment in `src/app/SketchView.tsx` uses `var(--color-canvas)` and `var(--color-selection)`.

## What deliberately did not change

- The protected source logos `public/brand/koko-main-logo.png` and `public/brand/koko-mark.png` were not edited.
- Product, installer, package, and app identity were not changed.
- No schema, IPC channel, storage key, or file-compatibility contract was changed.
- No production timeout was raised and no test was skipped or deleted to obtain the green result.
- Builder 2-owned visual/shell files were not edited by Builder 1.

## Scope completed

| ID | Work | Status | Note |
|---|---|---|---|
| M0-A | Reproducible brand assets | DONE | `assets:brand` regenerates `build/icon.ico` and `build/icon.png`; `prebuild` and `prepack` invoke it. |
| M0-B | Six stale GUI tests repaired | DONE | Tests now cover the current GUI/no-CLI contract, including one-command/one-undo and a negative command-dock assertion. |
| M0-C | Shape-weave timing made deterministic | DONE | Spatial clearance is still asserted; the 600 × 600 pairwise sample cost is removed. |
| M0-D | Guide timing made deterministic | DONE | Real interaction remains covered and runs below 5 s; no timeout inflation. |
| M0-E | Approved canvas/selection tokens applied | DONE | `src/app/SketchView.tsx` uses semantic canvas and selection colors. |
| M0-F | Full baseline gates | PASS | Typecheck, focused tests, build, brand generation, desktop packaging, and the final bounded full suite are green. |

## Evidence

```text
npm run assets:brand
  -> PASS; generated build/icon.png and build/icon.ico from public/brand/koko-mark.png.

npx vitest run tests/koko-brand.test.ts tests/koko-weave-ui.test.tsx tests/koko-workspace-ui.test.tsx tests/koko-shell-layout.test.ts tests/weave-v5-shape-weave.test.ts tests/e19-guide.test.tsx --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> PASS; 6/6 files, 41/41 tests; 29.20 s.
  -> Hot-test headroom: shape-weave clearance 224 ms; Guide quick-start 426 ms.

npm run typecheck
  -> PASS; exit 0, zero diagnostics.

npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000
  -> Tracker 1 final independent run: PASS; 78/78 files collected, 1,027/1,027 tests, 1,027 passed, 0 failed, 0 skipped; 408.51 s.
  -> No collection stall, worker stall or timeout.
  -> Builder 1 post-fix focused run: `npx vitest run tests/e29-assistant.test.ts tests/koko-m1-functional-core.test.tsx tests/e14-pen.test.tsx --maxWorkers=2 --reporter=verbose --testTimeout=5000` -> PASS; 3/3 files, 60/60 tests, 0 failed, 0 skipped; 17.78 s.

npm run build
  -> Tracker 1 independent stable-tree run: PASS; exit 0; 1,812 modules transformed; Vite built in 56.83 s.
  -> Main JS 1,564.56 kB raw / 459.68 kB gzip; Viewport3D JS 982.94 kB raw / 262.50 kB gzip.
  -> Known warning retained: Vite chunks larger than 500 kB after minification. No new warning category.

npm run desktop:pack
  -> Tracker 1 independent stable-tree run: PASS; completed within the 25-minute cutoff and produced `release/win-unpacked` with `koko wire works.exe` present.
  -> Packaging note: no code-signing certificate was configured, so signing was skipped.
```

Protected/generate asset hashes after regeneration:

```text
public/brand/koko-main-logo.png  DC546901B5DA72A6679B13A6A9312ED57F469418CD82DA2E83CEE964473789C2
public/brand/koko-mark.png        4322B5027FDC6C96AFD0328B41DE028B66B68590F388EB73EB48A8A308E275B7
build/icon.png                    CC2A87363AEF3DB9FB851FED93212E97949609DB69C4D7CE355181A2DD2A9D72
build/icon.ico                    04AF1DA412E0FEC177CDF674055EF4D19B2D23800CD1969C3C75E3B998500702
```

The two protected source hashes match the hash-pinned test contract. `tests/koko-brand.test.ts` also verified the ICO PNG signature, all seven frame sizes, and the 512 × 512 PNG dimensions.

## Tests added or changed

- `tests/koko-brand.test.ts` — retained the protected logo hashes and asserted the regenerated multi-size ICO and 512 × 512 PNG.
- `tests/koko-weave-ui.test.tsx` — Weave creation now fills and submits the configuration form and asserts the typed `weave.generate` command plus destination tab.
- `tests/koko-workspace-ui.test.tsx` — current File labels, focused Ring form, one `product.generate`/one undo, and a negative no-command-dock/no-Ctrl+K/no-visible-syntax test.
- `tests/koko-shell-layout.test.ts` — workspace containing block, inset assistant overlay, three shell rows, no `--shell-commandbar-h`, and narrow drawer bounds.
- `tests/weave-v5-shape-weave.test.ts` — clearance assertion retained with bounded spatial sampling instead of the 600 × 600 pairwise scan.
- `tests/e19-guide.test.tsx` — the quick-start interaction remains a real mutation-free guide action with deterministic cleanup and no timeout increase.

## Defects found and fixed

- Missing packaging assets: restored through the reproducible `assets:brand` producer and wired it into `prebuild`/`prepack`.
- Six stale CLI-era assertions: repaired to the approved current GUI contract.
- Shape-weave test performance risk: removed quadratic sampling while retaining a meaningful clearance check.
- Guide test timing risk: retained real interaction coverage with comfortable headroom below 5 s.
- Canvas/selection color drift: applied the PM-approved semantic-token patch in `src/app/SketchView.tsx`.
- Stale e29 split assertion: re-specified the CLI sample coverage for the current `curve split <curveId> [t]` contract, separated GUI-first knowledge coverage from internal command-reference coverage, and added assistant/GUI tests for the default, explicit and invalid positions.

## Deviations from the plan

- The full-suite gate uses the bounded command `npx vitest run --maxWorkers=2 --reporter=verbose --testTimeout=5000` rather than unbounded `npm test`, because the inherited unbounded run can stall during e29 collection. Tracker 1's final independent bounded run covered 78 files and 1,027 tests with 0 failures and 0 skipped tests in 408.51 s.
- The earlier 15-minute packaging-timeout claim is superseded. `npm run desktop:pack` completed in Tracker 1's independent run and produced `release/win-unpacked`.
- Builder 1 did not rerun the bounded full suite or production build after the focused fix; Tracker 1 owns the final independent verification recorded above.
- The existing Vite >500 kB chunk warning remains a recorded baseline risk; this milestone did not add bundle reduction work.

## Exit criteria

- [x] PNG-backed ICO contains 16/24/32/48/64/128/256 frames and `build/icon.png` is 512 × 512.
- [x] Brand generation is reproducible and is invoked by `prebuild` and `prepack`.
- [x] Protected source logo PNGs remain hash-identical.
- [x] Six stale tests assert the current no-CLI GUI contract.
- [x] Shape-weave clearance remains meaningfully asserted without the quadratic test cost.
- [x] Guide interaction has real headroom below the unchanged 5 s test timeout.
- [x] `npm run typecheck` exits 0 with zero diagnostics.
- [x] Tracker 1 records the final bounded full-suite pass: 78/78 files, 1,027/1,027 tests, 0 failed, 0 skipped, 408.51 s, with no stall or timeout.
- [x] `npm run build` exits 0 and emits production output.
- [x] `npm run desktop:pack` completes and produces `release/win-unpacked`.
- [x] No schema, IPC, storage-key, app-identity, or file-compatibility change.
