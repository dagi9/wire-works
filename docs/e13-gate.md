# E13 gate — Interactive canvas ground layer

Status: **PASS.** First phase of the design-freedom track (E13–E18, see `C:\Users\mahea\.opencode\plan\wire-works-design-freedom-e13-e18.md`).

## What shipped

1. **View transform** (`src/app/canvas/viewTransform.ts`) — pan/zoom in mm/degree world coordinates; screen↔world mapping; zoom-at-cursor (`zoomAt`), centre zoom, fit-to-bounds with padding, clamped scale (0.02–400 px/mm), "nice" mm grid step selection, visible-bounds computation.
2. **Hit testing** (`src/app/canvas/hitTest.ts`) — point-to-segment distance, nearest-curve picking within a pixel tolerance converted to mm, segment–rect intersection for marquee selection.
3. **Selection model** (`src/app/canvas/selection.ts`) — pure functions: click / shift-click toggle / marquee (additive or replace) / select-all / clear.
4. **Canvas state in store, not the document** — `tool`, `view`, `selectedCurveIds`, `canvasSize` live in the zustand store; the replayable command stream is untouched.
5. **Interactive SVG canvas** (`src/app/SketchView.tsx`) — mm grid + axes, wheel zoom at cursor (non-passive listener), Space/Pan tool drag, click and shift-click selection, rubber-band marquee, `Ctrl/Cmd+A` select all, `Esc` clear, `V`/`H` tool shortcuts, live cursor readout (`x, y mm · zoom % · grid mm`), zoom controls and Fit button, empty-state help, auto-fit on first curves.
6. **Unified selection** — sidebar tree buttons, canvas clicks and `Ctrl+A` all drive one `selectedCurveIds` array; inspector shows the count; 3D viewport highlight follows the primary selected curve.
7. Toolbar: `Select` (V) and `Pan` (H) tool buttons, `− / % / + / Fit` zoom controls; 2D/3D toggle unchanged.

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 25 passed (25), Tests 91 passed (91)  (was 24/72 before E13; +19 e13 tests)
npm run build      -> ✓ built in 66s (index bundle 956 kB / 283 kB gzip)
```

New tests: `tests/e13-canvas.test.tsx` (19 tests — view transform math, zoom-at-cursor stability, fit bounds, grid steps, hit testing, marquee intersection, selection reducer, React interaction tests: click select, shift-click multi-select, marquee drag, empty-click clear, wheel zoom, space-drag pan, keyboard shortcuts). Test setup gained a `PointerEvent` polyfill (`tests/setup.ts`) because jsdom lacks one.

Browser verification (production build served on http://127.1:4173/):

- Page loads with **zero console errors**; canvas renders mm grid + live curves (`grid-line`, `grid-axis`).
- Canvas readout shows `2021% · grid 2 mm`; toolbar shows Select / Pan / − / + / Fit / 2D / 3D.
- Clicking a curve in the canvas selects it (arc → line switch verified by stroke change `#ffd166`).
- Clicking empty canvas clears the selection (verified with separate pointerdown/pointerup dispatches — synthetic events dispatched in one synchronous block coalesce React state flushes and cannot be used to simulate clicks).
- Auto-fit framed the sketch on load; zoom-in percent and grid step update live.
- Earlier `npm test` warning (React `key` spread) fixed in `SketchView.tsx`.

## Boundary / not in scope

E13 is the *ground layer* only. Pen tool, node editing, snaps/guides, transform gizmos, shape ops, unified 2D↔3D, layers/clipboard are E14–E18. Selection is curve-granularity; sub-curve (anchor/segment) selection lands with the pen tool.

## Note on test environment

`tests/setup.ts` polyfills `window.PointerEvent` for jsdom; component tests use `@testing-library/react` `fireEvent.pointer*` which dispatch `PointerEvent` correctly. All existing tests remain green.
