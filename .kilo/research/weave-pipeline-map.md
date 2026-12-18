# Woven-shape pipeline map

**Research date:** 2026-12-17  
**Scope:** current source and tests only; no product code, tests, full suite, or build were changed or run.

## Executive verdict

The woven-shape engine is not missing its core mathematics. It already has a reusable outline bridge, canonical closed-contour validation, two physically motivated bundle modes, clearance/bend diagnostics, a recipe/override system, embedded editable sketches, stable strand identities, bench measurements, cut lists, assembly instructions, and a provider boundary.

The main reason a maker can get a messy woven shape is that there are **two materially different creation paths with different validation and different semantics**, while the primary discoverable menu leads to neither of them cleanly:

1. **Quick path:** Weave inspector → New weave → Woven shape → “the curves you drew.” It snapshots the raw selection, does not require one closed contour, does not canonicalize it, and does not retain sketch provenance.
2. **Canonical smart-object path:** Guide → Convert to Woven Object → `weave.convert`. It requires one simple closed contour, rejects gaps/branches/disconnected loops/self-intersections, canonicalizes traversal, and retains an editable embedded master sketch.

There is also a concrete preview/creation mismatch: the Weave inspector previews a shape with **plain** interlacement, but creates it from the panel's default **random seed 1234**, because the hidden seed state remains populated. The current UI oracle checks that a shape command is issued, but not that preview and creation use the same interlacement.

The best next engineering step is therefore not another solver rewrite. It is to **unify the entry points around one canonical shape-creation contract**, make preview and creation use the same recipe source, and expose the canonical conversion beside the fast inspector choice.

## 1. Current entry points

| Route | User surface | Underlying command | Outline source | Current semantics |
|---|---|---|---|---|
| Inspector: New weave → Woven shape | Weave panel | `weave.generate` | circle, rectangle, polygon, star, or selected curves | Legacy shape solver; outline is a snapshot. Selection is not canonicalized. |
| Guide: Convert to Woven Object | `helpContent.ts` action → `WeaveConvertDialog` | `weave.convert` | selected curves in the active top-level sketch | Shape semantics v2; canonical simple closed contour; embedded master sketch; selected curves are removed from the source sketch. |
| Command line | `weave technique=shape shape=…` / `weave generate …` | `weave.generate` | parametric circle, rectangle, polygon, or star only | Legacy shape solver; no selected-sketch conversion syntax. |
| Assistant | assistant `run_command` → command-line parser | same as command line | parametric only | Same limitations as the command line. |
| Create → Weave… | `WeaveDialog` | `weave.generate` | none | Creates a **flat woven panel**, not a woven shape. |
| Internal/document API | command dispatch | `weave.generate`, `weave.convert`, edit/rebuild commands | explicit outline or sketch/curve ids | Supports both legacy and smart-object shape semantics. |

### Important discoverability gap

`Create → Weave…` opens a flat-weave dialog (`src/app/App.tsx:632`, `src/app/dialogs/WeaveDialog.tsx:24-42`). The only current conversion UI is embedded in the Guide (`src/app/helpContent.ts:66-69`, `src/app/dialogs/ProjectDialogs.tsx:172-231`). The Weave inspector itself has a shape-from-selection choice, but that is the weaker path.

### Assistant limitation

The assistant exposes generic command execution (`src/ai/tools.ts:150-166`), and the parser accepts parametric shape generation (`src/app/commandLine.ts:1256-1430`). There is no command-line equivalent of `weave.convert`, so the assistant cannot currently convert the maker's selected sketch through the canonical path.

## 2. End-to-end pipeline

