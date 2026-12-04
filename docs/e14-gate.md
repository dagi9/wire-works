# E14 gate — Pen tool & direct node editing

Status: **PASS.** Second phase of the design-freedom track.

## What shipped

### Pen tool (`P`, or toolbar "Pen")
- Click to place a corner anchor; click-drag places a smooth anchor with mirrored Bézier handles; **Alt** breaks the mirror.
- Segments commit as real document commands (`curve.add`) — every stroke is replayable and undoable like any other command.
- Click the first anchor to close the path; `Escape`/`Enter` ends the chain; consecutive cubics share endpoints exactly.
- Live dashed preview of the pending segment, anchor dots, handle dots and dashed handle bars; readout bar shows pen hint and cursor mm position.
- Pen auto-creates a sketch ("Pen sketch") if none is active.

### Node editing (Select tool)
- With one curve selected: anchors render as squares, Bézier handles as circles with dashed links.
- Drag anchors: moves the shared endpoint on **all curves sharing that point** in the sketch (neighbours keep tangency) — applied as one atomic `curve.setSegments`.
- Drag handles: reshapes the cubic; the partner handle on the *neighbouring* curve across the shared anchor is mirrored (keeps C1 continuity) unless Alt is held (break tangent).
- Numeric editing in the inspector (`CurveInspector`): every endpoint/control point (and arc centre/radius/angles) as exact mm fields — commit on blur/Enter.
- `Split @ mid` splits a line/cubic into two curves; `Delete curve` removes it; both go through undoable commands.
- **Per-curve wire diameter**: each curve can override the project `wireDiameter` parameter (inspector dropdown, `curve.setWireDiameter`), used by the 3D tube preview. STL/prediction paths keep the parameter until E16 wires this through.

### Commands and parser
- New replayable commands: `curve.setSegments`, `curve.split` (line/cubic, t∈(0,1)), `curve.remove`, `curve.setWireDiameter`.
- New CLI forms: `curve split <id> [t]`, `curve delete <id>`, `curve wire <id> <mm|off>`.
- `SketchCurveRecord.wireDiameterMm?` added; replay/serialization unaffected (optional field).

### Editing math (`src/geometry/curveEdit.ts`)
- `segmentFromAnchors` (line vs cubic), `splitSegment` (de Casteljau for cubics, lerp for lines, arcs rejected), `moveAnchor` (endpoint + own handles), `mirrorHandle`, `handleOf`/`setHandle`, `segmentEndpoints`, `pointsClose`.

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 26 passed (26), Tests 107 passed (107)  (was 25/91; +16 e14 tests)
npm run build      -> ✓ built in 57.41s
```

New tests: `tests/e14-pen.test.tsx` (16 tests): segment construction, de Casteljau split, invalid-t/arc rejection, anchor/handle moves, mirror math, command replay (setSegments/split/remove/setWireDiameter incl. kind-mismatch rejection and set/clear semantics), serialization round-trip, pen drawing (two-click line, drag-placed smooth cubic), Escape cancellation, anchor dragging via pointer events, and the new CLI grammar. Test seam fix: `tests/setup.ts` now polyfills `window.PointerEvent` for jsdom.

Browser verification (production build on http://127.1:4173/):

- Pen places anchors and commits line + cubic segments; committed curves appear in the tree and render in 2D canvas and 3D tube view.
- Node dragging commits a single replayed `curve.setSegments` (verified live: anchor drags recorded 2026-12-04 07:04).
- Zero console errors.
- **Note:** synthetic pointer events dispatched in one synchronous JS block coalesce React state flushes (pointerup handler sees pre-pointerdown state). Real input is unaffected (each real event is its own task); tests wrap events in RTL `fireEvent` which flushes per event.

## Not in scope (next phases)

- Arc endpoint dragging (arcs show angles in the inspector only).
- Joining/breaking chained segments, knife tool, per-curve wire diameter in STL/CSV exports (E16/E17).
- Snaps/guides during drawing (E15), boolean ops and offset/fillet (E15, trimmed scope).

## Known caveats

- Testing the pen in the browser injects real curves into the live document — synthetic tests must use isolated documents, and manual browser checks should avoid driving the user's open session. (One pen stroke from E14 verification, `crv_…3a216a`, is present in the current Earring sketch; user can delete it via inspector → Delete curve.)
