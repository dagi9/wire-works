# E15 gate — Precision, arranging, snaps, guides, transform commands

Status: **PASS.** Third phase of the design-freedom track. Scope was deliberately trimmed per the recorded plan (see `wire-works-design-freedom-e13-e18.md` and "Deferred" below).

## What shipped

### Snapping + guides
- `src/app/canvas/snap.ts` — `findSnap` (priority: endpoints → midpoints → arc centres → guides → grid), `collectSnapPoints` (endpoints/midpoints/arc centres incl. sampled arc midpoints), `nearestOnCurve` (sampled + golden-section refinement, reserved for the knife in E17).
- Canvas shows grid + major lines + axis lines, snap tolerance = 8 px converted to mm; snap indicator (green ring + cross); snap toggle via `Snap` button or `G`.
- **Guides**: `Guide V` / `Guide H` buttons arm placement; click places an infinite dashed guide; right-click a guide to delete it; `Escape` disarms placement; clear-all button. Guides participate in snapping.
- Pen, anchor-drag and handle-drag all honour snapping; pen readout shows `Δx Δy · length @ angle` while drawing; cursor readout shows snap kind.

### Commands (new, replayable)
- `curve.transform` — affine matrix `[a b c d tx ty]` applied to a set of curves, atomic. Arcs stay arcs under similarities (rotation / uniform scale / reflection / translation, including arc radius scaling and angle remapping); **non-uniform scale converts arcs to cubics automatically** (exact, no data loss). Deterministic ids.
- `curve.array` — `linear` (n copies at dx,dy) and `radial` (n copies rotated about a centre by step degrees); copies appended after the source curves; ids derived from seed (deterministic).
- `curve.offset` — line → parallel line; arc → concentric arc radius ±d (left-of-travel convention); cubics rejected with a clear error.
- `curve.fillet` — fillets two lines sharing an endpoint into line–arc–line; validates radius vs. arm lengths, collinearity, and shared endpoint.
- `curve.splitAtIntersections` — splits two curves at every mutual intersection (line×line, line×arc, arc×arc analytic; line×cubic, arc×cubic via sampling + bisection). Cubic–cubic is reported as unsupported rather than guessed.
- `curve.split` now also splits **arcs** (was: cubics/lines only) via `splitAtMany` (arcs split at exact angular fractions).
- CLI: `curve offset <id> <mm>`, `curve fillet <idA> <idB> <r>`, `curve splitat <idA> <idB>`.

### Arrange panel (inspector, visible when ≥1 curve selected)
- Move (dx/dy), Rotate (about selection centre), Scale (uniform, about centre), Flip H / Flip V.
- Align Left/HCent/Right/Top/VCent/Bottom, Distribute H/V (bbox-aware, deterministic) — implemented as a single atomic `curve.setSegments`.
- Array (linear dx/dy, radial °/copy), Offset (line/arc), Fillet (2 lines), Split ∩ (2 curves).
- All geometry rebuilt through the same command pipeline as everything else — undo, replay and export all see the result.

### Math modules
`src/geometry/affine.ts` (affine algebra, similarity detection, segment transform, arc→cubic), `src/geometry/intersect.ts` (analytic + sampled intersections, arc splitting), `src/geometry/fillet.ts`, `arcToCubics` / `splitAtMany` in `curveEdit.ts`.

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 30 passed (30), Tests 152 passed (152)  (was 26/107; +3 geometry/command/canvas files, +45 tests)
npm run build      -> ✓ built in 58.02s
```

New tests: `tests/e15-geometry.test.ts` (17 — affine, arc→cubic round-trip, intersections, splitting, fillet), `tests/e15-commands.test.tsx` (16 — transform/array/offset/fillet/splitAtIntersections incl. error paths and replay), `tests/e15-snap.test.ts` (9 — snap priority, guides, grid, arrange helpers), `tests/e15-canvas.test.tsx` (3 — pen snaps to endpoints, guide placement via canvas click, snap toggle). Fixed a stale e14 test whose expectation arcs were splittable (now they are).

Browser verification: Snap toggle, Guide V/H buttons render; selecting a curve shows the full Arrange panel (single-line dataset; Fillet/Split ∩ correctly disabled for ≤1 selection / non-line pairs). Zero console errors. (The live document was not mutated during verification; mutation paths are covered by the automated tests.)

## Deferred (explicit)

- **Boolean add/subtract/intersect** — there is no contour/path object in the document model; emitting hundreds of line segments would corrupt the editable model. Needs a contour primitive first; tracked in the plan file.
- Cubic offset (would need offset-curve fitting; the line/arc cases cover ring/cuff work).
- Fillet for line↔arc corners; fillet with auto-trim of non-touching lines.
- Cubic–cubic intersections (reported as unsupported instead of silently wrong).
- Arc split **at** t=0/1 boundary intersections is a no-op by design (endpoints are not interior split points).
- Live mirror mode; snap to curve-curve intersection points on the canvas (intersection queries are available in the split command only).