```text
Drawn / parametric geometry
  ├─ inspector selection ── outlineFromCurves(raw selection) ──────┐
  ├─ guide conversion ──── canonicalizeOutlineCurves ─────────────┤
  └─ CLI/parametric ────── circleOutline / outlineFromShape ──────┤
                                                                  ▼
                                              ShapeOutline + provenance
                                                                  │
interlacement source ── library pattern / random seed / draft ─────┤
                                                                  ▼
                                    WeaveRecipe { source, params, matrix }
                                                                  │
                                                                  ▼
                         shapeSemanticsVersion === 2 ? smart solver : legacy solver
                                                                  │
                             ┌────────────────────────────────────┴───────────────────┐
                             ▼                                                        ▼
                   solveShapeWeave                                      solveSmartShapeWeave
                   hoops / nested rings                               independent edited bases
                             │                                                        │
                             └──────────────────────┬─────────────────────────────────┘
                                                    ▼
                                  overrides + hand edits + placement + metrics
                                                    ▼
                                      WeaveObject / document / render / export
```

### Outline construction

- `outlineFromCurves` converts lines, arcs, and flattened cubics into `ShapeSegment`s and retains curve ids (`src/app/shapeOutline.ts:55-85`).
- `canonicalizeOutlineCurves` is the stronger bridge: it requires one connected component, one simple closed contour, deterministic curve order, a stable seam, and counter-clockwise winding (`src/app/shapeOutline.ts:478-576`). It also rejects duplicate ids, gaps, branches, zero-area contours, and self-intersections.
- `sampleOutline` samples curves within 0.02 mm, computes length, tangents, and outward normals (`src/features/weave/engine/geometry/outline.ts:65-166`).
- `outlinePathElements` preserves lines and arcs analytically, flattens cubics, and closes a final gap automatically (`src/features/weave/engine/geometry/outline.ts:272-355`). This automatic closure is useful for parametric shapes, but dangerous when a raw user selection is incomplete.
- Warps are non-destructive stacks of arc, bulge, wave, and twist operations (`src/geometry/sketchWarp.ts:8-160`).

### Interlacement

Rows are stations around the outline; columns are base wires. A library pattern, random seed, or weaving draft produces the matrix (`src/features/weave/engine/recipe.ts:319-335`). The built-in patterns are plain, 2/2 twill in either direction, 1/3 and 3/1 twills, basket, and 5-end satin (`src/features/weave/engine/patterns/library.ts:88-157`).

### Geometry solve

#### Legacy shape solver

`solveShapeWeave` (`src/features/weave/engine/geometry/shapeWeave.ts:166-440`) supports:

- **threading:** base wires are identical closed hoops stacked in Z. The weaving wire changes between inside and outside each hoop.
- **crossing:** base wires are nested rings offset outwards and upwards. The weaving wire spirals outward across them.

It computes stations by arc length, makes two-arc reverse transitions, applies contact offsets, and returns crossings, diagnostics, station pitch, stack height, outline length, and bundle width.

#### Smart shape solver

`shapeSemanticsVersion: 2` selects `solveSmartShapeWeave` (`src/features/weave/engine/recipe.ts:644-686`). It resolves fixed stations and final base paths before weaving, so independent edited bases and hand edits are respected when the weft is solved (`src/features/weave/engine/geometry/smartShapeWeave.ts:93-212`). It creates the weft as a Hermite-spline path through contact points rather than using only the legacy lane transitions.

#### Document rebuild

`weave.convert` creates embedded master-sketch contents and smart semantics v2 (`src/document/commands.ts:2573-2642`). On rebuild, embedded master curves are canonicalized, warps are applied, and independent base-wire sketches become `Path3D` values (`src/document/commands.ts:1415-1450`). Smart shape errors are fatal for v2 objects (`src/document/commands.ts:1453-1479`).

## 3. Why output can look messy

### High impact

#### A. The inspector's shape preview and the created object use different interlacements

- The panel's seed state defaults to `"1234"` (`src/app/panels/weavePanel.tsx:384-387`).
- Shape preview deliberately substitutes the plain pattern for every non-panel technique (`src/app/panels/weavePanel.tsx:421-430`).
- Creation chooses the draft, then the still-populated random seed, then the library pattern (`src/app/panels/weavePanel.tsx:458-464`).
- The document gives seed priority over pattern when it builds the recipe source (`src/document/commands.ts:1310-1317`).

Therefore a shape can be previewed as plain and created with seed 1234. The UI test only asserts `technique === 'shape'` and a non-empty outline; it does not assert preview/creation matrix parity (`tests/weave-v5-shape-ui.test.tsx:283-307`).

