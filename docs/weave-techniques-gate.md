# Weave techniques gate â€” cord and whip-stitch

Status: **PASS.** The weave engine builds three techniques from the same recipe, the same override layer, the same cut list, the same exports and the same bench test: a **woven panel**, a **twisted cord** and a **whip-stitch**.

## What shipped

- **One engine, three techniques** (`src/features/weave/engine/techniques.ts`). A recipe carries `params.technique`; `solveRecipe` (`src/features/weave/engine/recipe.ts`) sends a panel to the weave solver, a cord to the cord solver and a whip-stitch to the whip solver. All three return the same shape (`SolvedWeave`), so the renderer, the 2D overlay, the cut list, the CSV/STL/STEP exports, the design health and the physical test work on all of them without knowing which one they are looking at.
- **A twisted cord** (`src/features/weave/engine/geometry/cord.ts`). `N` strands are laid around a common axis as helices. The radius of the ring follows from the wires themselves: without a core `2RÂ·sin(Ï€/N) = d + clearance` (the strands touch), with a core `R = r_core + d/2 + clearance` (the strand touches the core). The bend the wire really sees is the radius of curvature of the helix, `R_bend = R + 1/(RÂ·rateÂ²)` with `rate = 2Ï€/layLength` â€” not the helix radius. The lay angle follows from `tan(Î±) = RÂ·rate`.
  - Rules: a bend below 1Ã— the wire diameter is impossible (the wire kinks), below 1.5Ã— is tight, below the target is worth knowing; a lay shorter than the wire is impossible; a lay steeper than about 2.5 Ã— the cord diameter is warned about (the strands cut into each other), a shallower one than 8 Ã— is reported (the cord unwinds); a core so thick that the strands cannot touch each other is reported.
- **A whip-stitch** (`src/features/weave/engine/geometry/whip.ts`). A whipping wire is coiled around a core (or a bundle) with a given pitch. The coil hugs the core: `R = r_core + r_whip + clearance`. The coil cannot be tighter than the whipping wire is thick, and a thick whipping wire on a thin core would have to kink â€” both are refused with a fix. Fewer than three coils is warned about.
- **Hand-drawn additions now show up** (`src/features/weave/engine/recipe.ts`). The `addPath` override was stored but never solved into the geometry, so a wire drawn on top of a weave was invisible. The override layer now feeds the solved strands, so the addition is rendered, measured and listed in the cut list.
- **The panel speaks the new techniques** (`src/app/panels/weavePanel.tsx`). A *Technique* selector switches between the panel, the cord and the whip-stitch; the fields, the live preview and the numbers change with it. The active piece shows the fields of its own technique. The bench test offers only the quantities that belong to the technique on screen: the cord can be measured across and along the lay, the whip-stitch across the coil and between two coils.
- **The command line** (`src/app/commandLine.ts`): `weave technique=cord wire=0.8 strands=4 lay=10 length=80`, `weave technique=whip wire=0.3 core=1.2 pitch=0.5 turns=12`, and `weave param <id> technique=cord lay=9`.

## The bench quantities

| technique | quantity | how it is measured |
|---|---|---|
| panel | band width, pick pitch, dive gap, base pitch, weft length | see the Weave panel |
| cord | cord diameter | across the bundle, between two opposite strands |
| cord | lay length | along the axis, one full turn of the lay |
| whip-stitch | coil diameter | across the core, over the whipping wire |
| whip-stitch | coil pitch | centre to centre of two neighbouring coils |

Every prediction carries `Heuristic` confidence: the geometry is exact, but the hand tension and the springback are not. A panel, a cord or a whip-stitch therefore stays `Preview` until a test piece confirms it (`weaveUnverified` in the design health).

## What did not change

- The legacy version 1 weave is byte-identical: a version 1 document still replays to the same bytes, and `WeaveObject` did not grow a field that a legacy document would carry.
- The document format stays `wireworks.project/0.1`; the technique travels inside the recipe, which was already part of the document.

## Evidence

```
tests/weave-v3-techniques.test.ts  23 tests  (cord geometry and rules, whip geometry
                                            and rules, the document, the command line,
                                            the byte-for-byte replay, the additions fix)
tests/weave-v2-ui.test.tsx          11 tests  (technique switch, fields, command)
Test Files  56 passed (56)   Tests  702 passed (702)
npm run build â†’ tsc --noEmit && vite build âœ“
```
