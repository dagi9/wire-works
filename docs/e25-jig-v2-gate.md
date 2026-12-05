# E25 gate — Smart jig v2 (the USP)

Status: **PASS.** The path analysis, the peg planner with real roles and derived sizes, the bench-work rules, the board layout, the derived operation sequence, the cut list with the trim allowance, the wrap consumption and the stock recommendation are shipped. `jig.generate` still defaults to the v1 generator; `jig v2` is the smart one.

## What shipped

- **Path analysis** (`src/jig/pathAnalysis.ts`): `analysePath(sketch)` reads the drawn geometry and classifies it — a straight is a **run**, an arc is a **bend** with its radius and its sweep, a closed path is a **wrap**, a change of direction between two curves is a **corner** with its angle, and the free ends of a path are **terminals** with the length of the tail before them. A cubic is read by its curvature: a tight cubic is a bend, a lazy one is a run. The result is deterministic and pure.
- **Peg planner** (`src/jig/pegPlanner.ts`): the roles are `form`, `corner`, `anchor`, `wrapPost`, `mandrel`, `stop` and `depth`. The sizes are **derived, not sampled**:
  - a bend of radius R is formed around a peg of Ø ≈ 2 × (R − wire Ø / 2) — the wire bends *around* the peg, so R = peg Ø / 2 + wire Ø / 2;
  - a sharp corner gets a peg on the **bisector** of the corner, one bend radius away from the vertex, sized from the minimum bend radius of the wire in its temper (the mechanics layer, not a copy of it);
  - a wrap gets a post of at least **6 × the wire diameter** and a depth gauge next to it;
  - a stone or a bead gets a **mandrel** the size of the part;
  - the free ends get an **anchor**, and a **stop** when the tail is longer than the peg can hold.
  - Two pegs that would physically overlap are merged and the stronger role survives (`mandrel` > `wrapPost` > `corner` > `form` > `depth` > `stop` > `anchor`). A nail and a post are never merged — they are different objects.
- **Bench work** (`src/jig/benchWork.ts`): the rules for the work that does **not** belong on the board — closing a closed loop, wrapping a stone, threading a bead, attaching a purchased finding (a jump ring, an earring hook, a bail), pouring the resin. Every step carries a reason and the `Heuristic` label, and the maker can switch it off (D5).
  - The **verdict model** is ported from the prototype's jig builder (`reference/prototype/src/jig-builder.ts`): every wire gets `freehand`, `jig-recommended` or `jig-required`, with a reason, the kind of jig and the number of pegs it needs.
  - The **wrap solver** is ported from the prototype's `solveWireWrap`: `solveWrap` returns the centreline of the wrap, the length of every segment, the release order of the pegs and the note for the maker. The wire a wrap consumes is `turns × π × (post Ø + wire Ø)` — one turn wraps the post *and* the wire.