#### B. The quick selection path bypasses the canonical contour contract

`outlineForSource('selection')` calls `outlineFromCurves` directly (`src/app/panels/weavePanel.tsx:254-263`), and `newShapeOutline` supplies the selected curves without their owning sketch (`src/app/panels/weavePanel.tsx:410-419`). Consequences:

- selection order and curve direction determine the result;
- disconnected loops or branches are accepted;
- gaps are bridged when the outline path is closed;
- the outline has no `sketchId`, so “Follow the sketch” cannot re-read the source;
- the result is a legacy snapshot, not the canonical embedded smart object.

The Guide conversion path already has the correct validation and provenance behavior. The fast path and canonical path therefore produce different objects from the same-looking selection.

#### C. Entry points silently choose different default interlacements

- Inspector shape creation: effectively random seed 1234.
- CLI shape generation: plain unless another pattern or seed is requested (`src/app/commandLine.ts:1274-1387`).
- Guide conversion: the dialog defaults to `twill2` (`src/app/dialogs/ProjectDialogs.tsx:177-181`).

The same outline and wire sizes can therefore produce visibly different weave structures depending on route.

### Medium impact

#### D. Station spacing is an arc-length approximation

Legacy stations are spaced by `outline.lengthMm / enabled station count` (`src/features/weave/engine/geometry/shapeWeave.ts:189-196`). The `picks-too-close` diagnostic compares that pitch only with wire thickness (`src/features/weave/engine/geometry/shapeWeave.ts:200-207`). On tight bends or concave regions, nearby arc-length stations can still approach each other in Euclidean space. The existing test oracle checks clearance only for a circle (`tests/weave-v5-shape-weave.test.ts:225-238`).

#### E. Legacy and smart shapes have different station semantics

When a legacy station is switched off, the remaining weaving wires close up and divide the outline evenly (`src/features/weave/engine/geometry/shapeWeave.ts:189-196`). Smart v2 keeps fixed station positions and leaves the disabled station's gap in place (`src/features/weave/engine/geometry/smartShapeWeave.ts:118-141`). Both behaviors are tested separately, but a maker moving between creation routes can see the same edit produce a different layout.

#### F. Explicit pitch overrides can defeat safe defaults

The default stack pitch and nest step come from `requiredCentreDistance`, which is derived from wire diameter, clearance, and target bend radius (`src/features/weave/engine/geometry/clearance.ts:44-74`). Explicit values are still accepted; the solver then reports `rim-clearance`, `bend-impossible`, or `bend-tight` (`src/features/weave/engine/geometry/shapeWeave.ts:221-269`). Legacy objects retain the diagnostics even when geometrically invalid; smart v2 objects reject fatal errors during document rebuild.

#### G. Crossing-mode offsets are simple normal offsets

`offsetOutlinePoints` shifts every sampled point along its local normal (`src/features/weave/engine/geometry/outline.ts:199-211`). At concave regions this can fold or self-intersect. The solver warns when the resulting polyline intersects (`src/features/weave/engine/geometry/shapeWeave.ts:280-289`) but still returns the geometry.

#### H. Hand edits deliberately bypass bend guarantees

Loops, waves, replaced wire paths, and 3D moves/pulls are applied after the solve. The engine marks the strand as hand-shaped and reports informational diagnostics, but the physical bend rules no longer guarantee formability (`src/features/weave/engine/recipe.ts:556-598`, `src/features/weave/engine/geometry/strandEdit.ts:89-247`). The smart solver detects only a coarse worst-corner threshold above 100 degrees (`src/features/weave/engine/geometry/smartShapeWeave.ts:185-193`).

### Lower impact / UX

- The inspector's “the curves you drew” wording promises bent base wires but does not explain the one-closed-contour requirement or show that this path is not the editable smart-object conversion (`src/app/panels/weavePanel.tsx:948-978`).
- The command line has no `weave.convert`, so power users and the assistant cannot reach the canonical path.
- The `Create → Weave…` menu item creates a flat panel even though the desired operation is often “convert this drawing.”

