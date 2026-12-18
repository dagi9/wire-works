# Researcher 1 — audit of the M5 "weave from the drawing" fill mode

Date: 2026-12-18. Tree state: final M5 tree before the F1–F4 fix wave.
Method: the first audit attempt (general agent) died from context exhaustion after reading too much
of the repo; it was replaced by a lean, tightly scoped audit (explore agent) against the current
files. The audit was read-only: no test suites, no edits, no git commands.
Gate context: Tracker 1's independent gate was PASS on the same tree
(`.kilo/plans/tracker-1-weave-shape-gate.md`).

## Verdict per area

| Area | Verdict |
| --- | --- |
| A. Fill geometry vs contract §4.3 | **NO — two clauses not met** (clearance on sloped/curved outlines; concave-grid integrity) |
| B. Legacy behaviour + `weave.convert` validation | **YES** (recipe-level compatibility confirmed; one LOW issue on duplicate curve ids) |
| C. Requested pattern honoured and recorded | **YES — no defect found** |
| D. Preview/creation parity + 2D canvas | **YES — no parity defect found** (inherits the concave-count issue) |
| E. Test quality | **MOSTLY MEANINGFUL, with blind spots** |
| F. Remaining edge cases / performance | **MULTIPLE** (see findings) |

## Findings

### F1 — HIGH — half-diameter clearance not enforced on sloped or curved outlines
`src/features/weave/engine/geometry/shapeFillWeave.ts:105-178` (esp. `:117-130`, `:141-143`).
Endpoints are moved inward by the radius along the wire axis, but sampled points in between are
accepted merely because they are *inside* the polygon — there is no `distance >= radius` test. On a
diagonal or arc boundary a wire's **surface** can cross the outline, breaking the promise "no wire
pokes outside the drawn shape". The existing `boundaryDistance` helper (`:45-50`) was not used.
**Ruling:** every centreline point must be ≥ the wire radius from the boundary; trim inward from both
ends until the clearance holds. Must hold for rectangles, diagonals and arc-based shapes.

### F2 — MEDIUM — concave shapes break the grid (truncation, shifted indices, missing crossings)
`shapeFillWeave.ts:325-329` (base wires truncated to their longest interval) vs `:338-355` (warning
only for weaving passes); skipped segments break the exact count and shift interlacement indices
(`:274-275,325-355,371-407`); "one crossing per base-wire × weaving-wire" is therefore not
guaranteed (`:371-407`); object/panel counts can disagree with the derived counts
(`src/features/weave/coreProvider.ts:91-92`, `src/app/panels/weavePanel.tsx:1241-1243`).
**Ruling (honest v1 limit):** a fill is only offered when the grid is realisable. If any base wire or
weaving pass would split into more than one interior interval, the engine emits an ERROR diagnostic
("This shape cannot be filled with straight base wires yet — use Wrap the outline") and produces no
strands — the conversion is rejected instead of yielding a half-woven or mis-indexed piece. The
crossing matrix stays indexed by the original grid indices. Multi-interval (notch-following) base
wires are deferred to a follow-up round.

### F3 — MEDIUM — performance risk on large/arc outlines
`shapeFillWeave.ts:45-50,133-143,319-355`; arc sampling `src/features/weave/engine/geometry/outline.ts:93-113`.
Up to 4,000 samples per wire, each scanning every polygon edge plus a point-in-polygon test ⇒
roughly O((baseCount + passCount) × samples × outlinePoints).
**Ruling:** cap the per-wire sampling, avoid a full-polygon scan per sample, and add a performance
regression test (≥ 200 sampled outline points, ~40 base wires, ~40 passes, generous bound) so the
bounded suite stays deterministic.

### F4 — LOW — `weave.convert` silently collapses duplicate curve ids
`src/document/commands.ts:2591-2594`; the canonicalizer itself rejects duplicates
(`src/app/shapeOutline.ts:494-497`).
**Ruling:** reject a duplicate entry in `command.curveIds` with a clear error.

### Test-quality gaps (F5 — LOW/MEDIUM)
`tests/koko-weave-engine-fill.test.ts`: containment is only asserted for an axis-aligned rectangle
(`:96-140`); the default-spacing formula `max(baseWireMm + clearanceMm, 2)` is not asserted
(`:79-94`); the too-small-shape test does not assert command rejection (`:152-169`); the concave test
does not assert the trimming behaviour it claims (`:171-177`); no panel/2D parity test exists here.
**Ruling:** add diagonal/arc clearance, default-spacing, command-rejection and (new) not-fillable
tests.

## Areas confirmed clean
- Pattern handling: `shapeWeaveFactory.ts:7-24` defaults only when omitted and records the source;
  `commands.ts:2533-2537,2650-2654` pass `command.pattern`; the panel preview passes the selected
  pattern (`weavePanel.tsx:498-510`).
- Preview/creation parity: same factory, layout, pattern, outline, diameters, clearance and spacing
  path (`weavePanel.tsx:468-510,608-656`); fill hides the base/station inputs and shows counts
  (`:1132-1137,1241-1243`); inline errors are wired (`:546-550,1251-1253`).
- 2D canvas draws base **and** weaving strands plus the dashed boundary and suppresses stations in
  fill mode (`src/app/SketchView.tsx:1134-1185,1199-1200`).
- Legacy compatibility: absent `layout` ⇒ outline (`recipe.ts:642-670`), with an equivalence test
  (`tests/koko-weave-engine-fill.test.ts:307-324`); `weave.convert` still validates top-level
  sketch, foreign curves, canonical closed contour, attached strands, relations and the embedded
  master sketch (`commands.ts:2584-2626`).
- Empty selection is correctly rejected (`weavePanel.tsx:432-450`, `shapeOutline.ts:493`).

## Follow-up (out of scope for M5)
- Notch-following (multi-interval) base wires so concave shapes can be filled — the real v2 of F2.
- Analytic interval/offset clipping or a spatial index if the F3 cap proves insufficient.
- `weave.convert` defaulting an omitted `layout` to `fill` is intentional for NEW commands
  (`commands.ts:2521,2643`); saved projects store recipes, so legacy files are unaffected.
