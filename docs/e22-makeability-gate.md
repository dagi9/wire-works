# E22 gate — Makeability engine (design health)

Status: **PASS.** The check registry, the ten rules of the roadmap, the Design Health strip, the canvas markers and the always-on makeability numbers are shipped. The app runs in **advisory** mode: a rule that would block is shown as a warning that *would* block, so nothing stops the maker yet (E22-T9).

## What shipped

- **Check registry** (`src/domain/makeability.ts`): `Check`, `CheckFinding`, `CheckSeverity`, `CHECKS`, `CHECK_IDS`, `checkById`, `runMakeability(project, options)`, `makeabilityContext`, `summariseFindings`, `countWouldBlock`, `effectiveSeverity` and `findingRequiresPhysicalTest`. The engine is a pure function over the project; every finding carries `entityId`, `entityKind`, `severity`, `policySeverity`, `measure`, `expected`, `unit`, `confidence` and `note`.
- **The ten rules of roadmap appendix D** (`src/domain/checks.ts`): `minBendRadius`, `wireLengthShortfall`, `stoneClearance`, `beadHolePassability`, `resinCavityConfinement`, `componentCollision`, `symmetryMismatch`, `noSolderJointAccess`, `wrapFeasibility`, `pegBoardFeasibility`. A rule reports only when it is violated, and every rule documents its threshold in the source.
- **One rule added with the weave v2 work**: `weaveUnverified` — a woven panel is a prediction (band width, pick pitch, dive gap) until a test piece confirms it, so the panel stays Preview. It follows the same contract: it reports only when the panel has no accepted physical test result.
- **Reuse of the mechanics layer** (`src/domain/wireMechanics.ts`): the bend-radius rule calls `minimumBendRadiusPrediction` and `springbackFactorPrediction`, the wire-length rule calls `wireCutLengthPrediction`, and the wrap rule calls the new `wrapAllowanceMm`. No rule carries its own copy of the maths.
- **Policy** (E22-T4): `block` is reserved for physically impossible states (a bend the wire cannot take, a wire through a stone, a wire that cannot pass a bore, two components in the same space). Everything else is a `warn`. Heuristic workshop rules are labelled `Heuristic` and are marked as needing a physical test piece. `runMakeability` ships in `advisory` mode; `enforced` mode exists for later.
- **Design Health strip** (`src/app/DesignHealth.tsx`, `src/app/panels/designHealthPanel.tsx`): a permanent piece of sidebar chrome with the counts (*would block / warnings / info*), an expandable list and one click per finding that selects the offending entity through the store (UI state only — the document is never touched). It is registered in the panel registry, so `App.tsx` did not grow a new inline panel (invariant I13).
- **Canvas markers** (`src/app/SketchView.tsx`, `src/app/healthMarkers.ts`): the offending curve or component is drawn in the severity colour *on the entity itself* — no floating bubble. One marker per entity, with the most severe finding.
- **Always-on numbers** (`src/app/CurveInspector.tsx`, `src/app/ComponentInspector.tsx`): a curve always shows its centreline length, the effective wire Ø, the modelled bend radius, the required minimum bend radius for the temper in use and the wrap allowance; a component always shows its size, its hole and the clearance it needs. Every number carries its confidence label.
- **Shared polygon helpers** (`src/geometry/polygon.ts`): point-in-polygon, distance-to-outline, bounds, rectangle and ellipse polygons — one implementation for the canvas and the rules.
- **Stock length on a material batch** (`src/domain/material.ts`, `src/app/commandLine.ts`): `material … stock=5000` records the purchased wire length, which is what the wire-length rule compares against.
- **Golden project G04** (`tests/golden/stone-wrap.fixture.ts`): a stone held by a wrapped wire frame, with a bead, a resin bed and a wrap post. It is a *healthy* design, so the rule set has to stay silent about it.

## Scope completed

| Task | Status | Note |
|---|---|---|
| E22-T1 engine | done | `src/domain/makeability.ts` — registry, pure runner, severity policy |
| E22-T2 wire checks | done | `src/domain/checks.ts` — the nine rules of appendix D plus `pegBoardFeasibility` (and `weaveUnverified`, added with the weave v2 work) |
| E22-T3 reuse of the mechanics layer | done | bend radius, springback, cut length and wrap allowance come from `wireMechanics.ts` |
| E22-T4 policy | done | block / warn / info defaults, heuristic labelling, advisory mode |
| E22-T5 Design Health UI | done | `src/app/DesignHealth.tsx` + registered sidebar panel, click-to-select |
| E22-T6 canvas markers | done | severity colour on the offending curve or component |
| E22-T7 always-on numbers | done | curve inspector (5 numbers) and component inspector (size, hole, clearance) |
| E22-T8 tests | done | `tests/e22-makeability.test.ts` (49) + `tests/e22-makeability-ui.test.tsx` (12) + golden fixture G04 |
| E22-T9 gate + docs | done | this file, `docs/roadmap.md`, `README.md`, traceability REQ-075…079 |

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 40 passed (40)  Tests 319 passed (319)
                       (was 38/258; +2 E22 files, +61 E22 tests)