## 4. Tuning controls

### Geometry and physics

| Control | Effect |
|---|---|
| Base wires / `endCount` | Number of hoops or rings and number of matrix columns. |
| Stations / `pickCount` | Number of weaving wires around the outline. |
| Base Ø / `baseWireMm` | Base wire thickness; affects contact offset, clearance, stack gap, and bend limits. |
| Weave Ø / `weaveWireMm` | Weaving wire thickness; affects contact offset, minimum gap, and bend radius. |
| Bend ×Ø / `bendFactor` | Target bend radius as a multiple of weaving-wire diameter. |
| Clearance / `clearanceMm` | Extra free gap between touching wires. |
| Tail / `tailMm` | Free weaving-wire tails. |
| Threading / crossing | Hoop-stack mode versus nested-ring mode. |
| Stack pitch | Vertical distance between hoops/rings. |
| Nest step | Outward distance between crossing-mode rings. |

Creation exposes the main shape fields in `src/app/panels/weavePanel.tsx:948-1010`; active-shape editing exposes them again at `src/app/panels/weavePanel.tsx:1475-1542`.

### Interlacement and local editing

- Pattern library, random seed, or drafting notation.
- Enable/disable stations; shift-click or drag paints a run (`src/app/panels/weavePanel.tsx:571-590`).
- Flip an interlacement cell in the drawdown (`src/app/panels/weavePanel.tsx:601-611`).
- Put a loop or wave into one base wire (`src/app/panels/weavePanel.tsx:614-641`).
- Replace one base wire with a drawn path (`src/app/panels/weavePanel.tsx:644-673`).
- Move or pull a whole strand in 3D as a replayable delta (`src/features/weave/engine/geometry/strandEdit.ts:89-124`).
- Move/rotate the whole woven object with a rigid placement transform.

### Smart-object editing

- `weave.convert` embeds a master contour and enables independent base sketches.
- `weave.setSketchWarp` applies arc/bulge/wave/twist warps to the master or a base sketch.
- `weave.createBaseSketch` captures one solved base as an editable sketch.
- `weave.resetBaseSketch` returns that base to the master outline.
- Editing an owned embedded sketch automatically rebuilds the weave (`src/document/commands.ts:1576-1592`).
- `followSketch` re-reads a linked legacy outline during parameter rebuilds (`src/document/commands.ts:1274-1279`, `src/document/commands.ts:2741-2764`).

## 5. Existing test oracles

### Strong geometric oracles

`tests/weave-v5-shape-weave.test.ts` provides the clearest numerical baseline:

- circle circumference within 125.5–125.7 mm and station pitch equals outline length / station count;
- hoops have equal lengths, stack height and bend factor are valid;
- crossings sit exactly one contact offset inside/outside the hoop;
- wefts do not approach a hoop closer than physical thickness;
- path corner angles stay below 1 degree for the tested circle;
- nested rings increase in radius and height by the requested step;
- ring crossings remain on the ring and one wire-thickness above/below it;
- disabled stations reduce the weaving-wire count and re-space legacy stations;
- `rim-clearance` and `picks-too-close` diagnostics fire;
- adjacent weaving wires remain physically separated on a circle;
- the numeric bend advice is itself re-solved and reaches the requested bend.

### Document and replay oracles

`tests/weave-v5-shape-document.test.ts` checks:

- recipe outline and solved strand persistence;
- station override persistence;
- byte-for-byte document serialization round trip;
- command-line shape generation, mode changes, and station edits;
- legacy shape creation defaults to a usable circle when no outline is supplied.

`tests/koko-m1-compatibility.test.tsx:206-330` checks canonical smart-object command replay, optional field persistence, embedded sketch deletion, and exclusion of embedded contents from normal exports and scene navigation.

### UI oracle

`tests/weave-v5-shape-ui.test.tsx:244-280` is a fixed eight-command sequence covering station painting, base-wire count, mode, and a drawdown flip. It is a good regression lock for command ordering, but it does not cover matrix parity between preview and creation or a selected-curves creation contract.