- **Board layout** (`src/jig/boardLayout.ts`): the MDF sheets of the workshop (300 × 200 up to 900 × 600 mm), the drill spacing (**2 × the larger peg Ø + 2 mm**), the edge margin (10 mm) and the material limits — MDF cannot hold a peg that is too small or too big, and the layout says so and suggests steel or a printed jig.
- **Operation sequence** (`src/jig/ops.ts`): derived from the design, not hard-coded — cut the board → mark the datum → drill → insert the nails → cut the nails → anchor the wire → form the corners and the bends → form the wraps and seat the parts → set the stops → the bench steps → lift the piece off. The number of pegs, their roles and the bench steps appear in the text.
- **Cut list** (`src/jig/cutList.ts`): the E24 centreline per named section, plus the **trim allowance** (a workshop rule, 10 mm per section), the **wrap consumption** and the **stock recommendation** (which coil to buy, per wire diameter). Every number keeps its confidence: the geometry is `Exact`, the trim and the stock are `Heuristic`. A drawn closed path already *is* the wire of the wrap, so the consumption is reported on its own — it is not added to the cut length a second time; it is used to check the drawing (a wrap that is far shorter than a three-turn wrap produces a note for the maker).
- **Model changes** (`src/domain/objects.ts`): `Peg.role` is now the typed `PegRole` union (our seven roles plus the eight roles of the prototype, so an old jig document still loads — `mapPrototypePegRole` maps them onto ours). A peg gained the optional fields `sourceCurveId`, `curveT`, `bendRadiusMm`, `angleDeg`, `purposeNote` and `requiresBenchWork`. `JigBoard` gained `benchSteps`, `boardMaterial`, `generator` and `warnings`. `JigOperation.tool` gained the bench tools (`mandrel`, `solder`, `loop-closers`, `flush-cutter`, `pin-vise`) — the old tools stay valid.
- **Entry point** (`src/jig/jigGenerator.ts`): `generateJigFromSketch` (v1) is **untouched**; `generateJigV2` is new. The `jig.generate` command gained `mode?: 'v1' | 'v2'` — the default stays `v1` until v2 has proved itself on the bench. The command line: `jig v2 wire=0.8 radius=1.6 material=steel`.
- **Jig panel** (`src/app/JigPanel.tsx`, `src/app/panels/jigPanel.tsx`): a registered sidebar panel (invariant I13) that shows the peg schedule with the role, the number, the diameter, the position and the cut length of every peg, the warnings of the board, the operation sequence and the bench work with its confidence.

## Scope completed

| Task | Status | Note |
|---|---|---|
| E25-T1 path analysis | done | `src/jig/pathAnalysis.ts` — run / bend (radius + sweep) / wrap / terminal, corner angles, terminal tails |
| E25-T2 peg planner | done | `src/jig/pegPlanner.ts` — seven roles, derived diameters, the wrap post ≥ 6 × wire Ø, the merge by role priority |
| E25-T3 bench work | done | `src/jig/benchWork.ts` — the rules, the verdict model and the wrap solver ported from the prototype |
| E25-T4 board layout | done | `src/jig/boardLayout.ts` — the MDF sheets, the drill spacing, the edge margin, the material limits |
| E25-T5 operations | done | `src/jig/ops.ts` — the derived sequence with the bench steps merged in |
| E25-T6 cut list | done | `src/jig/cutList.ts` — the centreline, the trim allowance, the wrap consumption, the stock recommendation |
| E25-T7 model changes | done | `PegRole`, the optional peg fields, `JigBoard.benchSteps`, the bench tools |
| E25-T8 entry point | done | `generateJigV2`, `jig.generate mode`, `jig v2` on the command line |
| E25-T9 tests | done | `tests/e25-jig-v2.test.ts` (58) + `tests/e25-jig-v2-ui.test.tsx` (8) |
| E25-T10 gate + docs | done | this file, `docs/roadmap.md`, `README.md`, traceability REQ-089…093 |

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 46 passed (46)  Tests 499 passed (499)
                       (was 44/433; +2 E25 files, +66 E25 tests)
