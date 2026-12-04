# E18 gate — Illustrator-grade polish: clipboard, shortcuts, visibility, adaptive sampling

Status: **PASS.** Sixth and final phase of the design-freedom track.

## What shipped

### Internal clipboard (JSON payload, replayable)
- `Ctrl+C` / `Ctrl+X` copy/cut the selection to an in-memory clipboard of full curve payloads (kind, closed, segment, per-curve wire diameter).
- `Ctrl+V` pastes into the active sketch with a **+2 mm offset**; each successive paste steps a further +2 mm (offset is 2 × (pasteCount + 1), reset on the next copy).
- `Ctrl+D` duplicates the selection in place (+2 mm) without touching the clipboard.
- Paste emits **one** `curves.paste` command (atomic undo) with deterministic ids `${idSeed}_${i}`; the new ids are selected after pasting. `Ctrl+X` = copy + one `curve.remove` per curve.
- Undo/redo wired from the canvas: `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`.

### Per-curve visibility
- `SketchCurveRecord.visible?: boolean` (default visible). New command `curve.setVisible` — hides a curve from the canvas, 3D viewport, hit-testing, snapping, marquee and `projectCurves` (via `{ includeHidden }` option) while keeping it in the document; sidebar shows a Hide/Show toggle per curve and dims hidden rows.

### Keyboard shortcut sheet
- `?` (or the `?` toolbar button) toggles a modal listing every shortcut: V/H/P/K/R/E/N/S, G, Space, wheel, Ctrl+A/C/X/V/D/Z/Y, Delete, Enter/Esc. Esc or click-outside closes. Pure UI; nothing in the document changes.

### Adaptive sampling guard
- Cubic flattening is now adaptive: recursive de Casteljau subdivision with a 0.05 mm chordal-error tolerance, budget-capped at **257 points per curve** (`MAX_SAMPLE_POINTS`). A near-straight cubic now renders with ≤ a few samples instead of a flat 96; adversarial wiggle is capped instead of ballooning. Arc sampling is also capped at 257 points.
- Hidden curves are excluded before sampling, so hiding heavy sketches reduces render work too.

### Performance note (measured on this machine, jsdom-free path not applicable for DOM; timings via test runner)
- `cubicSampleCount` keeps a 1 000 mm S-curve cubic under the 257-point budget; test asserts the bound. Full suite (35 files / 199 tests) completes in ~60 s; production build in ~51 s. SVG node counts scale linearly with curve count at ≤ 257 nodes per curve — no pathological blow-ups found in 28 curves / earring fixture. If the canvas ever needs thousands of cubics, the next step is OffscreenCanvas or loose-threshold culling, not committed yet.

### Layers / locking
- Per the track scope, layers/locking and groups remain out of scope (documented in the plan); the tree selection + visibility flag covers the jewellery workflow.

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 35 passed (35)  Tests 199 passed (199)   (was 34/187; +1 file, +12 tests)
npm run build      -> ✓ built in 51.19s
```

New tests: `tests/e18-polish.test.tsx` (12 — curves.paste translation/determinism/wireDiameter carry-over/replay, empty-payload rejection, curve.setVisible + includeHidden projection filter, adaptive cubic sampling bounds incl. adversarial cubic, store clipboard flow copy/cut/paste/duplicate with escalating offset, keyboard Ctrl+C→Ctrl+V through the real window handler).

Browser verification on the running production build: `?` opens the shortcut sheet (screenshot verified), Hide buttons appear for every sidebar curve, zero console errors. Non-mutating checks only — the live document was not edited (mutation paths are covered by the automated tests).

## Deferred (explicit)

- Layers, lock/unlock, groups (needs a container object type — post-E18 design note).
- Paste-in-place across sketches is same-sketch only; cross-sketch paste keeps the same coordinates.
- System-clipboard interop (OS-level copy/paste of SVG) is out; the clipboard is app-internal JSON.
- WebGL/SVG culling beyond the 257-point cap for very large sketches — revisit with real boards, not synthetic ones.
