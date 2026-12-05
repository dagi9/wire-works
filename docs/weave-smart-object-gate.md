# Weave smart-object gate — the panel as one object, with its own space

Status: **PASS.** A woven panel behaves like a smart object in a picture: outside, it is **one object** that moves and turns as a whole; inside, it has **its own space** where every wire can be grabbed and moved in 3D.

## What shipped

- **The placement of the panel** (`src/features/weave/engine/geometry/placement.ts`, `WeaveObject.placement`). The panel is solved in its own space; the placement says where the centre of the panel stands in the project (`positionMm`) and how it is turned (`rotationDeg`). The world position of a point is `R · (local − pivot) + position`, where the pivot is the centre of the panel — so the panel turns around its middle and the gizmo sits where the maker expects it.
  - The transform is **rigid on purpose**. A scale would change the length of every wire in the panel, which is a fact about the manufacturing, not about the layout: the size of a panel stays a recipe (`widthMm`, `heightMm`, …), where the cut list follows it.
  - The rotation uses the Euler order `XYZ` of three.js, so the gizmo in the viewport and the numbers in the inspector agree (`rotationMatrix` is the same matrix).
- **The panel moves and turns in the 3D viewport** (`src/app/Viewport3D.tsx`). Click a panel, and the gizmo appears at its centre: the X/Y/Z arrows and the plane handles move it, the rings turn it. The drag is live, and one command is written when the gizmo is released — one undo step per drag.
- **The contents of the panel** (`weaveContentsId` in the store). *Edit contents in 3D* opens the panel on its own: everything else leaves the scene, the camera flies to the panel, and a banner names the panel you are inside. The foundation wires and the weaving wire become separate objects again.
  - Click a wire and the gizmo moves the whole wire (`moveStrand`).
  - Yellow handles along the selected wire are grabbed directly: the wire follows the pointer in the plane of the screen and the spot is pulled out of the panel (`pullStrand`). The neighbourhood of the grab follows smoothly, the way a real wire is bent.
- **The hand-made edits are part of the override layer** (`src/features/weave/engine/recipe.ts`). `moveStrand` and `pullStrand` are **deltas**, not finished geometry: they are applied again after every solve, so a change of the recipe keeps the maker's hand shape, and `weave.resolve` / *Reset hand edits* still goes back to the parametric panel.
  - The wires carry **stable keys** (`base:2`, `weft:3`, `add:<id>`). The key is the number the wire had in the recipe, mapped through the removals and additions, so removing a base wire never makes an edit jump onto the neighbouring wire. An edit that points at a wire which no longer exists is dropped and reported (`hand-edit-dropped`).
- **The numbers are honest.** A wire shaped by hand is longer or shorter, so the cut list is computed from the edited geometry. A hand-shaped wire gets the advisory `hand-shaped-strand`: the bend rules of the solver no longer guarantee that it can be formed — it has to be made and tested by hand.
- **The panel speaks it too** (`src/app/panels/weavePanel.tsx`): a *Placement* section with X/Y/Z in millimetres and three turns in degrees, a *Reset placement* button, a wire list and numeric fields for the move and the pull of the selected wire.
- **The command line** (`src/app/commandLine.ts`): `weave place <id> x= y= z= rx= ry= rz=`, `weave place <id>` (back to where it was solved), `weave edit <id> strand=base:2 move=dx,dy,dz` and `weave edit <id> strand=weft:1 pull=t,dx,dy,dz[,falloff]`.
- **The exports follow the panel** (`src/export/step.ts`, `src/export/svg.ts`, `src/export/dxf.ts`, `src/export/interchange.ts`): the STEP, SVG, DXF and STL files show the panel where it stands in the project.
- **A repair of the STEP writer**: the reals were written as `0.9.` and `0.` — two dots, which is not valid STEP syntax. They are now written as `0.9` and `0.0`.

## The two spaces

| | outside | inside |
|---|---|---|
| what you see | the panel as one object | the panel alone, in its own space |
| what the gizmo moves | the whole panel | one wire, or one spot of a wire |
| what is written | `weave.setPlacement` | `weave.setOverride` (`moveStrand`, `pullStrand`) |
| what it changes | where the panel stands | the shape of a wire |

## What did not change

- The legacy version 1 weave is byte-identical: a version 1 document still replays to the same bytes, and `WeaveObject` did not grow a field that a legacy document would carry. The placement and the strand edits live inside the version 2 structures.
- The document format stays `wireworks.project/0.1`.
- The physical gate is untouched: a panel with hand-made wires stays `Preview` until a test piece confirms it, and the bench quantities are predicted from the edited geometry.
- **The provider boundary is respected.** The weaving goes through the `WeaveProvider` contract (`src/features/weave/`), so the engine can move into the fork. The placement is a fact of the **document**, not of the engine: it lives on `WeaveObject` and is restored after every rebuild, whoever rebuilt it — so a panel keeps its place through a change of the recipe and through the fork's own solver.

## Evidence

```
tests/weave-v4-smart-object.test.ts  33 tests  (the placement maths, the document, the
                                             wires of the contents, the pure geometry
                                             of a hand edit, the command line, the
                                             placement through another provider)
tests/weave-v4-ui.test.tsx             7 tests  (the placement fields, the contents of
                                             the panel, the numeric wire edits)
Test Files  64 passed (64)   Tests  876 passed (876)
npm run build → tsc --noEmit && vite build ✓
```