npx vite build     -> ✓ built in 51.71s
```

New tests:

- `tests/e22-makeability.test.ts` (49) — the registry (ids, severity defaults, scope, lookup); the engine (purity, determinism, ordering, the `only` filter, advisory vs enforced, severity mapping, counts, heuristic labelling, context); every one of the ten rules with a violating case, a passing case and its confidence label; the golden project (healthy, byte-identical replay, still healthy after reopen); the `material … stock=` command line.
- `tests/e22-makeability-ui.test.tsx` (12) — the Design Health strip (healthy state, counts, expand, click-to-select, panel registration); the canvas markers (curve, component, no findings, one marker per entity); the always-on numbers of a curve and of a component.

Browser verification on the running production build (`vite preview`, Chrome, zero console errors):

- the strip shows `3 findings · 3 would block · 3 warnings · 0 info` for a sketch with a 0.3 mm bend and a wire through a stone, and the list carries the rule, the measured value, the expected value and the confidence (`Unavailable · test piece`, `Exact`);
- clicking a finding selects the curve on the canvas (the curve turns yellow and the feature tree highlights it);
- the offending curve and the wire through the stone are drawn in the severity colour on the canvas;
- the curve inspector shows `Centreline 0.471 mm · Wire Ø 0.8 mm · Bend R 0.3 mm · Min bend R 2.4 mm (Unavailable) · Wrap allowance 15.08 mm (Heuristic)`.

## Defects found and fixed during the gate

- **A wire through a stone was not reported.** The first version measured the overlap as `wire radius − distance to the stone outline`, which is negative for a centreline deep inside the stone. The rule now measures the penetration depth (distance to the boundary plus the wire radius when the centreline is inside), so a wire that crosses a stone is reported with the real depth.
- **A frame drawn as line–arc–line–arc was reported as a row of joints.** The no-solder rule looked at every wire end. It now only considers *loose* ends — ends that no other curve of the same sketch continues — so a continuous frame is one wire and a real joint is still found.
- **A resin cavity containing a stone was reported as a collision.** A resin region is a volume, not a solid: it is meant to contain stones and beads. Resin no longer collides; it only triggers the cavity-confinement rule.
- **Two findings on the same sketch were indistinguishable.** The stone-clearance message now names the curve (`Earring · b31a_2: …`).
- **The strip was unreadable in the 230 px sidebar.** The finding rows were laid out as a two-column grid, so the message landed in the 10 px dot column and wrapped one word per line. The row is now a flex layout with a text column.

## Boundary

- The app **does not block**: a rule with a `block` severity is reported as a warning that *would* block. Enforcing is a policy switch (`runMakeability(project, { enforcement: 'enforced' })`), not a UI decision.
- No auto-fix: the engine reports, the maker decides.
- The checks are geometric and rule-based. Springback, springback-compensated forming and physical test results are not solved here; the bend rule *reports* the springback factor of the batch next to the finding.
- Relations (a stone that holds a wire) are E23; the rules will read them when they exist.
- The wrap allowance uses the workshop rule of 3–4 turns; it is labelled `Heuristic` and asks for a test piece.

## E22 exit criteria

- [x] A registry of rules evaluates the project and reports findings that point at the offending entity.
- [x] Every rule of roadmap appendix D exists, is documented and reports only when it is violated.
- [x] The bend, springback, cut-length and wrap maths comes from the shared mechanics layer.
- [x] `block` is reserved for physically impossible states; heuristic rules say so.
- [x] The Design Health strip is always visible and a click selects the offending entity.
- [x] A blocking finding is visible on the canvas without opening a panel.
- [x] The makeability numbers are visible for every selection, with confidence labels.
- [x] `npm run typecheck`, `npm test` and the production build are green.
- [x] A golden "stone + wrapped wire" project is healthy and replays byte-identically.
- [x] `docs/e22-makeability-gate.md` written; traceability rows REQ-075…079 added.

## Not included

- E23 relations between components and wire paths.
- E24 named wire sections (the cut list is still per strand).
- E25 smart jig v2 — the jig rules exist, the planner does not.
- Supplier catalogue import (the built-in catalogue of E21 is the only source).
- Blocking modals and automatic fixes.