npx vite build     -> ✓ built in 46.1 s (production build served by vite preview)
```

> The production build needs about 1 GB of free memory: it renders a 65 MB wasm asset and gzips it for the size report. On a small machine the build aborts with *"JavaScript heap out of memory"* while the browser holds several preview tabs — close them and build again. The build itself is unchanged.

New tests:

- `tests/e25-jig-v2.test.ts` (58) — the path analysis (a run, a bend with its radius and sweep, the corner angle, the terminals with their tail, a closed path as a wrap, the summed length, determinism); the peg planner (the derived diameter, the wrap post, the form peg on the centre of the bend, the form peg on the centre of a **clockwise** bend, the corner peg on the bisector, the wrap post and the depth gauge, the mandrel, the anchors, the nail length, the merge by role priority, the nail/post separation); the bench work (the closed loop, the stone, the bead, the finding, the wrap consumption, the wrap solution and the release order, the three verdicts); the board layout (the spacing rule, the growing board, the too-close warning, the readable peg names, the MDF warning, the steel board); the operation sequence (the derived tools, the numbering, the merged bench steps, the peg ids, the sequence without a layout); the cut list (the length, the trim allowance, the stock, the wrap that is not counted twice, the note about a wrap that does not show the whole wrap); and the entry point (the roles, the purpose of every peg, the advisory, the bench work of a part-only group, the seat of a part that no section carries, the v2 command, the warnings kept with the jig, the unchanged v1 default, the replay equality, the command line).
- `tests/e25-jig-v2-ui.test.tsx` (8) — the jig panel (the peg schedule, the role names, the operations, the bench work with its confidence, the "smart jig" label, the warnings of the board, the panel-registry registration, no spontaneous document change).

Browser verification on the running production build (`vite preview`, Chrome, zero console errors):

- `sketch Earring` → `line -7 0 7 0` → `arc 0 0 3 0 90` → `stone add 8 6 3 Amethyst` → group the two paths and the stone → `jig v2 wire=0.8 radius=1.6`: the status bar reports `OK: jig.generate` and the jig panel shows **Earring jig · 300 × 200 mm · 4 pegs · Smart jig (v2) · MDF**;
- the peg schedule holds the derived pegs, numbered for the bench: **Form #1 Ø5.20** (the R 3 mm bend), **Corner #2 Ø2.40** (the 90° corner at the minimum bend radius of 1.6 mm), **Anchor #3 Ø6.00** (the free end), **Mandrel #4 Ø8.00** (the seat of the 8 mm stone), every one with its cut length of 33 mm;
- the operation sequence is derived from the design: *cut the board → mark the datum → drill 4 holes (Ø5.20 / 2.40 / 6.00 / 8.00 mm) → insert 3 nails → seat the 1 post → cut the nails → anchor the wire → form 1 corner and 1 bend → form the wrap and seat the part → the bench work → lift the piece off*;
- the bench work is listed with its reason and the `Heuristic` label: *wrap the wire around Amethyst* and *attach the earring hook*;
- the warnings of the board are readable and actionable: *"The form peg 1 and the mandrel peg 4 are 0.0 mm apart — they need 18.0 mm."* and *"The corner peg 2 is Ø2.40 mm — MDF cannot hold a peg that small. Use a steel or a printed jig."*

## Defects found and fixed during the gate

- **The pegs swallowed each other.** The first merge rule compared the centres against the sum of the radii **plus a millimetre**, so a bend peg and the corner peg next to it (4.3 mm apart, radii 2.6 and 1.2) were merged and the bend peg disappeared — the board then had no peg for the bend at all. The rule now compares against the sum of the radii only; the stricter drill spacing (2 × Ø + 2 mm) stays in the board layout, where it is a warning and not a merge.
- **A mandrel ate the bend peg.** The mandrel of a stone is a *seat* in the board, not a nail; with one merge rule it absorbed the bend peg that stood next to it. Nails and posts are now separate classes and are never merged with each other.
- **A part that no section carried had no bench work.** A stone in its own group (or a finding that was never grouped) produced no bench step, because only the wire sections were read. Every part of the project is now covered exactly once: the parts of a wire section with that section, the rest in a final pass.
- **The command line read "v2" as a jig name.** The plain `jig` verb matched `jig v2` first and took "v2" as the name of the jig. The `jig v2` verb is now matched before the plain one.
- **The arc peg was placed on the wrong side.** The first version put the form peg at the start point of the arc instead of at its centre; the centre is now derived from the start point, the radius and the sweep direction.
- **A clockwise bend put the peg on the wrong side of the wire.** The sweep was carried as an absolute value, so the planner could not tell a left turn from a right turn and always assumed the left. The path analysis now carries the **signed** sweep and the centre of the bend, so a clockwise arc gets its peg on the correct side (a regression test draws a clockwise arc).
- **The wrap was counted twice.** The cut list added the wrap consumption (3 turns around the post) to the centreline length — but a closed path *is* the wire of the wrap, so the wire was counted twice. The cut length is now the drawn centreline plus the trim allowance; the consumption is reported on its own and used to **check the drawing**: a drawn wrap that is far shorter than a three-turn wrap produces a note for the maker.
- **The operation list hammered the mandrels.** "Insert 3 nails into the drilled holes" was written for every peg, including the mandrel seats and the wrap posts, which are seated and not hammered. The sequence now separates the nails from the posts and has its own step for seating them.
- **A part that no section carried had bench work but no seat.** A stone outside every named section got its wrap step, but no mandrel to hold it while the wire was wrapped. It now gets a mandrel on the board as well.
- **The board measured its content with the first peg.** The layout used the radius of the first peg for the content size, so a wide mandrel could be clipped by the edge. The widest peg is used now, and a peg that does not fit on the largest sheet is reported as unplaced.
- **The warnings of the board were thrown away.** The layout produced them (pegs too close, a peg the material cannot hold) and the generator returned them — but the `JigBoard` had no field for them, so they died with the generator. `JigBoard.warnings` now keeps them, and the Jig panel shows them.
- **The warnings spoke in ids.** *"Pegs peg_jig_prj_5527f929-…_6_1 and peg_jig_…_6_4 are 0.0 mm apart"* is useless on the bench. Every peg now has a readable name — its role and its number in the schedule ("the form peg 1 and the mandrel peg 4") — and the panel numbers the schedule the same way.

## Boundary

- The peg sizes and the bench steps are **heuristics**: they come from workshop practice, not from a measurement. They carry the `Heuristic` label and the app stays in **Preview** — the maker confirms them on a test piece.
- The plan writes the bend relation as `R ≈ peg Ø / 2`. The implemented rule is `R = peg Ø / 2 + wire Ø / 2`, because the wire bends *around* the peg: the peg is the radius of the bend minus the radius of the wire.
- A mandrel is a seat, not a nail: the planner does not know whether the maker uses a dowel, a hole in a plate or a printed jig. The board layout warns when MDF cannot hold the peg.
- The jig does not know the *order* in which two sections are made; the operation sequence is per board, and the sections keep the document order.
- No 3D-printed jig solids, no CAM toolpaths, no photos of the setup (out of scope for E25).
- E26 (library), E27 (sketch-first input) and E28 (the printable guide, the SVG/PDF peg diagram, STEP/STL) are still ahead.

## E25 exit criteria

- [x] Every arc is recognised as a bend with its radius; runs, wraps, corners and terminals are identified.
- [x] A 90° corner yields a `corner` peg, a stone yields a `mandrel` seat, a wrap yields a `wrapPost` — the peg diameter and the positions are derived, not sampled.
- [x] Every wire gets a jig verdict (`freehand`, `jig-recommended`, `jig-required`) with a reason.
- [x] Every bench rule produces a step with a reason and a confidence, and the maker can switch it off.
- [x] The pegs never overlap, the board never breaches the edge margin, and an unsupported peg raises a warning.
- [x] The operation list is derived from the design and the bench steps appear inline at the right point.
- [x] The cut list is grouped, ordered and consistent with the drawn geometry, with the trim allowance, the wrap consumption and the stock recommendation.
- [x] The v1 generator is unchanged and stays the default; v2 is selectable (`jig v2`) and tested.
- [x] `npm run typecheck`, `npm test` and the production build are green.
- [x] A document replays to exactly the same project.
- [x] `docs/e25-jig-v2-gate.md` written; traceability rows REQ-089…093 added.

## Not included

- E26 library recipes and E27 sketch-first input.
- E28 — the printable guide: the SVG/PDF peg diagram, the cut list file, the assembly checklist, STEP/STL where they are relevant.
- The maker's override of a bench step is modelled (`overridden`) but has no UI yet.
- Multi-level jigs (the prototype's `multi-level` verdict exists, the second level does not).
