# E16 gate — Unified 2D↔3D

Status: **PASS.** Fourth phase of the design-freedom track.

## What shipped

- **3D click-select**: `Viewport3D` meshes dispatch `onSelectCurve(id, additive)` into the same zustand selection store as the 2D canvas — click selects, Shift-click toggles, clicking empty space (`onPointerMissed`) clears. Selected tubes render amber (`#ffd166`) and unselected ones dim to 35% opacity when a selection exists, so selection state is identical in 2D and 3D.
- **View presets**: `src/app/viewPresets.ts` — `Iso`, `Front` (straight at the XY work plane), `Left` (iso from the other side). Each preset carries an explicit camera up-vector `[0,1,0]`, so no degenerate edge-on frame. (First attempt included Side/Top presets; both were useless/black for a flat z=0 document — replaced per browser evidence.)
- **Construction-plane badge**: `XY plane · z = 0 mm` overlay in the 3D viewport corner; the XY grid helper sits at z = −0.01 so tubes never z-fight the grid.
- **Make strand from selection**: `src/app/makeStrand.ts` — copies the selected curves into a fresh sketch (`curve.add` per curve, new deterministic ids) and wraps it with `strand.add`, leaving the source sketch untouched. Button in the inspector, enabled when ≥1 curve is selected.
- **Per-curve wire diameter in 3D**: tube radius comes from `curve.wireDiameterMm ?? document default` via `tubeSpecForCurve` (E14 bridge), so mixed-diameter wires render at true relative thickness.

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 31 passed (31), Tests 155 passed (155)   (was 30/152; +tests/e16-unified.test.tsx)
npm run build      -> ✓ built in 1m 21s
```

New tests: `tests/e16-unified.test.tsx` (3 — preset camera positions/up-vectors; make-strand copies both a line and an arc into a new sketch + strand with fresh ids, source untouched; empty selection rejected).

Browser verification on the running production build (`http://127.0.0.1:4173/`, fresh asset hash `index-oOxgaHd2.js`): 3D mode shows one WebGL canvas, preset buttons Iso/Front/Left render, screenshot shows the live Earring sketch as cyan tubes on the construction grid with the `XY plane · z = 0 mm` badge; **zero console errors**. Read-only check — the live document was not mutated (mutation paths are covered by the automated tests).

## Deferred (explicit)

- True construction planes (sketches on arbitrary planes) — the document model is single-plane XY; a plane parameter is a schema change, revisit post-E18.
- 3D direct manipulation (dragging anchors in 3D) — 2D canvas remains the authoring surface; 3D is inspect/select only for now.