### Bench oracle

`tests/weave-v5-shape-bench.test.ts` checks outline length, station pitch, stack height, base pitch, the exact list of shape measurement kinds, heuristic confidence, cut-list counts and lengths, and mode-specific assembly instructions.

### Visual evidence

`tests/shape-weave-spike.test.ts:189-192` renders threaded and nested-ring geometry to PNG for manual inspection. It is evidence generation, not an automated visual oracle.

### Coverage gaps

- No oracle compares the shape preview matrix with the matrix of the created object.
- No oracle exercises the inspector's raw selected-curves path against canonical conversion.
- No oracle asserts rejection of gaps, multiple loops, branches, or self-intersections in every shape entry point.
- No oracle checks local station clearance on concave or high-curvature outlines.
- No oracle compares legacy and smart-v2 station behavior after the same disable operation.
- The shape spike is a visual snapshot workflow, not a pixel or topology regression.

## 6. Reusable capabilities

1. **Canonical contour contract** — `canonicalizeOutlineCurves` is ready to become the single validation/provenance boundary for every drawn-shape entry.
2. **Engine/app bridge** — `ShapeOutline` deliberately separates app curve data from the forkable engine geometry model.
3. **Two bundle modes** — threading and crossing cover two distinct physical constructions with the same interlacement vocabulary.
4. **Physical clearance model** — contact offset, minimum gap, target bend radius, and diagnostics are already centralized.
5. **Recipe plus override replay** — parameters remain parametric while station, cell, path, and strand edits survive rebuilds.
6. **Stable strand keys** — `base:<end>` and `weft:<station>` survive removals and station changes, so edits do not jump to another wire.
7. **Smart-object contents** — embedded master/base sketches, canonical seams, non-destructive warps, and automatic rebuild are implemented and compatibility-tested.
8. **Provider boundary** — the core document depends on `WeaveProvider`, not the solver directly, allowing the algorithm to move behind a fork boundary (`src/features/weave/provider.ts:75-93`).
9. **Bench outputs** — metrics, physical-test predictions, cut lists, and assembly instructions are derived from the solved geometry.
10. **Multi-surface command surface** — panel, dialog, command line, assistant, and document commands all converge on the same command model; the missing work is primarily contract unification.

## 7. Recommended sequence

### P0 — remove output surprises

1. Make one recipe source drive both preview and creation for woven shapes; explicitly show the effective pattern/seed in the shape UI.
2. Make one source-of-truth interlacement default across inspector, conversion dialog, CLI, and assistant.
3. Route selected-curves creation through canonical contour validation and preserve the owning sketch/provenance.

### P1 — unify semantics and discoverability

4. Choose one station model for all new shapes. If fixed stations are the smart-object contract, make legacy creation upgrade to it or label the difference explicitly.
5. Put “Convert selected curves to woven object” beside the Weave panel and/or make `Create → Weave…` offer Woven shape as a choice.
6. Add a command-line `weave convert` form so the assistant and power users can reach the canonical path.

### P2 — harden physical quality

7. Add local proximity checks between neighboring stations and between weaving wires around curved/concave outlines.
8. Make invalid explicit stack/nest values non-fatal only under an explicit “allow unphysical preview” mode.
9. Extend crossing-mode offset validation to reject folded rings or provide a robust offset implementation.
10. Replace the smart solver's coarse 100-degree corner check with radius/curvature checks tied to `bendFactor`.

### P3 — strengthen oracles

11. Add preview/create matrix parity.
12. Add cross-entry-point contract tests: same canonical selection produces the same outline, seam, winding, and interlacement.
13. Add concave/high-curvature geometry fixtures and local-clearance assertions.
14. Promote the PNG spike to a reviewed topology/metric snapshot suitable for regression.

## Bottom line

The solver is reusable and physically motivated; the messy-maker experience comes mainly from **route fragmentation and inconsistent contracts**. The canonical smart-object conversion is the strongest existing path and should become the common foundation for drawn geometry, while the inspector, CLI, assistant, and menus should adapt to it rather than each defining their own shape semantics.
